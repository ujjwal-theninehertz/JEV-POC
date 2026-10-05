// Headless benchmark over data/dataset.json. Results stream into the dashboard if it is open.
//   npm run dataset -- [--repeats 3] [--concurrency 6] [--focus choice] [--limit 20] [--simulate]
import '../server/env.ts';
import fs from 'node:fs';
import path from 'node:path';
import { accuracyBy, accuracyByQuestion, paraphraseAgreement, summarize } from '../shared/metrics.ts';
import type { BatchItem, Dataset, Questions, TestRecord } from '../shared/types.ts';
import { JevConfig, runBatch } from '../server/engine.ts';
import { DATA_DIR, ResultStore } from '../server/store.ts';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : (args[i + 1] ?? 'true');
};
const repeats = Number(flag('repeats') ?? 1);
const concurrency = Number(flag('concurrency') ?? 6);
const focus = flag('focus');
const limit = flag('limit') ? Number(flag('limit')) : undefined;
const file = flag('file') ?? path.join(DATA_DIR, 'dataset.json');

const cfg = new JevConfig();
if (args.includes('--simulate')) cfg.mode = 'simulated';
if (cfg.mode === 'live' && !cfg.apiKey) {
  console.error('No TYPESAFE_API_KEY. Add it to .env, or pass --simulate to exercise the pipeline offline.');
  process.exit(1);
}

const ds = JSON.parse(fs.readFileSync(file, 'utf8')) as Dataset;
let cases = ds.cases.filter((c) => !focus || c.focus === focus);
if (limit) cases = cases.slice(0, limit);
const items: BatchItem[] = cases.map((c) => ({
  caseId: c.id,
  label: c.title,
  category: c.inputType,
  meta: { focus: c.focus, ...(c.paraphraseGroup ? { paraphraseGroup: c.paraphraseGroup } : {}) },
  state: c.state,
  questions: Object.fromEntries(Object.keys(c.expected).map((k) => [k, ds.questionSets[k]])) as Questions,
  expected: c.expected,
  thresholds: Object.fromEntries(Object.keys(c.expected).filter((k) => ds.questionSets[k].type === 'noul').map((k) => [k, ds.noulThreshold])),
}));

console.log(`${ds.name} · ${items.length} cases × ${repeats} · concurrency ${concurrency} · mode ${cfg.mode} · model ${cfg.defaultModel}`);
const store = new ResultStore();
const started = Date.now();
const handle = runBatch({ suite: 'dataset', name: `${ds.name} (CLI)${repeats > 1 ? ` × ${repeats}` : ''}`, items, repeats, concurrency }, cfg, (r, s) => {
  store.add(r);
  const mark = r.status === 'error' ? '\x1b[33mE\x1b[0m' : r.pass ? '\x1b[32m.\x1b[0m' : '\x1b[31mF\x1b[0m';
  process.stdout.write(mark);
  if (s.done % 50 === 0) process.stdout.write(` ${s.done}/${s.total}\n`);
});
process.on('SIGINT', () => {
  console.log('\nStopping after in-flight requests…');
  handle.cancel();
});
const status = await handle.done;
const records = store.all().filter((r) => r.batchId === status.id);
const wall = (Date.now() - started) / 1000;

const s = summarize(records);
const byCase = new Map<string, TestRecord[]>();
for (const r of records) if (r.caseId && r.status === 'success') byCase.set(r.caseId, [...(byCase.get(r.caseId) ?? []), r]);
const repeated = [...byCase.values()].filter((rs) => rs.length > 1);
const identical = repeated.filter((rs) => rs.every((r) => JSON.stringify(r.response?.answers) === JSON.stringify(rs[0].response?.answers))).length;
const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);
const failures = records.filter((r) => r.status === 'success' && r.pass === false);

const report = {
  dataset: ds.name,
  mode: cfg.mode,
  model: records.find((r) => r.model)?.model ?? cfg.defaultModel,
  batchId: status.id,
  startedAt: status.startedAt,
  finishedAt: status.finishedAt,
  wallSeconds: wall,
  cases: items.length,
  repeats,
  concurrency,
  summary: s,
  consistency: repeated.length ? { casesRepeated: repeated.length, identicalAnswers: identical, rate: identical / repeated.length } : null,
  accuracyByFocus: accuracyBy(records, (r) => r.meta?.focus),
  accuracyByInputType: accuracyBy(records, (r) => r.category),
  accuracyByQuestion: accuracyByQuestion(records),
  paraphraseGroups: paraphraseAgreement(records),
  failures: failures.map((r) => ({ caseId: r.caseId, title: r.label, inputType: r.category, evaluation: r.evaluation })),
  errors: records.filter((r) => r.status === 'error').map((r) => ({ caseId: r.caseId, error: r.error })),
};

const md = [
  `# Jev benchmark · ${ds.name}`,
  '',
  `${new Date(status.startedAt).toLocaleString()} · mode **${cfg.mode}** · model \`${report.model}\` · ${items.length} cases × ${repeats} · concurrency ${concurrency} · ${wall.toFixed(1)} s`,
  cfg.mode === 'simulated' ? '\n> Simulated run: answers come from the local heuristic, not from Jev.\n' : '',
  '| Metric | Value |',
  '| --- | --- |',
  `| Case accuracy | ${pct(s.accuracy)} (${s.passed}/${s.evaluated}) |`,
  `| Question accuracy | ${pct(s.questionAccuracy)} (${s.questionsPassed}/${s.questionsEvaluated}) |`,
  `| Consistency across repeats | ${report.consistency ? `${pct(report.consistency.rate)} identical (${identical}/${repeated.length})` : 'n/a (repeats = 1)'} |`,
  `| Latency avg / p50 / p95 | ${s.latency.avg?.toFixed(0)} / ${s.latency.p50?.toFixed(0)} / ${s.latency.p95?.toFixed(0)} ms |`,
  `| Input tokens | ${s.inputTokens.toLocaleString()} |`,
  `| Cost | $${s.costUsd.toFixed(6)} |`,
  `| Error rate | ${pct(s.errorRate)} (${s.errors}) |`,
  `| Valid format | ${pct(s.formatValidRate)} |`,
  '',
  '## Accuracy by focus',
  '',
  '| Focus | Pass rate | Cases |',
  '| --- | --- | --- |',
  ...report.accuracyByFocus.map((g) => `| ${g.key} | ${pct(g.accuracy)} | ${g.passed}/${g.total} |`),
  '',
  '## Accuracy by question',
  '',
  '| Question | Pass rate | Answers |',
  '| --- | --- | --- |',
  ...report.accuracyByQuestion.map((g) => `| ${g.key} | ${pct(g.accuracy)} | ${g.passed}/${g.total} |`),
  '',
  '## Accuracy by input type',
  '',
  '| Input type | Pass rate | Cases |',
  '| --- | --- | --- |',
  ...report.accuracyByInputType.map((g) => `| ${g.key} | ${pct(g.accuracy)} | ${g.passed}/${g.total} |`),
  '',
  `## Failures (${failures.length})`,
  '',
  '| Case | Input type | Question | Expected | Actual |',
  '| --- | --- | --- | --- | --- |',
  ...failures.flatMap((r) =>
    Object.entries(r.evaluation ?? {})
      .filter(([, e]) => !e.pass)
      .map(([k, e]) => `| ${r.caseId} ${r.label} | ${r.category} | ${k} | ${e.expected} | ${e.actual} |`),
  ),
  '',
].join('\n');

const dir = path.join(DATA_DIR, 'reports');
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
fs.writeFileSync(path.join(dir, `benchmark-${stamp}.json`), JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(dir, `benchmark-${stamp}.md`), md);

console.log(`\n\nCase accuracy ${pct(s.accuracy)} · question accuracy ${pct(s.questionAccuracy)} · p50 ${s.latency.p50?.toFixed(0)} ms · p95 ${s.latency.p95?.toFixed(0)} ms · cost $${s.costUsd.toFixed(6)} · errors ${s.errors}`);
console.log(`Reports: data/reports/benchmark-${stamp}.{json,md}`);
