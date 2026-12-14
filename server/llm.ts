// Runs the exact same (state, questions) pair Jev receives through a chat LLM instead,
// for the Jev-vs-LLM comparison page. The LLM is asked to answer in Jev's own typed shape
// (choice+probabilities+confidence / score+probabilities+confidence / noul) so both sides
// can be rendered with the same result components and scored by the same confidence formula.

import { randomUUID } from 'node:crypto';
import { choiceConfidence, normalizeProbs, scoreConfidence } from '../shared/evaluate.ts';
import type { Answer, JsonValue, Question, Questions, RunInput, TestRecord } from '../shared/types.ts';
import { chatComplete } from './openai.ts';

export class LlmConfig {
  model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
  priceIn = numEnv('OPENAI_PRICE_INPUT_PER_MTOK', 2.5);
  priceOut = numEnv('OPENAI_PRICE_OUTPUT_PER_MTOK', 10);

  get apiKey(): string | null {
    return process.env.OPENAI_API_KEY?.trim() || null;
  }

  get configured() {
    return Boolean(this.apiKey);
  }
}

function numEnv(name: string, fallback: number) {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && process.env[name] !== undefined && process.env[name] !== '' ? v : fallback;
}

function text(v: JsonValue | undefined): string {
  if (v === undefined) return '';
  return typeof v === 'string' ? v : JSON.stringify(v);
}

/** The same instructions/options Jev gets, laid out for a chat model plus the exact JSON shape to reply in. */
function buildPrompt(state: JsonValue, questions: Questions): { system: string; user: string } {
  const qids = Object.keys(questions);
  const blocks = qids.map((qid) => {
    const q = questions[qid];
    const lines = [`Question id "${qid}" (type: ${q.type})`, `Instructions: ${text(q.instructions)}`];
    if (q.type === 'choice') {
      lines.push('Options:');
      for (const [key, desc] of Object.entries(q.criteria)) lines.push(`- ${key}${desc !== null && desc !== undefined ? `: ${text(desc)}` : ''}`);
      lines.push(
        `Reply shape for "${qid}": {"choice": "<one option key from the list above, exactly as written>", "probabilities": {${Object.keys(q.criteria)
          .map((k) => `"${k}": <0-1>`)
          .join(', ')}} (your best-guess likelihood for every option, should add up to roughly 1), "reason": "<one short sentence explaining the choice>"}`,
      );
    } else if (q.type === 'score') {
      lines.push('Levels, ordered lowest (0) to highest:');
      q.criteria.forEach((level, i) => lines.push(`${i}: ${text(level)}`));
      const max = q.criteria.length - 1;
      lines.push(
        `Reply shape for "${qid}": {"score": <a number from 0 to ${max}, decimals allowed if the message sits between two levels>, "probabilities": {${q.criteria
          .map((_, i) => `"${i}": <0-1>`)
          .join(', ')}} (your best-guess likelihood for every level, should add up to roughly 1), "reason": "<one short sentence explaining the score>"}`,
      );
    } else {
      if (q.criteria?.true) lines.push(`What counts as yes: ${text(q.criteria.true)}`);
      if (q.criteria?.false) lines.push(`What counts as no: ${text(q.criteria.false)}`);
      lines.push(`Reply shape for "${qid}": {"noul": <0-1, your estimated probability that the answer is yes>, "reason": "<one short sentence explaining the answer>"}`);
    }
    return lines.join('\n');
  });

  const system =
    'You are a precise classifier used in a benchmark. Answer strictly from the given state and the instructions for each question below; do not use outside knowledge about the specific people, products or prices mentioned. ' +
    'Give an honest, well-calibrated probability estimate for every option or level — not just 100% on one answer — since those numbers are compared against another model\'s probabilities. ' +
    'Reply with one JSON object only (no prose, no markdown fences): one key per question id, each matching that question\'s reply shape exactly.';
  const user = `STATE:\n${text(state)}\n\n${blocks.join('\n\n')}\n\nReply as one JSON object keyed by question id: {${qids.map((q) => `"${q}": {...}`).join(', ')}}`;
  return { system, user };
}

function clamp01(n: unknown): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return Math.max(0, Math.min(1, v));
}

/** Turns one parsed JSON field into a typed Answer, lenient to a model that slightly misses the schema. */
function toAnswer(q: Question, raw: unknown, issues: string[], qid: string): Answer {
  const r = (raw ?? {}) as Record<string, unknown>;

  if (q.type === 'choice') {
    const keys = Object.keys(q.criteria);
    const rawProbs = (r.probabilities ?? {}) as Record<string, unknown>;
    const probsByKey = keys.map((k) => (typeof rawProbs[k] === 'number' ? (rawProbs[k] as number) : 0));
    const allZero = probsByKey.every((p) => p === 0);
    let choice = typeof r.choice === 'string' && keys.includes(r.choice) ? r.choice : undefined;
    if (!choice) {
      issues.push(`${qid}: model's "choice" was missing or not one of the listed options; used its top probability instead`);
      choice = keys[allZero ? 0 : probsByKey.indexOf(Math.max(...probsByKey))];
    }
    if (allZero) issues.push(`${qid}: model gave no usable probabilities; assumed an even split`);
    const normalized = normalizeProbs(probsByKey);
    return {
      type: 'choice',
      choice,
      probabilities: Object.fromEntries(keys.map((k, i) => [k, round(normalized[i])])),
      confidence: round(choiceConfidence(normalized)),
    };
  }

  if (q.type === 'score') {
    const max = q.criteria.length - 1;
    const rawProbs = (r.probabilities ?? {}) as Record<string, unknown>;
    const probs = q.criteria.map((_, i) => (typeof rawProbs[String(i)] === 'number' ? (rawProbs[String(i)] as number) : 0));
    const allZero = probs.every((p) => p === 0);
    const normalized = normalizeProbs(probs);
    let score = typeof r.score === 'number' && Number.isFinite(r.score) ? Math.max(0, Math.min(max, r.score)) : undefined;
    if (score === undefined) {
      issues.push(`${qid}: model's "score" was missing or out of range; used the expected value of its own probabilities`);
      score = normalized.reduce((sum, p, i) => sum + p * i, 0);
    }
    if (allZero) issues.push(`${qid}: model gave no usable level probabilities; assumed an even split`);
    return {
      type: 'score',
      score: round(score, 3),
      legend: Object.fromEntries(q.criteria.map((c, i) => [String(i), text(c)])),
      probabilities: Object.fromEntries(normalized.map((p, i) => [String(i), round(p)])),
      confidence: round(scoreConfidence(normalized)),
    };
  }

  if (typeof r.noul !== 'number' || !Number.isFinite(r.noul)) issues.push(`${qid}: model's "noul" was missing or not a number; defaulted to 0.5 (fully uncertain)`);
  return { type: 'noul', noul: round(clamp01(r.noul)) };
}

function round(n: number, d = 4) {
  return Math.round(n * 10 ** d) / 10 ** d;
}

/** Calls the configured OpenAI model with the identical (state, questions) Jev received, and returns a TestRecord in the same shape Jev's own runner produces, so every existing result component works unchanged for the LLM side too. */
export async function runLlmTest(input: RunInput, cfg: LlmConfig, extra: Partial<TestRecord> = {}): Promise<TestRecord> {
  const base: Omit<TestRecord, 'status' | 'latencyMs' | 'totalMs' | 'retries'> = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    suite: input.suite,
    source: 'live',
    label: input.label,
    category: input.category,
    meta: { ...input.meta, engine: 'llm' },
    request: { state: input.state, model: cfg.model, questions: input.questions },
    formatValid: false,
    formatIssues: [],
    expected: input.expected,
    pass: null,
    ...extra,
  };

  if (!cfg.configured) {
    return { ...base, status: 'error', latencyMs: 0, totalMs: 0, retries: 0, error: { type: 'not_configured', message: 'No OpenAI API key. Add OPENAI_API_KEY to .env to run the LLM side of the comparison.' } };
  }

  const { system, user } = buildPrompt(input.state, input.questions);
  const result = await chatComplete(cfg.apiKey!, {
    model: cfg.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    response_format: { type: 'json_object' },
  });

  if (!result.ok) {
    return { ...base, status: 'error', httpStatus: result.status, requestId: result.requestId, latencyMs: Math.round(result.latencyMs), totalMs: Math.round(result.totalMs), retries: result.retries, error: result.error };
  }

  const content = result.json?.choices?.[0]?.message?.content ?? '';
  const issues: string[] = [];
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(content);
  } catch {
    return {
      ...base,
      status: 'error',
      httpStatus: result.status,
      requestId: result.requestId,
      latencyMs: Math.round(result.latencyMs),
      totalMs: Math.round(result.totalMs),
      retries: result.retries,
      error: { type: 'invalid_response', message: 'The model did not return valid JSON.', detail: content.slice(0, 500) },
    };
  }

  const answers: Record<string, Answer> = {};
  const reasons: Record<string, string> = {};
  for (const [qid, q] of Object.entries(input.questions)) {
    if (!(qid in parsed)) issues.push(`${qid}: missing from the model's reply`);
    answers[qid] = toAnswer(q, parsed[qid], issues, qid);
    const reason = (parsed[qid] as { reason?: unknown } | undefined)?.reason;
    if (typeof reason === 'string' && reason.trim()) reasons[qid] = reason.trim();
  }

  const usage = result.json?.usage;
  const inputTokens = usage?.prompt_tokens ?? 0;
  const outputTokens = usage?.completion_tokens ?? 0;
  const reasoningTokens = usage?.completion_tokens_details?.reasoning_tokens;

  return {
    ...base,
    status: 'success',
    httpStatus: result.status,
    requestId: result.requestId,
    latencyMs: Math.round(result.latencyMs),
    totalMs: Math.round(result.totalMs),
    retries: result.retries,
    response: { model: result.json!.model, answers, usage: { input_tokens: inputTokens, output_tokens: outputTokens } },
    llmReasons: Object.keys(reasons).length ? reasons : undefined,
    usage: { input_tokens: inputTokens, output_tokens: outputTokens },
    reasoningTokens: reasoningTokens || undefined,
    costUsd: (inputTokens * cfg.priceIn + outputTokens * cfg.priceOut) / 1_000_000,
    model: result.json!.model,
    formatValid: issues.length === 0,
    formatIssues: issues,
  };
}
