// Runs one test (or a batch of them) against Jev or the simulator and turns the
// outcome into a TestRecord. Shared by the HTTP server and the CLI scripts.

import { randomUUID } from 'node:crypto';
import {
  costUsd,
  DEFAULT_PRICE_INPUT_PER_MTOK,
  DEFAULT_PRICE_OUTPUT_PER_MTOK,
  evaluate,
  validateFormat,
} from '../shared/evaluate.ts';
import type {
  BatchRequest,
  BatchStatus,
  RunInput,
  ServerStatus,
  Source,
  SystemOneRequest,
  SystemOneResponse,
  TestRecord,
} from '../shared/types.ts';
import { simulateSystemOne } from './simulator.ts';
import { BASE_URL, type CallResult, systemOne } from './typesafe.ts';

/** Server-wide settings. The API key only ever comes from TYPESAFE_API_KEY (one shared key). */
export class JevConfig {
  mode: Source;
  defaultModel = process.env.JEV_MODEL ?? 'jev-latest';
  priceIn = numEnv('JEV_PRICE_INPUT_PER_MTOK', DEFAULT_PRICE_INPUT_PER_MTOK);
  priceOut = numEnv('JEV_PRICE_OUTPUT_PER_MTOK', DEFAULT_PRICE_OUTPUT_PER_MTOK);

  constructor() {
    const forced = process.env.JEV_MODE;
    this.mode = forced === 'simulated' ? 'simulated' : forced === 'live' ? 'live' : this.apiKey ? 'live' : 'simulated';
  }

  get apiKey(): string | null {
    return process.env.TYPESAFE_API_KEY?.trim() || null;
  }

  /** The Jev side only; server/index.ts adds the `llm` field to complete a ServerStatus. */
  status(): Omit<ServerStatus, 'llm'> {
    const key = this.apiKey;
    return {
      configured: Boolean(key),
      keySource: key ? 'env' : null,
      keyHint: key ? (key.length >= 16 ? `${key.slice(0, 4)}…${key.slice(-4)}` : `…${key.slice(-2)}`) : null,
      mode: this.mode,
      baseUrl: BASE_URL,
      defaultModel: this.defaultModel,
      priceInputPerMTok: this.priceIn,
      priceOutputPerMTok: this.priceOut,
    };
  }
}

function numEnv(name: string, fallback: number) {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && process.env[name] !== undefined && process.env[name] !== '' ? v : fallback;
}

export async function runTest(input: RunInput, cfg: JevConfig, extra: Partial<TestRecord> = {}): Promise<TestRecord> {
  const body: SystemOneRequest = {
    state: input.state,
    model: input.model || cfg.defaultModel,
    questions: input.questions,
  };
  const source: Source = cfg.mode;

  let result: CallResult<SystemOneResponse>;
  if (source === 'simulated') {
    result = await simulateSystemOne(body);
  } else if (!cfg.apiKey) {
    result = {
      ok: false,
      latencyMs: 0,
      totalMs: 0,
      retries: 0,
      error: { type: 'not_configured', message: 'No TypeSafe API key. Add TYPESAFE_API_KEY to .env or paste one in Settings.' },
    };
  } else {
    result = await systemOne(cfg.apiKey, body);
  }

  const response = result.ok ? result.json : undefined;
  const formatIssues = response ? validateFormat(body.questions, response) : [];
  const { evaluation, pass } = response ? evaluate(response, input.expected, input.thresholds) : { evaluation: undefined, pass: input.expected ? false : null };

  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    suite: input.suite,
    source,
    label: input.label,
    category: input.category,
    caseId: input.caseId,
    meta: input.meta,
    request: body,
    status: result.ok ? 'success' : 'error',
    httpStatus: result.status,
    requestId: result.requestId,
    latencyMs: Math.round(result.latencyMs),
    totalMs: Math.round(result.totalMs),
    retries: result.retries,
    response,
    error: result.error,
    usage: response?.usage,
    costUsd: costUsd(response?.usage, cfg.priceIn, cfg.priceOut),
    model: response?.model,
    formatValid: Boolean(response) && formatIssues.length === 0,
    formatIssues,
    expected: input.expected,
    thresholds: input.thresholds,
    evaluation,
    pass: result.ok ? pass : input.expected ? false : null,
    ...extra,
  };
}

export interface BatchHandle {
  status: BatchStatus;
  cancel: () => void;
  done: Promise<BatchStatus>;
}

/**
 * Runs every item `repeats` times with a bounded worker pool.
 * onRecord fires as each test finishes so callers can stream progress.
 */
export function runBatch(
  req: BatchRequest,
  cfg: JevConfig,
  onRecord: (r: TestRecord, s: BatchStatus) => void,
): BatchHandle {
  const repeats = clamp(req.repeats ?? 1, 1, 50);
  const concurrency = clamp(req.concurrency ?? 4, 1, 16);
  const jobs = req.items.flatMap((item, i) => Array.from({ length: repeats }, (_, r) => ({ item, i, r })));
  const status: BatchStatus = {
    id: randomUUID(),
    suite: req.suite,
    name: req.name,
    source: cfg.mode,
    total: jobs.length,
    done: 0,
    passed: 0,
    failed: 0,
    errors: 0,
    status: 'running',
    startedAt: new Date().toISOString(),
    concurrency,
    repeats,
  };
  let cancelled = false;
  let next = 0;

  const worker = async () => {
    while (!cancelled && next < jobs.length) {
      const job = jobs[next++];
      const extra = { batchId: status.id, repeatIndex: repeats > 1 ? job.r : undefined };
      let record: TestRecord;
      try {
        record = await runTest({ ...job.item, suite: req.suite, model: req.model }, cfg, extra);
      } catch (err) {
        record = failedRecord({ ...job.item, suite: req.suite, model: req.model }, cfg, err, extra);
      }
      status.done++;
      if (record.status === 'error') status.errors++;
      else if (record.pass === true) status.passed++;
      else if (record.pass === false) status.failed++;
      onRecord(record, status);
    }
  };

  const done = Promise.all(Array.from({ length: Math.min(concurrency, jobs.length || 1) }, worker)).then(() => {
    status.status = cancelled ? 'cancelled' : 'completed';
    status.finishedAt = new Date().toISOString();
    return status;
  });

  return {
    status,
    cancel: () => {
      cancelled = true;
    },
    done,
  };
}

/** A record for a test that threw before producing a result (e.g. a bad expectation). */
function failedRecord(input: RunInput, cfg: JevConfig, err: unknown, extra: Partial<TestRecord>): TestRecord {
  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    suite: input.suite,
    source: cfg.mode,
    label: input.label,
    category: input.category,
    caseId: input.caseId,
    meta: input.meta,
    request: { state: input.state, model: input.model || cfg.defaultModel, questions: input.questions },
    status: 'error',
    latencyMs: 0,
    totalMs: 0,
    retries: 0,
    error: { type: 'internal_error', message: (err as Error)?.message ?? String(err) },
    formatValid: false,
    formatIssues: [],
    expected: input.expected,
    pass: input.expected ? false : null,
    ...extra,
  };
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}
