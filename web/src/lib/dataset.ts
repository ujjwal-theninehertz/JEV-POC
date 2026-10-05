import { checkExpectation } from '../../../shared/evaluate.ts';
import type { BatchItem, Dataset, DatasetCase, Expectation, Questions } from '../../../shared/types.ts';

/** RFC 4180-ish CSV parser: quoted fields, doubled quotes, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

function parseExpected(question: string, type: string, raw: string): Expectation {
  const v = raw.trim().toLowerCase();
  if (!v) throw new Error(`Empty expected value for ${question}`);
  if (type === 'choice') return { oneOf: raw.split('|').map((s) => s.trim()).filter(Boolean) };
  if (type === 'noul' && (v === 'yes' || v === 'true')) return { is: true };
  if (type === 'noul' && (v === 'no' || v === 'false')) return { is: false };
  const m = v.match(/^(-?[\d.]+)\s*[-–]\s*(-?[\d.]+)$/);
  if (m) return { between: [Number(m[1]), Number(m[2])] };
  throw new Error(`Cannot read expected value “${raw}” for ${question}`);
}

/**
 * CSV columns: id,title,input_type,state,question,expected.
 * `question` names a question set from the built-in dataset. Rows sharing an id merge into one case.
 */
export function datasetFromCsv(text: string, base: Dataset, name: string): Dataset {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('The CSV has no data rows.');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (n: string) => {
    const i = header.indexOf(n);
    if (i === -1) throw new Error(`Missing column “${n}”. Expected: id,title,input_type,state,question,expected`);
    return i;
  };
  const [ci, ct, cy, cs, cq, ce] = ['id', 'title', 'input_type', 'state', 'question', 'expected'].map(col);
  const cases = new Map<string, DatasetCase>();
  rows.slice(1).forEach((r, n) => {
    const qid = r[cq]?.trim();
    const q = base.questionSets[qid];
    if (!q) throw new Error(`Row ${n + 2}: unknown question “${qid}”. Use one of: ${Object.keys(base.questionSets).join(', ')}`);
    const id = r[ci]?.trim() || `row${n + 2}`;
    const c = cases.get(id) ?? { id, title: r[ct]?.trim() || id, inputType: r[cy]?.trim() || 'standard', focus: q.type, state: r[cs] ?? '', expected: {} };
    let exp: Expectation;
    try {
      exp = parseExpected(qid, q.type, r[ce] ?? '');
    } catch (e) {
      throw new Error(`Row ${n + 2}: ${(e as Error).message}`);
    }
    const problem = checkExpectation(qid, q, exp);
    if (problem) throw new Error(`Row ${n + 2}: ${problem}`);
    c.expected[qid] = exp;
    if (Object.keys(c.expected).length > 1) c.focus = 'multi';
    cases.set(id, c);
  });
  return { ...base, name, description: `Uploaded from ${name}`, cases: [...cases.values()] };
}

export function validateDataset(d: unknown): Dataset {
  const ds = d as Dataset;
  if (!ds || typeof ds !== 'object' || !Array.isArray(ds.cases) || !ds.questionSets) {
    throw new Error('JSON must have “questionSets” and a “cases” array (see data/dataset.json).');
  }
  for (const c of ds.cases) {
    if (!c.id || c.state === undefined || !c.expected || typeof c.expected !== 'object') throw new Error(`Case ${c.id ?? '?'} needs id, state and expected.`);
    if (!Object.keys(c.expected).length) throw new Error(`Case ${c.id}: expected is empty.`);
    for (const [k, e] of Object.entries(c.expected)) {
      const problem = checkExpectation(k, ds.questionSets[k], e);
      if (problem) throw new Error(`Case ${c.id}: ${problem}`);
    }
    if (!c.focus) c.focus = Object.keys(c.expected).length > 1 ? 'multi' : ds.questionSets[Object.keys(c.expected)[0]].type;
    if (!c.inputType) c.inputType = 'standard';
    if (!c.title) c.title = c.id;
  }
  return { name: ds.name ?? 'Uploaded dataset', version: ds.version ?? 1, description: ds.description ?? '', noulThreshold: ds.noulThreshold ?? 0.5, questionSets: ds.questionSets, cases: ds.cases };
}

export function caseToItem(ds: Dataset, c: DatasetCase): BatchItem {
  const questions: Questions = Object.fromEntries(Object.keys(c.expected).map((k) => [k, ds.questionSets[k]]));
  const thresholds = Object.fromEntries(Object.keys(c.expected).filter((k) => ds.questionSets[k].type === 'noul').map((k) => [k, ds.noulThreshold]));
  return {
    caseId: c.id,
    label: c.title,
    category: c.inputType,
    meta: { focus: c.focus, ...(c.paraphraseGroup ? { paraphraseGroup: c.paraphraseGroup } : {}) },
    state: c.state,
    questions,
    expected: c.expected,
    thresholds,
  };
}

export function describeExpected(e: Expectation): string {
  if ('oneOf' in e && Array.isArray(e.oneOf)) return e.oneOf.join(' | ');
  if ('is' in e) return e.is ? 'yes' : 'no';
  if ('between' in e && Array.isArray(e.between)) return `${e.between[0]}–${e.between[1]}`;
  return JSON.stringify(e);
}
