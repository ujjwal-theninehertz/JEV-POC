import type { Answer, Expectation, Question, QuestionEval, Questions, SystemOneResponse } from './types.ts';

export const DEFAULT_NOUL_THRESHOLD = 0.5;

/** Jev 1.13 list price: $0.042 per million input tokens, output free (docs.typesafe.ai/models). */
export const DEFAULT_PRICE_INPUT_PER_MTOK = 0.042;
export const DEFAULT_PRICE_OUTPUT_PER_MTOK = 0;

export function costUsd(
  usage: { input_tokens: number; output_tokens: number } | undefined,
  inputPerMTok = DEFAULT_PRICE_INPUT_PER_MTOK,
  outputPerMTok = DEFAULT_PRICE_OUTPUT_PER_MTOK,
): number | undefined {
  if (!usage) return undefined;
  return (usage.input_tokens * inputPerMTok + usage.output_tokens * outputPerMTok) / 1_000_000;
}

export function describeExpectation(exp: Expectation, threshold?: number): string {
  if ('oneOf' in exp) return exp.oneOf.join(' or ');
  if ('is' in exp) return `${exp.is ? 'YES' : 'NO'} (≥ ${fmt(exp.threshold ?? threshold ?? DEFAULT_NOUL_THRESHOLD)} = yes)`;
  return `${fmt(exp.between[0])} – ${fmt(exp.between[1])}`;
}

export function describeAnswer(answer: Answer | undefined): string {
  if (!answer) return 'missing';
  if (answer.type === 'choice') return answer.choice;
  if (answer.type === 'noul') return fmt(answer.noul);
  return fmt(answer.score);
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function evaluateOne(
  answer: Answer | undefined,
  exp: Expectation,
  threshold?: number,
): QuestionEval {
  const expected = describeExpectation(exp, threshold);
  if (!answer) return { pass: false, expected, actual: 'missing' };

  if ('oneOf' in exp) {
    if (answer.type !== 'choice') return { pass: false, expected, actual: `wrong type (${answer.type})` };
    return { pass: exp.oneOf.includes(answer.choice), expected, actual: answer.choice };
  }

  if ('is' in exp) {
    if (answer.type !== 'noul') return { pass: false, expected, actual: `wrong type (${answer.type})` };
    // A threshold set on the expectation itself wins over the run-wide one.
    const t = exp.threshold ?? threshold ?? DEFAULT_NOUL_THRESHOLD;
    const yes = answer.noul >= t;
    return { pass: yes === exp.is, expected, actual: `${yes ? 'YES' : 'NO'} (${fmt(answer.noul)})` };
  }

  const [lo, hi] = exp.between;
  const value = answer.type === 'noul' ? answer.noul : answer.type === 'score' ? answer.score : undefined;
  if (value === undefined) return { pass: false, expected, actual: `wrong type (${answer.type})` };
  return { pass: value >= lo && value <= hi, expected, actual: fmt(value) };
}

export function evaluate(
  response: SystemOneResponse | undefined,
  expected: Record<string, Expectation> | undefined,
  thresholds?: Record<string, number>,
): { evaluation?: Record<string, QuestionEval>; pass: boolean | null } {
  if (!expected || Object.keys(expected).length === 0) return { pass: null };
  const evaluation: Record<string, QuestionEval> = {};
  for (const [qid, exp] of Object.entries(expected)) {
    evaluation[qid] = evaluateOne(response?.answers?.[qid], exp, thresholds?.[qid]);
  }
  return { evaluation, pass: Object.values(evaluation).every((e) => e.pass) };
}

/** Returns a message when an expectation is malformed or does not fit its question. */
export function checkExpectation(qid: string, q: Question | undefined, e: unknown): string | null {
  if (!q) return `${qid}: expected value for a question that is not asked`;
  if (!e || typeof e !== 'object' || Array.isArray(e)) return `${qid}: expectation must be an object`;
  const x = e as Record<string, unknown>;
  if ('oneOf' in x) {
    if (q.type !== 'choice') return `${qid}: oneOf only applies to Choice questions`;
    if (!Array.isArray(x.oneOf) || !x.oneOf.length || !x.oneOf.every((k) => typeof k === 'string')) return `${qid}: oneOf must be a non-empty list of option keys`;
    const bad = (x.oneOf as string[]).filter((k) => !(k in q.criteria));
    return bad.length ? `${qid}: unknown option ${bad.map((b) => `"${b}"`).join(', ')}` : null;
  }
  if ('is' in x) {
    if (q.type !== 'noul') return `${qid}: is applies to Noul questions only`;
    if (typeof x.is !== 'boolean') return `${qid}: is must be true or false`;
    if (x.threshold !== undefined && !(typeof x.threshold === 'number' && x.threshold > 0 && x.threshold < 1)) return `${qid}: threshold must be between 0 and 1`;
    return null;
  }
  if ('between' in x) {
    if (q.type === 'choice') return `${qid}: between does not apply to Choice questions`;
    const b = x.between;
    if (!Array.isArray(b) || b.length !== 2 || !b.every((n) => typeof n === 'number' && Number.isFinite(n))) return `${qid}: between must be [low, high] numbers`;
    const max = q.type === 'score' ? q.criteria.length - 1 : 1;
    if (b[0] > b[1] || b[0] < 0 || b[1] > max) return `${qid}: between must satisfy 0 ≤ low ≤ high ≤ ${max}`;
    return null;
  }
  return `${qid}: expectation needs oneOf, is, or between`;
}

/**
 * Checks a response against the questions that were asked: every answer present,
 * types match, probabilities are well formed, values in range.
 */
export function validateFormat(questions: Questions, response: unknown): string[] {
  const issues: string[] = [];
  const r = response as Partial<SystemOneResponse> | null;
  if (!r || typeof r !== 'object') return ['response is not a JSON object'];
  if (typeof r.model !== 'string') issues.push('model missing');
  if (!r.usage || typeof r.usage.input_tokens !== 'number') issues.push('usage.input_tokens missing');
  if (!r.answers || typeof r.answers !== 'object') return [...issues, 'answers missing'];

  for (const key of Object.keys(r.answers)) {
    if (!(key in questions)) issues.push(`unexpected answer "${key}"`);
  }

  for (const [qid, q] of Object.entries(questions)) {
    const a = r.answers[qid] as Answer | undefined;
    if (!a) {
      issues.push(`${qid}: no answer`);
      continue;
    }
    if (a.type !== q.type) {
      issues.push(`${qid}: type ${a.type}, expected ${q.type}`);
      continue;
    }
    if (a.type === 'noul') {
      if (!inUnit(a.noul)) issues.push(`${qid}: noul ${a.noul} outside [0,1]`);
      continue;
    }
    if (!inUnit(a.confidence)) issues.push(`${qid}: confidence ${a.confidence} outside [0,1]`);
    const probs = a.probabilities ?? {};
    const sum = Object.values(probs).reduce((s, v) => s + v, 0);
    if (Math.abs(sum - 1) > 0.02) issues.push(`${qid}: probabilities sum to ${sum.toFixed(3)}`);

    if (a.type === 'choice' && q.type === 'choice') {
      const options = Object.keys(q.criteria);
      if (!options.includes(a.choice)) issues.push(`${qid}: choice "${a.choice}" not an option`);
      const missing = options.filter((o) => !(o in probs));
      if (missing.length) issues.push(`${qid}: no probability for ${missing.join(', ')}`);
    }
    if (a.type === 'score' && q.type === 'score') {
      const max = q.criteria.length - 1;
      if (!(a.score >= 0 && a.score <= max)) issues.push(`${qid}: score ${a.score} outside [0,${max}]`);
      if (Object.keys(a.legend ?? {}).length !== q.criteria.length) issues.push(`${qid}: legend size mismatch`);
    }
  }
  return issues;
}

function inUnit(n: unknown): boolean {
  return typeof n === 'number' && n >= -1e-9 && n <= 1 + 1e-9;
}

/**
 * Key for "same request": state + questions + model. Key order is kept on purpose:
 * Choice option order can change Jev's answer, so a reordered request is a different request.
 */
export function fingerprint(req: { state: unknown; questions: unknown; model: string }): string {
  return hash(JSON.stringify([req.state, req.questions, req.model]));
}

export function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Jev's own published confidence formulas (docs.typesafe.ai/confidence), applied here to an
 * LLM's self-reported probabilities so both sides are scored by the identical formula — the
 * LLM's number is never trusted as-is, only the probabilities it gives are used as input.
 */
export function choiceConfidence(probs: number[]): number {
  const n = probs.length;
  if (n < 2) return 1;
  const top = Math.max(...probs);
  return Math.max(0, Math.min(1, (n * top - 1) / (n - 1)));
}

export function scoreConfidence(probs: number[]): number {
  const n = probs.length;
  if (n < 2) return 1;
  const peak = probs.indexOf(Math.max(...probs));
  const spread = probs.reduce((sum, p, i) => sum + p * Math.abs(i - peak), 0);
  const evenSpread = Array.from({ length: n }, (_, i) => Math.abs(i - (n - 1) / 2)).reduce((a, b) => a + b, 0) / n;
  return Math.max(0, Math.min(1, 1 - spread / evenSpread));
}

/** Renormalizes to sum to 1; falls back to a uniform split if every value is zero or missing. */
export function normalizeProbs(values: number[]): number[] {
  const clamped = values.map((v) => (Number.isFinite(v) && v >= 0 ? v : 0));
  const sum = clamped.reduce((a, b) => a + b, 0);
  if (sum <= 0) return clamped.map(() => 1 / clamped.length);
  return clamped.map((v) => v / sum);
}
