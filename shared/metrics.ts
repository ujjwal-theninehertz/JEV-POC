import { fingerprint } from './evaluate.ts';
import type { Answer, TestRecord } from './types.ts';

export interface Summary {
  total: number;
  success: number;
  errors: number;
  /** Successful tests that carried expectations. */
  evaluated: number;
  passed: number;
  failed: number;
  /** passed / evaluated, 0–1; null when nothing was evaluated. */
  accuracy: number | null;
  questionsEvaluated: number;
  questionsPassed: number;
  questionAccuracy: number | null;
  errorRate: number | null;
  formatValidRate: number | null;
  latency: { avg: number | null; p50: number | null; p95: number | null; min: number | null; max: number | null };
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  avgCostUsd: number | null;
  errorsByType: Record<string, number>;
  bySuite: Record<string, number>;
}

export function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
}

export function stdDev(xs: number[]): number | null {
  const m = mean(xs);
  if (m === null) return null;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
}

export function summarize(records: TestRecord[]): Summary {
  const ok = records.filter((r) => r.status === 'success');
  const evaluated = ok.filter((r) => r.pass !== null);
  const passed = evaluated.filter((r) => r.pass === true).length;
  let qEval = 0;
  let qPass = 0;
  for (const r of evaluated) {
    for (const e of Object.values(r.evaluation ?? {})) {
      qEval++;
      if (e.pass) qPass++;
    }
  }
  const lat = ok.map((r) => r.latencyMs).sort((a, b) => a - b);
  const errorsByType: Record<string, number> = {};
  for (const r of records) {
    if (r.status === 'error') errorsByType[r.error?.type ?? 'unknown'] = (errorsByType[r.error?.type ?? 'unknown'] ?? 0) + 1;
  }
  const bySuite: Record<string, number> = {};
  for (const r of records) bySuite[r.suite] = (bySuite[r.suite] ?? 0) + 1;
  const cost = records.reduce((s, r) => s + (r.costUsd ?? 0), 0);

  return {
    total: records.length,
    success: ok.length,
    errors: records.length - ok.length,
    evaluated: evaluated.length,
    passed,
    failed: evaluated.length - passed,
    accuracy: evaluated.length ? passed / evaluated.length : null,
    questionsEvaluated: qEval,
    questionsPassed: qPass,
    questionAccuracy: qEval ? qPass / qEval : null,
    errorRate: records.length ? (records.length - ok.length) / records.length : null,
    formatValidRate: ok.length ? ok.filter((r) => r.formatValid).length / ok.length : null,
    latency: {
      avg: mean(lat),
      p50: percentile(lat, 0.5),
      p95: percentile(lat, 0.95),
      min: lat[0] ?? null,
      max: lat[lat.length - 1] ?? null,
    },
    inputTokens: records.reduce((s, r) => s + (r.usage?.input_tokens ?? 0), 0),
    outputTokens: records.reduce((s, r) => s + (r.usage?.output_tokens ?? 0), 0),
    costUsd: cost,
    avgCostUsd: ok.length ? cost / ok.length : null,
    errorsByType,
    bySuite,
  };
}

export interface AnswerSample {
  record: TestRecord;
  qid: string;
  answer: Answer;
}

export function answerSamples(records: TestRecord[]): AnswerSample[] {
  const out: AnswerSample[] = [];
  for (const record of records) {
    if (record.status !== 'success' || !record.response) continue;
    for (const [qid, answer] of Object.entries(record.response.answers)) out.push({ record, qid, answer });
  }
  return out;
}

/** Accuracy grouped by a key, e.g. category or meta.focus. */
export function accuracyBy(
  records: TestRecord[],
  key: (r: TestRecord) => string | undefined,
): { key: string; total: number; passed: number; accuracy: number }[] {
  const groups = new Map<string, { total: number; passed: number }>();
  for (const r of records) {
    if (r.status !== 'success' || r.pass === null) continue;
    const k = key(r) ?? 'other';
    const g = groups.get(k) ?? { total: 0, passed: 0 };
    g.total++;
    if (r.pass) g.passed++;
    groups.set(k, g);
  }
  return [...groups.entries()]
    .map(([k, g]) => ({ key: k, ...g, accuracy: g.passed / g.total }))
    .sort((a, b) => b.total - a.total);
}

/** Per-question accuracy across records (question id → pass rate). */
export function accuracyByQuestion(records: TestRecord[]) {
  const groups = new Map<string, { total: number; passed: number }>();
  for (const r of records) {
    if (r.status !== 'success') continue;
    for (const [qid, e] of Object.entries(r.evaluation ?? {})) {
      const g = groups.get(qid) ?? { total: 0, passed: 0 };
      g.total++;
      if (e.pass) g.passed++;
      groups.set(qid, g);
    }
  }
  return [...groups.entries()].map(([key, g]) => ({ key, ...g, accuracy: g.passed / g.total }));
}

export interface QuestionConsistency {
  qid: string;
  type: Answer['type'];
  runs: number;
  /** Choice: share of runs that picked the most common option. */
  agreement?: number;
  modeChoice?: string;
  counts?: Record<string, number>;
  /** Noul / Score raw values. */
  values?: number[];
  mean?: number | null;
  std?: number | null;
  min?: number;
  max?: number;
  /** Choice/Score confidence spread. */
  confidenceStd?: number | null;
}

export interface ConsistencyReport {
  fingerprint: string;
  runs: number;
  errors: number;
  /** Share of successful runs whose answers were byte-identical to the first. */
  identicalRate: number | null;
  /** Share of successful runs with a valid format and the same answer keys/types. */
  formatConsistency: number | null;
  latency: { mean: number | null; std: number | null; min: number | null; max: number | null };
  questions: QuestionConsistency[];
}

export function consistencyOf(records: TestRecord[]): ConsistencyReport | null {
  if (!records.length) return null;
  const ok = records.filter((r) => r.status === 'success' && r.response);
  const firstAnswers = ok[0] ? JSON.stringify(ok[0].response!.answers) : null;
  const shape = (r: TestRecord) =>
    JSON.stringify(
      Object.entries(r.response!.answers)
        .map(([k, a]) => [k, a.type, Object.keys(a).sort().join(',')])
        .sort(),
    );
  const firstShape = ok[0] ? shape(ok[0]) : null;
  const lat = ok.map((r) => r.latencyMs);

  const qids = ok[0] ? Object.keys(ok[0].response!.answers) : [];
  const questions: QuestionConsistency[] = qids.map((qid) => {
    const answers = ok.map((r) => r.response!.answers[qid]).filter(Boolean);
    const type = answers[0]?.type ?? 'noul';
    const q: QuestionConsistency = { qid, type, runs: answers.length };
    if (type === 'choice') {
      const counts: Record<string, number> = {};
      for (const a of answers) if (a.type === 'choice') counts[a.choice] = (counts[a.choice] ?? 0) + 1;
      const [modeChoice, modeCount] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
      q.counts = counts;
      q.modeChoice = modeChoice;
      q.agreement = answers.length ? modeCount / answers.length : undefined;
      q.confidenceStd = stdDev(answers.map((a) => (a.type === 'choice' ? a.confidence : 0)));
    } else {
      const values = answers.map((a) => (a.type === 'noul' ? a.noul : a.type === 'score' ? a.score : 0));
      q.values = values;
      q.mean = mean(values);
      q.std = stdDev(values);
      q.min = Math.min(...values);
      q.max = Math.max(...values);
      if (type === 'score') q.confidenceStd = stdDev(answers.map((a) => (a.type === 'score' ? a.confidence : 0)));
    }
    return q;
  });

  return {
    fingerprint: fingerprint(records[0].request),
    runs: records.length,
    errors: records.length - ok.length,
    identicalRate: ok.length ? ok.filter((r) => JSON.stringify(r.response!.answers) === firstAnswers).length / ok.length : null,
    formatConsistency: ok.length ? ok.filter((r) => r.formatValid && shape(r) === firstShape).length / ok.length : null,
    latency: {
      mean: mean(lat),
      std: stdDev(lat),
      min: lat.length ? Math.min(...lat) : null,
      max: lat.length ? Math.max(...lat) : null,
    },
    questions,
  };
}

/** Agreement across records that share meta.paraphraseGroup (same meaning, different wording). */
export function paraphraseAgreement(records: TestRecord[]) {
  // One record per case (the first repeat), so repeat noise is not counted as wording variation.
  const groups = new Map<string, TestRecord[]>();
  const seen = new Set<string>();
  for (const r of records) {
    const g = r.meta?.paraphraseGroup;
    if (!g || r.status !== 'success') continue;
    const caseKey = `${g}:${r.caseId ?? r.meta?.key ?? r.id}`;
    if (seen.has(caseKey)) continue;
    seen.add(caseKey);
    groups.set(g, [...(groups.get(g) ?? []), r]);
  }
  return [...groups.entries()].map(([group, rs]) => {
    const perQuestion: Record<string, { agreement?: number; spread?: number }> = {};
    const qids = new Set(rs.flatMap((r) => Object.keys(r.response?.answers ?? {})));
    for (const qid of qids) {
      const answers = rs.map((r) => r.response!.answers[qid]).filter(Boolean);
      if (answers[0]?.type === 'choice') {
        const counts: Record<string, number> = {};
        for (const a of answers) if (a.type === 'choice') counts[a.choice] = (counts[a.choice] ?? 0) + 1;
        perQuestion[qid] = { agreement: Math.max(...Object.values(counts)) / answers.length };
      } else {
        const vals = answers.map((a) => (a.type === 'noul' ? a.noul : a.type === 'score' ? a.score : 0));
        perQuestion[qid] = { spread: Math.max(...vals) - Math.min(...vals) };
      }
    }
    return {
      group,
      cases: rs.length,
      passRate: rs.some((r) => r.pass !== null) ? rs.filter((r) => r.pass === true).length / rs.filter((r) => r.pass !== null).length : null,
      perQuestion,
    };
  });
}
