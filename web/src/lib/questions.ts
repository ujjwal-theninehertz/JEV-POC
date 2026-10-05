import type { Expectation, JsonValue, Question, QuestionType, Questions } from '../../../shared/types.ts';

/** Editable form of a question, used by every lab's editor. */
export interface QModel {
  uid: string;
  id: string;
  type: QuestionType;
  instructions: string;
  options: { uid: string; key: string; description: string }[];
  yes: string;
  no: string;
  levels: { uid: string; text: string }[];
}

export const uid = () => Math.random().toString(36).slice(2, 10);

/** Text that parses as a JSON object/array is sent as structured JSON (docs: "Advanced: structure"). */
export function parseMaybeJson(text: string): JsonValue {
  const t = text.trim();
  if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
    try {
      return JSON.parse(t) as JsonValue;
    } catch {
      return text;
    }
  }
  return text;
}

export function isJsonText(text: string): boolean {
  return typeof parseMaybeJson(text) !== 'string';
}

export function toQuestion(m: QModel): Question {
  const instructions = parseMaybeJson(m.instructions);
  if (m.type === 'choice') {
    return {
      type: 'choice',
      instructions,
      criteria: Object.fromEntries(
        m.options.filter((o) => o.key.trim()).map((o) => [o.key.trim(), o.description.trim() ? parseMaybeJson(o.description) : null]),
      ),
    };
  }
  if (m.type === 'noul') {
    const criteria: { true?: JsonValue; false?: JsonValue } = {};
    if (m.yes.trim()) criteria.true = m.yes.trim();
    if (m.no.trim()) criteria.false = m.no.trim();
    return Object.keys(criteria).length ? { type: 'noul', instructions, criteria } : { type: 'noul', instructions };
  }
  return { type: 'score', instructions, criteria: m.levels.filter((l) => l.text.trim()).map((l) => parseMaybeJson(l.text)) };
}

export function toQuestions(models: QModel[]): Questions {
  return Object.fromEntries(models.map((m) => [m.id.trim(), toQuestion(m)]));
}

const str = (v: JsonValue | null | undefined) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));

export function fromQuestion(id: string, q: Question): QModel {
  return {
    uid: uid(),
    id,
    type: q.type,
    instructions: str(q.instructions),
    options: q.type === 'choice' ? Object.entries(q.criteria).map(([key, d]) => ({ uid: uid(), key, description: str(d) })) : [],
    yes: q.type === 'noul' ? str(q.criteria?.true) : '',
    no: q.type === 'noul' ? str(q.criteria?.false) : '',
    levels: q.type === 'score' ? q.criteria.map((t) => ({ uid: uid(), text: str(t) })) : [],
  };
}

export function blankQuestion(type: QuestionType, id: string): QModel {
  const base = { uid: uid(), id, type, instructions: '', options: [], yes: '', no: '', levels: [] };
  if (type === 'choice')
    return {
      ...base,
      instructions: 'Which option best describes the message?',
      options: [
        { uid: uid(), key: 'option_a', description: '' },
        { uid: uid(), key: 'option_b', description: '' },
        { uid: uid(), key: 'other', description: 'Anything else' },
      ],
    };
  if (type === 'noul') return { ...base, instructions: 'Is this statement true for the message?' };
  return {
    ...base,
    instructions: 'How strongly does the message show this quality?',
    levels: ['Not at all', 'Somewhat', 'Strongly'].map((text) => ({ uid: uid(), text })),
  };
}

/** Client-side validation mirroring the API limits. Returns messages keyed by field. */
export function validateQuestion(m: QModel, others: QModel[] = []): string[] {
  const errs: string[] = [];
  if (!m.id.trim()) errs.push('Question id is required.');
  else if (!/^[A-Za-z0-9_.-]+$/.test(m.id.trim())) errs.push('Question id: letters, numbers, _ . - only.');
  if (others.some((o) => o.uid !== m.uid && o.id.trim() === m.id.trim())) errs.push(`Duplicate question id "${m.id}".`);
  if (!m.instructions.trim()) errs.push('Instructions are required.');
  if (m.type === 'choice') {
    const keys = m.options.map((o) => o.key.trim()).filter(Boolean);
    if (keys.length < 2) errs.push('A Choice needs at least 2 options.');
    if (keys.length > 255) errs.push('A Choice allows at most 255 options.');
    if (new Set(keys).size !== keys.length) errs.push('Option keys must be unique.');
  }
  if (m.type === 'score') {
    const n = m.levels.filter((l) => l.text.trim()).length;
    if (n < 2) errs.push('A Score needs at least 2 levels.');
    if (n > 10) errs.push('A Score allows at most 10 levels.');
  }
  return errs;
}

export type ExpectDraft =
  | { kind: 'none' }
  | { kind: 'choice'; oneOf: string[] }
  | { kind: 'yes' }
  | { kind: 'no' }
  | { kind: 'range'; lo: number; hi: number };

export function toExpectation(d: ExpectDraft): Expectation | undefined {
  if (d.kind === 'choice') return d.oneOf.length ? { oneOf: d.oneOf } : undefined;
  if (d.kind === 'yes') return { is: true };
  if (d.kind === 'no') return { is: false };
  if (d.kind === 'range') return { between: [Math.min(d.lo, d.hi), Math.max(d.lo, d.hi)] };
  return undefined;
}
