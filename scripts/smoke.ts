// Basic setup check from the terminal: authentication, model availability, one request,
// and how the API reports bad keys and malformed requests.
//   npm run smoke
import '../server/env.ts';
import fs from 'node:fs';
import path from 'node:path';
import { costUsd } from '../shared/evaluate.ts';
import type { SystemOneRequest } from '../shared/types.ts';
import { JevConfig, runTest } from '../server/engine.ts';
import { DATA_DIR, ResultStore } from '../server/store.ts';
import { listModels, systemOne } from '../server/typesafe.ts';

const cfg = new JevConfig();
const key = cfg.apiKey;
const c = { dim: (s: string) => `\x1b[2m${s}\x1b[0m`, ok: (s: string) => `\x1b[32m${s}\x1b[0m`, bad: (s: string) => `\x1b[31m${s}\x1b[0m`, b: (s: string) => `\x1b[1m${s}\x1b[0m` };

if (!key) {
  console.error(c.bad('No TYPESAFE_API_KEY found.') + ' Copy .env.example to .env and add your key from https://console.typesafe.ai/keys');
  process.exit(1);
}

const report: Record<string, unknown> = { startedAt: new Date().toISOString(), model: cfg.defaultModel, keyHint: cfg.status().keyHint };
const step = (n: number, title: string) => console.log(`\n${c.b(`${n}. ${title}`)}`);

step(1, 'List models (GET /v1/models)');
const models = await listModels(key);
const list = Array.isArray(models.json) ? models.json : (models.json?.models ?? []);
console.log(models.ok ? c.ok(`  OK · HTTP ${models.status} · ${models.latencyMs.toFixed(0)} ms`) : c.bad(`  FAILED · ${models.error?.type}: ${models.error?.message}`));
for (const m of list) console.log(`  - ${m.name.padEnd(14)} ${c.dim(m.release_date)}  ${m.description}`);
report.models = { ok: models.ok, status: models.status, latencyMs: Math.round(models.latencyMs), list, error: models.error };

step(2, 'Basic request (POST /v1/systemone, quickstart example)');
const body: SystemOneRequest = {
  state: "Hi, I've been trying to connect my Stripe account for 3 days and the integration keeps failing. I'm losing sales. Please help ASAP.",
  model: cfg.defaultModel,
  questions: {
    department: { type: 'choice', instructions: 'Which team should handle this', criteria: { billing: 'Payment or subscription issues', technical: 'Bugs or integration problems', sales: 'Pricing or account questions' } },
    frustration: { type: 'score', instructions: 'How frustrated the customer appears', criteria: ['Calm, just stating facts', 'Frustrated but civil', 'Very angry, strong language'] },
    is_urgent: { type: 'noul', instructions: 'The message conveys urgency or time-sensitivity' },
  },
};
const store = new ResultStore();
const record = await runTest({ suite: 'setup', label: 'CLI smoke test', state: body.state, questions: body.questions }, cfg);
store.add(record);
if (record.status === 'success') {
  console.log(c.ok(`  OK · HTTP ${record.httpStatus} · ${record.latencyMs} ms · model ${record.model} · request ${record.requestId}`));
  for (const [k, a] of Object.entries(record.response!.answers)) {
    const v = a.type === 'choice' ? `${a.choice} (confidence ${a.confidence})` : a.type === 'noul' ? `noul ${a.noul}` : `score ${a.score} (confidence ${a.confidence})`;
    console.log(`  - ${k.padEnd(12)} ${a.type.padEnd(7)} ${v}`);
  }
  console.log(`  usage: ${record.usage?.input_tokens} input / ${record.usage?.output_tokens} output tokens · cost $${record.costUsd?.toFixed(8)}`);
  console.log(`  format check: ${record.formatValid ? c.ok('valid') : c.bad(record.formatIssues.join('; '))}`);
} else {
  console.log(c.bad(`  FAILED · ${record.error?.type}: ${record.error?.message}`));
}
report.basicRequest = { status: record.status, httpStatus: record.httpStatus, latencyMs: record.latencyMs, requestId: record.requestId, model: record.model, usage: record.usage, costUsd: record.costUsd, formatValid: record.formatValid, answers: record.response?.answers, error: record.error };

step(3, 'Latency sample (5 sequential identical requests)');
const lat: number[] = [];
for (let i = 0; i < 5; i++) {
  const r = await systemOne(key, body);
  if (r.ok) lat.push(r.latencyMs);
  process.stdout.write(r.ok ? c.dim(` ${r.latencyMs.toFixed(0)}ms`) : c.bad(` ${r.error?.type}`));
}
lat.sort((a, b) => a - b);
console.log(`\n  min ${lat[0]?.toFixed(0)} ms · median ${lat[Math.floor(lat.length / 2)]?.toFixed(0)} ms · max ${lat[lat.length - 1]?.toFixed(0)} ms`);
report.latencySample = lat.map(Math.round);

step(4, 'Invalid API key is rejected');
const badKey = await systemOne('ts_invalid_key_for_poc', body, { maxRetries: 0 });
console.log(!badKey.ok ? c.ok(`  OK · HTTP ${badKey.status} ${badKey.error?.type}: ${badKey.error?.message}`) : c.bad('  Unexpected: request succeeded'));
report.invalidKey = { status: badKey.status, error: badKey.error };

step(5, 'Malformed request is rejected (Choice with no criteria)');
const bad = await systemOne(key, { ...body, questions: { broken: { type: 'choice', instructions: 'Pick one' } as never } }, { maxRetries: 0 });
console.log(!bad.ok ? c.ok(`  OK · HTTP ${bad.status} ${bad.error?.type}: ${bad.error?.message.slice(0, 160)}`) : c.bad('  Unexpected: request succeeded'));
report.malformed = { status: bad.status, error: bad.error };

step(6, 'Empty state');
const empty = await systemOne(key, { ...body, state: '' }, { maxRetries: 0 });
console.log(empty.ok ? `  Accepted (HTTP ${empty.status}) · answers: ${JSON.stringify(empty.json?.answers).slice(0, 160)}` : `  Rejected · HTTP ${empty.status} ${empty.error?.type}: ${empty.error?.message.slice(0, 160)}`);
report.emptyState = { ok: empty.ok, status: empty.status, answers: empty.json?.answers, usage: empty.json?.usage, cost: costUsd(empty.json?.usage), error: empty.error };

const dir = path.join(DATA_DIR, 'reports');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `smoke-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify(report, null, 2));
console.log(`\n${c.b('Report:')} ${path.relative(process.cwd(), file)}`);
process.exit(models.ok && record.status === 'success' ? 0 : 1);
