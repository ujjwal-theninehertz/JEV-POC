// Offline simulator: lets the UI and runners be exercised without a TypeSafe key.
// Answers come from a crude keyword heuristic. Every record it produces is tagged
// source="simulated" and the UI marks it as such. Never present these numbers as Jev results.

import type { Answer, JsonValue, Question, SystemOneRequest, SystemOneResponse } from '../shared/types.ts';
import type { CallResult } from './typesafe.ts';

const STOP = new Set(
  'a an the and or of to in on for is are was be this that it with as at by from my me i you your we our not no do does did any have has can will just about'.split(' '),
);

const NEGATIVE = [
  'angry', 'furious', 'terrible', 'worst', 'ridiculous', 'unacceptable', 'awful', 'useless', 'joke', 'disgusting',
  'lawyer', 'legal', 'never again', 'scam', 'pathetic', 'horrible', 'fed up', 'sick of', 'third time', 'still',
  'again', 'frustrat', 'annoy', 'disappoint', 'wtf', 'seriously', 'cancel', 'review', 'hate',
];

function text(v: JsonValue | undefined | null): string {
  if (v === null || v === undefined) return '';
  return typeof v === 'string' ? v : JSON.stringify(v);
}

function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s_]/g, ' ')
    .split(/[\s_]+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

function stem(w: string) {
  return w.replace(/(ing|ed|es|s|ly)$/, '');
}

function overlap(stateWords: Set<string>, target: string): number {
  const t = words(target).map(stem);
  if (!t.length) return 0;
  let hits = 0;
  for (const w of t) if (stateWords.has(w)) hits++;
  return hits / Math.sqrt(t.length);
}

function jitter(scale: number) {
  return (Math.random() - 0.5) * 2 * scale;
}

function softmax(xs: number[], temp: number): number[] {
  const m = Math.max(...xs);
  const e = xs.map((x) => Math.exp((x - m) / temp));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}

function round(n: number, d = 4) {
  return Math.round(n * 10 ** d) / 10 ** d;
}

function intensity(raw: string): number {
  const s = raw.toLowerCase();
  let score = 0;
  for (const w of NEGATIVE) if (s.includes(w)) score += 0.55;
  score += Math.min((raw.match(/!/g) ?? []).length * 0.35, 1.2);
  const letters = raw.replace(/[^a-zA-Z]/g, '');
  const caps = letters.length ? raw.replace(/[^A-Z]/g, '').length / letters.length : 0;
  if (caps > 0.4 && letters.length > 8) score += 1.1;
  return score;
}

function answer(q: Question, stateRaw: string, stateWords: Set<string>): Answer {
  if (q.type === 'choice') {
    const keys = Object.keys(q.criteria);
    const logits = keys.map((k, i) => {
      const fallback = /other|none|unknown|irrelevant/.test(k) ? 0.35 : 0;
      return overlap(stateWords, `${k} ${text(q.criteria[k])}`) * 1.6 + fallback + (i === 0 ? 0.08 : 0) + jitter(0.06);
    });
    const probs = softmax(logits, stateWords.size ? 0.35 : 3);
    const top = probs.indexOf(Math.max(...probs));
    const n = keys.length;
    return {
      type: 'choice',
      choice: keys[top],
      probabilities: Object.fromEntries(keys.map((k, i) => [k, round(probs[i])])),
      confidence: round(Math.max(0, (n * probs[top] - 1) / (n - 1))),
    };
  }

  if (q.type === 'noul') {
    const target = `${text(q.instructions)} ${text(q.criteria?.true)}`;
    let x = overlap(stateWords, target) * 2.2 - 1.3;
    if (/urgen|asap|time/.test(target.toLowerCase())) x += /asap|urgent|immediately|today|now|right away/.test(stateRaw.toLowerCase()) ? 2.4 : -0.6;
    if (/\b(don't|do not|no need|never)\b/i.test(stateRaw)) x -= 0.9;
    const p = 1 / (1 + Math.exp(-(x + jitter(0.15)) * 1.8));
    return { type: 'noul', noul: round(Math.min(1, Math.max(0, p)), 3) };
  }

  const n = q.criteria.length;
  const center = Math.min(n - 1, Math.max(0, (intensity(stateRaw) / 3.2) * (n - 1) + jitter(0.12)));
  const raw = Array.from({ length: n }, (_, i) => Math.exp(-((i - center) ** 2) / 0.45));
  const s = raw.reduce((a, b) => a + b, 0);
  const probs = raw.map((v) => v / s);
  const score = probs.reduce((acc, p, i) => acc + p * i, 0);
  const peak = probs.indexOf(Math.max(...probs));
  const spread = probs.reduce((acc, p, i) => acc + p * Math.abs(i - peak), 0);
  const even = probs.reduce((acc, _, i) => acc + Math.abs(i - (n - 1) / 2), 0) / n;
  return {
    type: 'score',
    score: round(score, 3),
    legend: Object.fromEntries(q.criteria.map((c, i) => [String(i), text(c)])),
    probabilities: Object.fromEntries(probs.map((p, i) => [String(i), round(p)])),
    confidence: round(Math.max(0, Math.min(1, 1 - spread / even))),
  };
}

export async function simulateSystemOne(body: SystemOneRequest): Promise<CallResult<SystemOneResponse>> {
  const stateRaw = text(body.state);
  const size = JSON.stringify(body).length;
  const latency = 140 + Math.random() * 260 + size * 0.02 + Object.keys(body.questions).length * 6;
  await new Promise((r) => setTimeout(r, latency));

  if (!stateRaw.trim()) {
    return {
      ok: false,
      status: 422,
      latencyMs: latency,
      totalMs: latency,
      retries: 0,
      error: { type: 'validation_error', message: 'state: must not be empty (simulated)', status: 422 },
    };
  }
  if (Math.random() < 0.01) {
    return {
      ok: false,
      status: 529,
      latencyMs: latency,
      totalMs: latency,
      retries: 0,
      error: { type: 'overloaded', message: 'Simulated transient overload', status: 529 },
    };
  }

  const stateWords = new Set(words(stateRaw).map(stem));
  const answers: Record<string, Answer> = {};
  for (const [qid, q] of Object.entries(body.questions)) answers[qid] = answer(q, stateRaw, stateWords);
  return {
    ok: true,
    status: 200,
    requestId: `sim_${Math.random().toString(36).slice(2, 12)}`,
    latencyMs: latency,
    totalMs: latency,
    retries: 0,
    json: {
      model: 'jev-simulator',
      answers,
      usage: { input_tokens: Math.ceil(size / 3.8) + 180, output_tokens: 8 + Object.keys(answers).length * 7 },
    },
  };
}
