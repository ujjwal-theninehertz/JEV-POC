import clsx from 'clsx';
import { ChevronRight, Database, Download, FileUp, Play, RotateCcw, Search, Square } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ChoiceAnswer, Dataset, DatasetCase, TestRecord } from '../../../shared/types.ts';
import { accuracyBy, accuracyByQuestion, paraphraseAgreement, summarize } from '../../../shared/metrics.ts';
import { ChartCard, ConfusionMatrix, HBarList, HistogramChart } from '../components/charts/charts.tsx';
import { Inspector } from '../components/Inspector.tsx';
import { StatusPill } from '../components/results/shared.tsx';
import { PageHeader } from '../components/Shell.tsx';
import { Badge, Button, Card, CountUp, EmptyState, Field, Progress, Skeleton, Stat, Tooltip, TypeTag } from '../components/ui.tsx';
import { useBatch } from '../hooks.ts';
import { api } from '../lib/api.ts';
import { caseToItem, datasetFromCsv, describeExpected, validateDataset } from '../lib/dataset.ts';
import { clockTime, estimateTokens, humanize, ms, num, pct, stateText, usd } from '../lib/format.ts';
import { useJev } from '../lib/store.ts';

type Outcome = 'all' | 'pass' | 'fail' | 'error' | 'not_run';

export function DatasetLab() {
  const [builtIn, setBuiltIn] = useState<Dataset | null>(null);
  const [ds, setDs] = useState<Dataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState('all');
  const [inputType, setInputType] = useState('all');
  const [outcome, setOutcome] = useState<Outcome>('all');
  const [repeats, setRepeats] = useState(1);
  const [concurrency, setConcurrency] = useState(6);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const batch = useBatch('dataset');
  const status = useJev((s) => s.status);
  const records = useJev((s) => s.records);

  useEffect(() => {
    api
      .dataset()
      .then((d) => (setBuiltIn(d), setDs(d)))
      .catch((e) => setLoadError((e as Error).message));
  }, []);

  // Batches survive in the results log even after a server restart, so derive the list from records.
  const runs = useMemo(() => {
    const m = new Map<string, { id: string; count: number; startedAt: string }>();
    for (const r of records) {
      if (r.suite !== 'dataset' || !r.batchId) continue;
      const e = m.get(r.batchId) ?? { id: r.batchId, count: 0, startedAt: r.createdAt };
      e.count++;
      if (r.createdAt < e.startedAt) e.startedAt = r.createdAt;
      m.set(r.batchId, e);
    }
    return [...m.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }, [records]);

  useEffect(() => {
    if (!batch.batchId && runs[0]) batch.setBatchId(runs[0].id);
  }, [runs, batch]);

  const results = batch.batchRecords;
  const latestByCase = useMemo(() => {
    const m = new Map<string, TestRecord>();
    for (const r of results) if (r.caseId) m.set(r.caseId, r);
    return m;
  }, [results]);

  const filtered = useMemo(() => {
    if (!ds) return [];
    const needle = q.trim().toLowerCase();
    return ds.cases.filter((c) => {
      if (focus !== 'all' && c.focus !== focus) return false;
      if (inputType !== 'all' && c.inputType !== inputType) return false;
      if (needle && !`${c.id} ${c.title} ${stateText(c.state)}`.toLowerCase().includes(needle)) return false;
      if (outcome !== 'all') {
        const r = latestByCase.get(c.id);
        const o = !r ? 'not_run' : r.status === 'error' ? 'error' : r.pass ? 'pass' : 'fail';
        if (o !== outcome) return false;
      }
      return true;
    });
  }, [ds, q, focus, inputType, outcome, latestByCase]);

  const scopeAll = filtered.length === ds?.cases.length;
  const estTokens = filtered.reduce((s, c) => s + estimateTokens(caseToItem(ds!, c).questions) + estimateTokens(c.state) + 160, 0) * repeats;
  const estCost = (estTokens * (status?.priceInputPerMTok ?? 0.042)) / 1_000_000;

  const run = () => {
    if (!ds || !filtered.length) return;
    batch.start({
      suite: 'dataset',
      name: `${ds.name}${scopeAll ? '' : ` (${filtered.length} filtered)`}${repeats > 1 ? ` × ${repeats}` : ''}`,
      concurrency,
      repeats,
      items: filtered.map((c) => caseToItem(ds, c)),
    });
    setOutcome('all');
  };

  const onFile = async (file: File) => {
    try {
      const text = await file.text();
      const base = builtIn ?? ds;
      if (!base) throw new Error('Built-in dataset not loaded yet.');
      const next = file.name.toLowerCase().endsWith('.csv') ? datasetFromCsv(text, base, file.name) : validateDataset(JSON.parse(text));
      setDs(next);
      toast.success(`Loaded ${next.cases.length} cases from ${file.name}`);
    } catch (e) {
      toast.error(`Could not load ${file.name}`, { description: (e as Error).message });
    }
  };

  const focuses = ds ? [...new Set(ds.cases.map((c) => c.focus))] : [];
  const inputTypes = ds ? [...new Set(ds.cases.map((c) => c.inputType))].sort() : [];

  return (
    <>
      <PageHeader
        eyebrow="Evaluation · Benchmark"
        title="Dataset benchmark"
        description="Run a labelled set of test cases and measure accuracy, consistency, latency, cost and error rate. The built-in set has 100 customer-support cases with expected answers."
        actions={
          <>
            <input ref={fileRef} type="file" accept=".json,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            <Button icon={<FileUp className="size-4" />} onClick={() => fileRef.current?.click()}>
              Upload dataset
            </Button>
            <a href="/api/sample-upload.csv" className="inline-flex h-9.5 items-center gap-2 rounded-[10px] px-3 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
              <Download className="size-4" /> Sample CSV
            </a>
            {ds !== builtIn && builtIn && (
              <Button variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => setDs(builtIn)}>
                Built-in set
              </Button>
            )}
          </>
        }
      />

      {loadError && (
        <Card className="mb-6">
          <EmptyState icon={<Database className="size-5" />} title="Dataset not available">
            {loadError}
          </EmptyState>
        </Card>
      )}

      <div
        onDragOver={(e) => (e.preventDefault(), setDrag(true))}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onFile(f);
        }}
        className={clsx('grid gap-6 rounded-2xl transition-shadow xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]', drag && 'ring-2 ring-accent ring-offset-4 ring-offset-bg')}
      >
        <Card title={ds?.name ?? 'Loading dataset…'} subtitle={ds?.description}>
          {!ds ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-16" />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Stat label="Cases" value={<CountUp value={ds.cases.length} />} />
                <Stat label="Questions" value={<CountUp value={ds.cases.reduce((s, c) => s + Object.keys(c.expected).length, 0)} />} sub="all labelled" />
                <Stat label="Input types" value={inputTypes.length} />
                <Stat label="Noul threshold" value={ds.noulThreshold.toFixed(2)} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {focuses.map((f) => (
                  <Badge key={f} tone={f === 'multi' ? 'accent' : (f as 'choice')}>
                    {humanize(f)} · {ds.cases.filter((c) => c.focus === f).length}
                  </Badge>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {inputTypes.map((t) => (
                  <Badge key={t}>
                    {humanize(t)} · {ds.cases.filter((c) => c.inputType === t).length}
                  </Badge>
                ))}
              </div>
              <p className="text-xs text-ink-3">Drop a .json (same schema as data/dataset.json) or .csv (id,title,input_type,state,question,expected) anywhere on this panel.</p>
            </div>
          )}
        </Card>

        <Card title="Run the benchmark" subtitle={scopeAll ? 'All cases' : `${filtered.length} of ${ds?.cases.length ?? 0} cases (current filters)`}>
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={<>Repeats per case <span className="font-mono text-ink tnum">{repeats}</span></>} hint="Above 1 also measures consistency">
                <input type="range" className="range" min={1} max={5} value={repeats} onChange={(e) => setRepeats(Number(e.target.value))} />
              </Field>
              <Field label={<>Concurrency <span className="font-mono text-ink tnum">{concurrency}</span></>} hint="Rate limit is 80 requests/s">
                <input type="range" className="range" min={1} max={12} value={concurrency} onChange={(e) => setConcurrency(Number(e.target.value))} />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3 rounded-xl border border-line bg-surface-2/60 p-3 text-[13px]">
              <div>
                <div className="text-xs text-ink-3">Requests</div>
                <div className="font-semibold tnum">{num(filtered.length * repeats)}</div>
              </div>
              <div>
                <div className="text-xs text-ink-3">Est. input tokens</div>
                <div className="font-semibold tnum">~{num(estTokens)}</div>
              </div>
              <div>
                <Tooltip content="Rough estimate from text length; real usage is reported per request">
                  <div className="text-xs text-ink-3">Est. cost</div>
                </Tooltip>
                <div className="font-semibold tnum">~{usd(estCost)}</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="accent" size="lg" icon={<Play className="size-4" />} loading={batch.running} disabled={!filtered.length} onClick={run}>
                Run {filtered.length * repeats} request{filtered.length * repeats === 1 ? '' : 's'}
              </Button>
              {batch.running && (
                <Button variant="danger" icon={<Square className="size-3.5" />} onClick={batch.cancel}>
                  Stop
                </Button>
              )}
              {runs.length > 0 && (
                <select className="field h-9.5 w-auto min-w-[200px] py-1 text-[13px]" value={batch.batchId ?? ''} onChange={(e) => batch.setBatchId(e.target.value || null)} aria-label="Benchmark run">
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {(batch.pastBatches.find((b) => b.id === r.id)?.name ?? 'Benchmark run').slice(0, 40)} · {clockTime(r.startedAt)} · {r.count}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <RunProgress batch={batch.batch} records={results} running={batch.running} />
          </div>
        </Card>
      </div>

      {results.length > 0 && ds && <BenchmarkResults results={results} ds={ds} />}

      <Card
        className="mt-6"
        title="Test cases"
        subtitle={`${filtered.length} shown · click a row for the expected vs actual breakdown`}
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
            <input className="field h-9 w-56 pl-9 text-[13px]" placeholder="Search id, title or text" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap gap-2">
          <FilterSelect label="Focus" value={focus} onChange={setFocus} options={focuses} />
          <FilterSelect label="Input type" value={inputType} onChange={setInputType} options={inputTypes} />
          <FilterSelect label="Result" value={outcome} onChange={(v) => setOutcome(v as Outcome)} options={['pass', 'fail', 'error', 'not_run']} />
          {(focus !== 'all' || inputType !== 'all' || outcome !== 'all' || q) && (
            <Button size="sm" variant="ghost" onClick={() => (setFocus('all'), setInputType('all'), setOutcome('all'), setQ(''))}>
              Reset filters
            </Button>
          )}
        </div>
        {!ds ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Search className="size-5" />} title="No cases match">
            Change the filters or search.
          </EmptyState>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-xs text-ink-3">
                  <th className="w-8" />
                  <th className="py-2 text-left font-medium">Case</th>
                  <th className="py-2 text-left font-medium">Input type</th>
                  <th className="py-2 text-left font-medium">Expected</th>
                  <th className="py-2 text-left font-medium">Actual</th>
                  <th className="py-2 text-right font-medium">Time</th>
                  <th className="py-2 pr-5 text-right font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 200).map((c) => (
                  <CaseRow key={c.id} c={c} r={latestByCase.get(c.id)} open={expanded === c.id} onToggle={() => setExpanded(expanded === c.id ? null : c.id)} ds={ds} running={batch.running} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <label className="inline-flex items-center gap-2 text-xs text-ink-3">
      {label}
      <select className="field h-8 w-auto py-0 text-[13px]" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="all">All</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {humanize(o)}
          </option>
        ))}
      </select>
    </label>
  );
}

function RunProgress({ batch, records, running }: { batch: ReturnType<typeof useBatch>['batch']; records: TestRecord[]; running: boolean }) {
  if (!batch) return null;
  const ok = records.filter((r) => r.status === 'success');
  const avg = ok.length ? ok.reduce((s, r) => s + r.latencyMs, 0) / ok.length : 0;
  const remaining = batch.total - batch.done;
  const eta = (remaining * avg) / Math.max(1, batch.concurrency);
  return (
    <div className="flex flex-col gap-2">
      <Progress value={batch.done / Math.max(1, batch.total)} running={running} />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2 tnum">
        <span>
          {batch.done}/{batch.total}
        </span>
        <span className="text-good-ink">✓ {batch.passed} passed</span>
        <span className="text-bad-ink">✗ {batch.failed} failed</span>
        <span>{batch.errors} errors</span>
        {running && avg > 0 && <span className="text-ink-3">~{Math.ceil(eta / 1000)} s left</span>}
        {!running && <span className="text-ink-3">{humanize(batch.status)}</span>}
      </div>
    </div>
  );
}

function CaseRow({ c, r, open, onToggle, ds, running }: { c: DatasetCase; r?: TestRecord; open: boolean; onToggle: () => void; ds: Dataset; running: boolean }) {
  return (
    <>
      <tr onClick={onToggle} className={clsx('cursor-pointer border-b border-line transition-colors hover:bg-surface-2/60', open && 'bg-surface-2/60')}>
        <td className="pl-5">
          <ChevronRight className={clsx('size-4 text-ink-3 transition-transform', open && 'rotate-90')} />
        </td>
        <td className="max-w-[300px] py-2 pr-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-ink-3">{c.id}</span>
            <span className="truncate font-medium">{c.title}</span>
          </div>
          <div className="truncate text-xs text-ink-3">{stateText(c.state)}</div>
        </td>
        <td className="py-2 pr-3">
          <Badge>{humanize(c.inputType)}</Badge>
        </td>
        <td className="py-2 pr-3 text-xs">
          {Object.entries(c.expected).map(([k, e]) => (
            <div key={k} className="truncate">
              <span className="font-mono text-ink-3">{k}</span> {describeExpected(e)}
            </div>
          ))}
        </td>
        <td className="py-2 pr-3 text-xs">
          {r?.status === 'success' ? (
            Object.entries(r.evaluation ?? {}).map(([k, e]) => (
              <div key={k} className={clsx('truncate', e.pass ? 'text-ink-2' : 'font-medium text-bad-ink')}>
                <span className="font-mono text-ink-3">{k}</span> {e.actual}
              </div>
            ))
          ) : r ? (
            <span className="text-bad-ink">{r.error?.type}</span>
          ) : running ? (
            <Skeleton className="h-4 w-24" />
          ) : (
            <span className="text-ink-3">—</span>
          )}
        </td>
        <td className="py-2 pr-3 text-right text-xs text-ink-3 tnum">{r ? ms(r.latencyMs) : ''}</td>
        <td className="py-2 pr-5 text-right">{r ? <StatusPill record={r} /> : <Badge>Not run</Badge>}</td>
      </tr>
      <AnimatePresence initial={false}>
        {open && (
          <tr>
            <td colSpan={7} className="border-b border-line bg-surface-2/40 p-0">
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="grid gap-4 p-5 lg:grid-cols-[1fr_1.2fr]">
                  <div className="flex flex-col gap-3">
                    <div>
                      <div className="eyebrow mb-1">Input</div>
                      <p className="rounded-lg border border-line bg-surface p-3 text-[13px] whitespace-pre-wrap">{stateText(c.state)}</p>
                    </div>
                    {c.notes && <p className="text-xs text-ink-3">Note: {c.notes}</p>}
                    <div className="flex flex-wrap gap-1.5">
                      {Object.keys(c.expected).map((k) => (
                        <span key={k} className="inline-flex items-center gap-1.5 text-xs">
                          <TypeTag type={ds.questionSets[k].type} /> <span className="font-mono">{k}</span>
                        </span>
                      ))}
                      {c.paraphraseGroup && <Badge tone="accent">Paraphrase group {c.paraphraseGroup}</Badge>}
                    </div>
                  </div>
                  <div className="flex flex-col gap-3">
                    {r?.evaluation && (
                      <table className="w-full text-[13px]">
                        <thead>
                          <tr className="text-xs text-ink-3">
                            <th className="py-1 text-left font-medium">Question</th>
                            <th className="py-1 text-left font-medium">Expected</th>
                            <th className="py-1 text-left font-medium">Actual</th>
                            <th className="py-1 text-right font-medium" />
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(r.evaluation).map(([k, e]) => (
                            <tr key={k} className="border-t border-line">
                              <td className="py-1.5 font-mono text-xs">{k}</td>
                              <td className="py-1.5">{e.expected}</td>
                              <td className="py-1.5">{e.actual}</td>
                              <td className="py-1.5 text-right">
                                <Badge tone={e.pass ? 'good' : 'bad'}>{e.pass ? 'Pass' : 'Fail'}</Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {r ? <Inspector record={r} /> : <p className="text-[13px] text-ink-3">Not run in the selected benchmark run.</p>}
                  </div>
                </div>
              </motion.div>
            </td>
          </tr>
        )}
      </AnimatePresence>
    </>
  );
}

function BenchmarkResults({ results, ds }: { results: TestRecord[]; ds: Dataset }) {
  const s = summarize(results);
  const byFocus = accuracyBy(results, (r) => r.meta?.focus);
  const byType = accuracyBy(results, (r) => r.category);
  const byQuestion = accuracyByQuestion(results);
  const groups = paraphraseAgreement(results);

  // Consistency across repeats: share of cases whose answers were identical every time.
  const byCase = new Map<string, TestRecord[]>();
  for (const r of results) if (r.caseId && r.status === 'success') byCase.set(r.caseId, [...(byCase.get(r.caseId) ?? []), r]);
  const repeated = [...byCase.values()].filter((rs) => rs.length > 1);
  const identical = repeated.filter((rs) => rs.every((r) => JSON.stringify(r.response?.answers) === JSON.stringify(rs[0].response?.answers))).length;
  const sameDecision = repeated.filter((rs) => rs.every((r) => r.pass === rs[0].pass)).length;

  // Intent confusion matrix.
  const intentOpts = ds.questionSets.intent?.type === 'choice' ? Object.keys(ds.questionSets.intent.criteria) : [];
  const matrix = intentOpts.map(() => intentOpts.map(() => 0));
  for (const r of results) {
    const exp = r.expected?.intent;
    const a = r.response?.answers.intent as ChoiceAnswer | undefined;
    if (!exp || !('oneOf' in exp) || exp.oneOf.length !== 1 || !a) continue;
    const i = intentOpts.indexOf(exp.oneOf[0]);
    const j = intentOpts.indexOf(a.choice);
    if (i >= 0 && j >= 0) matrix[i][j]++;
  }
  const lat = results.filter((r) => r.status === 'success').map((r) => r.latencyMs);
  const latMax = Math.max(100, ...lat);

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-6 flex flex-col gap-6">
      <div className="card grid grid-cols-2 gap-5 p-5 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Case accuracy" value={s.accuracy === null ? '—' : <CountUp value={s.accuracy * 100} format={(v) => `${v.toFixed(1)}%`} />} sub={`${s.passed}/${s.evaluated} cases`} tip="A case passes when every question in it matches its expectation" />
        <Stat label="Question accuracy" value={pct(s.questionAccuracy, 1)} sub={`${s.questionsPassed}/${s.questionsEvaluated} questions`} />
        <Stat
          label="Consistency"
          value={repeated.length ? pct(identical / repeated.length) : '—'}
          sub={repeated.length ? `${pct(sameDecision / repeated.length)} same pass/fail` : 'run with repeats > 1'}
          tip="Cases whose answers were byte-identical on every repeat"
        />
        <Stat label="Latency p50 / p95" value={`${ms(s.latency.p50)}`} sub={`p95 ${ms(s.latency.p95)} · avg ${ms(s.latency.avg)}`} />
        <Stat label="Cost" value={usd(s.costUsd)} sub={`${num(s.inputTokens)} input tokens`} />
        <Stat label="Error rate" value={pct(s.errorRate, 1)} tone={s.errors ? 'bad' : undefined} sub={`${s.errors} errors · ${pct(s.formatValidRate)} valid format`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Accuracy by focus" subtitle="Case-level pass rate">
          <HBarList rows={byFocus.map((g) => ({ key: g.key, value: g.accuracy, sub: `${g.passed}/${g.total}` }))} format={(v) => pct(v)} max={1} sub={(r) => r.sub} />
        </Card>
        <Card title="Accuracy by question" subtitle="Question-level pass rate">
          <HBarList rows={byQuestion.map((g) => ({ key: g.key, label: g.key, value: g.accuracy, sub: `${g.passed}/${g.total}` }))} format={(v) => pct(v)} max={1} sub={(r) => r.sub} />
        </Card>
        <Card title="Accuracy by input type" subtitle="Where Jev is strong and where it struggles">
          <HBarList rows={byType.map((g) => ({ key: g.key, value: g.accuracy, sub: `${g.passed}/${g.total}` }))} format={(v) => pct(v)} max={1} sub={(r) => r.sub} />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <Card title="Intent confusion matrix" subtitle="Cases with a single expected intent. Diagonal = correct.">
          <ConfusionMatrix labels={intentOpts} matrix={matrix} />
        </Card>
        <div className="flex flex-col gap-6">
          <ChartCard
            title="Response time distribution"
            subtitle={`${lat.length} successful requests`}
            height={180}
            table={{ columns: ['Statistic', 'ms'], rows: [['p50', Math.round(s.latency.p50 ?? 0)], ['p95', Math.round(s.latency.p95 ?? 0)], ['min', s.latency.min ?? 0], ['max', s.latency.max ?? 0]] }}
          >
            <HistogramChart values={lat} color="var(--accent)" max={latMax} bins={12} height={180} xLabel={(n) => `${Math.round(n)}`} unit="requests" />
          </ChartCard>
          <Card title="Paraphrase consistency" subtitle="Same meaning, different wording">
            {groups.length === 0 ? (
              <p className="text-[13px] text-ink-3">No paraphrase groups in this run.</p>
            ) : (
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-xs text-ink-3">
                    <th className="py-1 text-left font-medium">Group</th>
                    <th className="py-1 text-right font-medium">Cases</th>
                    <th className="py-1 text-right font-medium">Pass rate</th>
                    <th className="py-1 text-right font-medium">Agreement / spread</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.group} className="border-t border-line">
                      <td className="py-1.5 font-mono text-xs">{g.group}</td>
                      <td className="py-1.5 text-right tnum">{g.cases}</td>
                      <td className="py-1.5 text-right tnum">{pct(g.passRate)}</td>
                      <td className="py-1.5 text-right text-xs tnum">
                        {Object.entries(g.perQuestion)
                          .map(([k, v]) => (v.agreement !== undefined ? `${k} ${pct(v.agreement)}` : `${k} ±${v.spread?.toFixed(2)}`))
                          .join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>
    </motion.div>
  );
}
