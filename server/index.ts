import './env.ts';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { checkExpectation } from '../shared/evaluate.ts';
import type { BatchRequest, Dataset, RunInput, ServerEvent, Suite, TestRecord } from '../shared/types.ts';
import { type BatchHandle, JevConfig, runBatch, runTest } from './engine.ts';
import { LlmConfig, runLlmTest } from './llm.ts';
import { DATA_DIR, ResultStore } from './store.ts';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';

const store = new ResultStore();

const cfg = new JevConfig();
const llmCfg = new LlmConfig();
const batches = new Map<string, BatchHandle>();
const clients = new Set<Response>();

function fullStatus() {
  return { ...cfg.status(), llm: { configured: llmCfg.configured, model: llmCfg.model, priceInputPerMTok: llmCfg.priceIn, priceOutputPerMTok: llmCfg.priceOut } };
}

function broadcast(event: ServerEvent) {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of clients) res.write(payload);
}

store.onExternal((record) => broadcast({ type: 'record', record }));
store.watch();

const app = express();

// The proxy spends the user's API key, so only accept requests addressed to this machine
// from local pages (blocks DNS rebinding and cross-site POSTs from other websites).
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const loopbackOnly = LOCAL_HOST.test(HOST);
app.use('/api', (req, res, next) => {
  if (!loopbackOnly) return next();
  const origin = req.headers.origin;
  let originOk = true;
  if (origin) {
    try {
      originOk = LOCAL_HOST.test(new URL(origin).host);
    } catch {
      originOk = false;
    }
  }
  if (!LOCAL_HOST.test(req.headers.host ?? '') || !originOk) {
    res.status(403).json({ error: 'Requests must come from localhost.' });
    return;
  }
  next();
});
app.use(express.json({ limit: '4mb' }));

app.get('/api/status', (_req, res) => {
  res.json(fullStatus());
});

// Mode and default model only. There is deliberately no way to set an API key over HTTP.
app.post('/api/settings', (req, res) => {
  const { mode, defaultModel } = (req.body ?? {}) as { mode?: string; defaultModel?: string };
  if (mode === 'live' || mode === 'simulated') cfg.mode = mode;
  if (typeof defaultModel === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(defaultModel)) cfg.defaultModel = defaultModel;
  const status = fullStatus();
  broadcast({ type: 'status', status });
  res.json(status);
});

app.post('/api/run', async (req, res) => {
  const input = req.body as RunInput;
  const problem = checkRunInput(input);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  const record = await runTest(input, cfg);
  store.add(record);
  broadcast({ type: 'record', record });
  res.json(record);
});

// Runs the identical (state, questions) through Jev and the configured LLM at the same time.
// Each side is independent (Promise.allSettled): one failing never hides the other's result.
app.post('/api/compare', async (req, res) => {
  const body = req.body as { state?: unknown; questions?: unknown; label?: string };
  const input: RunInput = { suite: 'compare', label: body.label, state: body.state as RunInput['state'], questions: body.questions as RunInput['questions'] };
  const problem = checkRunInput(input);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  const pairId = randomUUID();
  const [jevOutcome, llmOutcome] = await Promise.allSettled([runTest(input, cfg, { meta: { ...input.meta, pairId, engine: 'jev' } }), runLlmTest(input, llmCfg, { meta: { pairId, engine: 'llm' } })]);
  const settle = (o: PromiseSettledResult<TestRecord>, engine: string): TestRecord =>
    o.status === 'fulfilled'
      ? o.value
      : {
          id: randomUUID(),
          createdAt: new Date().toISOString(),
          suite: 'compare',
          source: 'live',
          label: input.label,
          meta: { pairId, engine },
          request: { state: input.state, model: engine === 'jev' ? cfg.defaultModel : llmCfg.model, questions: input.questions },
          status: 'error',
          latencyMs: 0,
          totalMs: 0,
          retries: 0,
          error: { type: 'internal_error', message: (o.reason as Error)?.message ?? String(o.reason) },
          formatValid: false,
          formatIssues: [],
          pass: null,
        };
  const jev = settle(jevOutcome, 'jev');
  const llm = settle(llmOutcome, 'llm');
  store.add(jev);
  store.add(llm);
  broadcast({ type: 'record', record: jev });
  broadcast({ type: 'record', record: llm });
  res.json({ jev, llm });
});

app.post('/api/batch', (req, res) => {
  const body = req.body as BatchRequest;
  if (!Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: 'Batch needs at least one item.' });
    return;
  }
  if (body.items.length * (body.repeats ?? 1) > 2000) {
    res.status(400).json({ error: 'Batch too large (max 2,000 requests).' });
    return;
  }
  for (const item of body.items) {
    const problem = checkRunInput({ ...item, suite: body.suite }, { allowEmptyState: true });
    if (problem) {
      res.status(400).json({ error: `${item.caseId ?? item.label ?? 'item'}: ${problem}` });
      return;
    }
  }
  const handle = runBatch(body, cfg, (record, status) => {
    store.add(record);
    broadcast({ type: 'record', record });
    broadcast({ type: 'batch', batch: { ...status } });
  });
  batches.set(handle.status.id, handle);
  broadcast({ type: 'batch', batch: { ...handle.status } });
  handle.done
    .then((status) => broadcast({ type: 'batch', batch: { ...status } }))
    .catch((err) => {
      console.error('Batch failed:', err);
      handle.status.status = 'completed';
      handle.status.finishedAt = new Date().toISOString();
      broadcast({ type: 'batch', batch: { ...handle.status } });
    });
  res.json(handle.status);
});

app.get('/api/batches', (_req, res) => {
  res.json([...batches.values()].map((b) => b.status).reverse());
});

app.post('/api/batch/:id/cancel', (req, res) => {
  const handle = batches.get(req.params.id);
  if (!handle) {
    res.status(404).json({ error: 'Unknown batch' });
    return;
  }
  handle.cancel();
  res.json({ ok: true });
});

app.get('/api/results', (req, res) => {
  const { suite, batchId, limit } = req.query as Record<string, string | undefined>;
  let rows = store.all();
  if (suite) rows = rows.filter((r) => r.suite === suite);
  if (batchId) rows = rows.filter((r) => r.batchId === batchId);
  if (limit) rows = rows.slice(-Number(limit));
  res.json(rows);
});

app.delete('/api/results', (req, res) => {
  const suite = (req.query.suite as Suite | undefined) || undefined;
  store.clear(suite);
  broadcast({ type: 'cleared', suite });
  res.json({ ok: true });
});

app.get('/api/export.json', (_req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="jev-results-${stamp()}.json"`);
  res.json(store.all());
});

app.get('/api/export.csv', (_req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="jev-results-${stamp()}.csv"`);
  res.send(toCsv(store.all()));
});

app.get('/api/dataset', (_req, res) => {
  const file = path.join(DATA_DIR, 'dataset.json');
  if (!fs.existsSync(file)) {
    res.status(404).json({ error: 'data/dataset.json not found' });
    return;
  }
  res.json(JSON.parse(fs.readFileSync(file, 'utf8')) as Dataset);
});

app.get('/api/sample-upload.csv', (_req, res) => {
  const file = path.join(DATA_DIR, 'sample-upload.csv');
  if (!fs.existsSync(file)) {
    res.status(404).send('not found');
    return;
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="jev-sample-upload.csv"');
  res.send(fs.readFileSync(file, 'utf8'));
});

app.get('/api/events', (req: Request, res: Response) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  res.write(': connected\n\n');
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(res);
  });
});

// Production: serve the built client.
const dist = path.resolve(import.meta.dirname, '../web/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, HOST, () => {
  const s = fullStatus();
  console.log(
    `Jev POC API on http://${HOST}:${PORT}  ·  key=${s.keyHint ?? 'none (set TYPESAFE_API_KEY in .env)'}  ·  model=${s.defaultModel}`,
  );
});

function checkRunInput(input: RunInput, { allowEmptyState = false } = {}): string | null {
  if (!input || typeof input !== 'object') return 'Body must be a JSON object.';
  if (input.state === undefined) return 'state is required.';
  if (!allowEmptyState && typeof input.state === 'string' && !input.state.trim()) return 'state is empty.';
  if (!input.questions || typeof input.questions !== 'object' || !Object.keys(input.questions).length) {
    return 'Add at least one question.';
  }
  for (const [qid, q] of Object.entries(input.questions)) {
    if (!['choice', 'noul', 'score'].includes(q?.type)) return `${qid}: unknown type.`;
    if (q.type === 'choice' && Object.keys(q.criteria ?? {}).length < 2) return `${qid}: a Choice needs at least 2 options.`;
    if (q.type === 'choice' && Object.keys(q.criteria).length > 255) return `${qid}: a Choice allows at most 255 options.`;
    if (q.type === 'score' && (!Array.isArray(q.criteria) || q.criteria.length < 2 || q.criteria.length > 10)) {
      return `${qid}: a Score needs 2–10 levels.`;
    }
  }
  if (input.expected !== undefined) {
    if (!input.expected || typeof input.expected !== 'object') return 'expected must be an object.';
    for (const [qid, e] of Object.entries(input.expected)) {
      const problem = checkExpectation(qid, input.questions[qid], e);
      if (problem) return problem;
    }
  }
  if (input.thresholds) {
    for (const [qid, t] of Object.entries(input.thresholds)) {
      if (typeof t !== 'number' || t <= 0 || t >= 1) return `${qid}: threshold must be between 0 and 1.`;
    }
  }
  return null;
}

function stamp() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

function toCsv(rows: TestRecord[]): string {
  const cols = [
    'id', 'createdAt', 'suite', 'source', 'label', 'category', 'caseId', 'batchId', 'repeatIndex', 'status',
    'httpStatus', 'requestId', 'latencyMs', 'totalMs', 'retries', 'model', 'inputTokens', 'outputTokens', 'costUsd',
    'pass', 'formatValid', 'formatIssues', 'errorType', 'errorMessage', 'answers', 'expected', 'state',
  ];
  const esc = (v: unknown) => {
    if (v === undefined || v === null) return '';
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const compactAnswers = (r: TestRecord) =>
    Object.entries(r.response?.answers ?? {})
      .map(([k, a]) => `${k}=${a.type === 'choice' ? a.choice : a.type === 'noul' ? a.noul : a.score}`)
      .join('; ');
  const lines = rows.map((r) =>
    [
      r.id, r.createdAt, r.suite, r.source, r.label, r.category, r.caseId, r.batchId, r.repeatIndex, r.status,
      r.httpStatus, r.requestId, r.latencyMs, r.totalMs, r.retries, r.model, r.usage?.input_tokens,
      r.usage?.output_tokens, r.costUsd, r.pass, r.formatValid, r.formatIssues.join('; '), r.error?.type,
      r.error?.message, compactAnswers(r), r.expected, r.request.state,
    ]
      .map(esc)
      .join(','),
  );
  return [cols.join(','), ...lines].join('\n');
}
