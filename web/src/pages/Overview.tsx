import clsx from 'clsx';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  CircleX,
  Clock,
  Database,
  FileCheck2,
  FlaskConical,
  Gauge,
  ListChecks,
  SlidersHorizontal,
  Target,
  ToggleRight,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useMemo, useState } from 'react';
import type { ChoiceAnswer, NoulAnswer, ScoreAnswer, TestRecord } from '../../../shared/types.ts';
import { answerSamples, summarize } from '../../../shared/metrics.ts';
import { ChartCard, ChartEmpty, ChoiceDistributionChart, HBarList, HistogramChart, LatencyChart, OutcomeMeter } from '../components/charts/charts.tsx';
import { StatusPill } from '../components/results/shared.tsx';
import { Badge, Button, Card, CountUp, EmptyState, InfoTip, Segmented, Skeleton, TypeTag } from '../components/ui.tsx';
import { compact, humanize, ms, pct, relTime, stateText, truncate, usd } from '../lib/format.ts';
import { PRIMITIVES } from '../lib/presets.ts';
import { navigate } from '../lib/router.ts';
import { useJev } from '../lib/store.ts';
import { answerText } from './History.tsx';

export function Overview() {
  const records = useJev((s) => s.records);
  const loaded = useJev((s) => s.loaded);
  const status = useJev((s) => s.status);
  const [source, setSource] = useState<'all' | 'live' | 'simulated'>('all');
  const [suite, setSuite] = useState('all');

  const filtered = useMemo(
    () => records.filter((r) => (source === 'all' || r.source === source) && (suite === 'all' || r.suite === suite)),
    [records, source, suite],
  );
  const s = useMemo(() => summarize(filtered), [filtered]);
  const samples = useMemo(() => answerSamples(filtered), [filtered]);
  const suites = [...new Set(records.map((r) => r.suite))];
  const hasSim = records.some((r) => r.source === 'simulated');
  const hasLive = records.some((r) => r.source === 'live');

  return (
    <>
      <Hero hasData={records.length > 0} live={status?.mode === 'live'} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-lg font-semibold tracking-[-0.01em]">Results</h2>
          <Badge tone="good" icon={<Activity className="size-3.5" />}>
            Updates live
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasSim && hasLive && (
            <Segmented
              size="sm"
              value={source}
              onChange={setSource}
              options={[
                { value: 'all', label: 'All' },
                { value: 'live', label: 'Live' },
                { value: 'simulated', label: 'Simulated' },
              ]}
            />
          )}
          <select className="field h-8 w-auto py-0 text-[13px]" value={suite} onChange={(e) => setSuite(e.target.value)} aria-label="Filter by suite">
            <option value="all">All suites</option>
            {suites.map((x) => (
              <option key={x} value={x}>
                {humanize(x)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {source !== 'live' && hasSim && (
        <p className="-mt-2 mb-4 text-xs text-warn-ink">Includes simulated results. Switch the filter to “Live” for numbers that come from Jev only.</p>
      )}

      {!loaded ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Kpi i={0} icon={<Gauge className="size-4" />} label="Total tests" value={s.total} sub={`${s.inputTokens.toLocaleString()} input tokens`} />
            <Kpi i={1} icon={<CheckCircle2 className="size-4" />} label="Successful" value={s.success} sub={s.total ? `${pct(s.success / s.total)} returned 200` : 'no requests yet'} tone="good" />
            <Kpi i={2} icon={<XCircle className="size-4" />} label="Failed" value={s.failed} sub={`of ${s.evaluated} with an expectation`} tone={s.failed ? 'bad' : undefined} tip="Answered, but did not match the expected result" />
            <Kpi i={3} icon={<AlertTriangle className="size-4" />} label="Errors" value={s.errors} sub={s.errorRate !== null ? `${pct(s.errorRate, 1)} error rate` : '—'} tone={s.errors ? 'bad' : undefined} tip="HTTP or network failures" />
            <Kpi
              i={4}
              icon={<Target className="size-4" />}
              label="Accuracy"
              value={s.accuracy === null ? null : s.accuracy * 100}
              format={(v) => `${v.toFixed(1)}%`}
              sub={s.questionAccuracy !== null ? `${pct(s.questionAccuracy, 1)} per question` : 'needs tests with expectations'}
              tip="Passed ÷ tests with an expected result"
            />
            <Kpi i={5} icon={<Clock className="size-4" />} label="Avg response time" value={s.latency.avg} format={(v) => `${Math.round(v)} ms`} sub={s.latency.p95 ? `p95 ${ms(s.latency.p95)}` : '—'} />
            <Kpi i={6} icon={<CircleDollarSign className="size-4" />} label="Total cost" value={s.costUsd} format={(v) => usd(v)} sub={s.avgCostUsd ? `${usd(s.avgCostUsd)} per request` : 'input tokens × $0.042/M'} />
            <Kpi i={7} icon={<FileCheck2 className="size-4" />} label="Valid format" value={s.formatValidRate === null ? null : s.formatValidRate * 100} format={(v) => `${v.toFixed(0)}%`} sub="answers match the schema" />
          </div>

          {s.total === 0 ? (
            <Card className="mt-6">
              <EmptyState
                icon={<FlaskConical className="size-5" />}
                title="No tests yet"
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="accent" onClick={() => navigate('dataset')} icon={<Database className="size-4" />}>
                      Run the 100-case benchmark
                    </Button>
                    <Button onClick={() => navigate('choice')}>Open the Choice lab</Button>
                  </div>
                }
              >
                Run anything in the labs or the benchmark. Every result streams into this dashboard as it completes.
              </EmptyState>
            </Card>
          ) : (
            <>
              <div className="mt-6 grid gap-6 lg:grid-cols-3">
                <ChoiceDistCard samples={samples} />
                <NoulDistCard samples={samples} />
                <ScoreDistCard samples={samples} />
              </div>
              <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
                <LatencyCard records={filtered} p95={s.latency.p95} />
                <Card title="Outcomes" subtitle="Every test, by result">
                  <OutcomeMeter passed={s.passed} failed={s.failed} errors={s.errors} unscored={s.success - s.evaluated} />
                  <div className="mt-6">
                    <div className="eyebrow mb-3">Tests by suite</div>
                    <HBarList rows={Object.entries(s.bySuite).map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value)} format={(v) => compact(v)} />
                  </div>
                </Card>
              </div>
              <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <ErrorMonitor records={filtered} byType={s.errorsByType} />
                <ActivityFeed records={filtered} />
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

function Hero({ hasData, live }: { hasData: boolean; live: boolean }) {
  const cards = [
    { type: 'choice' as const, icon: ListChecks, route: 'choice' as const, demo: <DemoChoice /> },
    { type: 'noul' as const, icon: ToggleRight, route: 'noul' as const, demo: <DemoNoul /> },
    { type: 'score' as const, icon: SlidersHorizontal, route: 'score' as const, demo: <DemoScore /> },
  ];
  return (
    <section className="relative mb-10">
      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:items-end">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <div className="mb-3 flex items-center gap-2">
            <Badge tone="accent">TypeSafe AI · Jev 1.13</Badge>
            <Badge tone={live ? 'good' : 'warn'}>{live ? 'Live API' : 'Simulator'}</Badge>
          </div>
          <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.035em] sm:text-[44px]">
            Jev makes the decision.
            <br />
            <span className="bg-[linear-gradient(90deg,var(--accent-2),var(--choice))] bg-clip-text text-transparent">Your code acts on it.</span>
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-ink-2">
            Jev is a “System One” model: instead of writing text, it answers typed questions about an input with calibrated probabilities. It is built for
            classification, routing and screening, where the answer is a decision, not a paragraph. This POC tests what it gets right, how consistent it is, how fast it
            responds and what it costs.
          </p>
          {!hasData && (
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="accent" size="lg" onClick={() => navigate('playground')} icon={<ArrowRight className="size-4" />}>
                Send a first request
              </Button>
              <Button size="lg" onClick={() => navigate('dataset')}>
                Run the benchmark
              </Button>
            </div>
          )}
        </motion.div>
        <div className="rounded-2xl border border-line bg-surface/70 p-4 text-[13px] text-ink-2 shadow-soft backdrop-blur">
          <div className="eyebrow mb-2">How a request works</div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="rounded-md bg-surface-2 px-2 py-1">state</span>
            <span className="text-ink-3">+</span>
            <span className="rounded-md bg-surface-2 px-2 py-1">named questions</span>
            <ArrowRight className="size-3.5 text-ink-3" />
            <span className="rounded-md bg-accent-soft px-2 py-1 font-semibold text-accent-ink">Jev</span>
            <ArrowRight className="size-3.5 text-ink-3" />
            <span className="rounded-md bg-surface-2 px-2 py-1">typed answers + probabilities</span>
          </div>
          <p className="mt-3">
            One call can carry many questions of all three types. They are answered in parallel against the same input. Billing counts input tokens only, at $0.042 per million.
          </p>
        </div>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {cards.map((c, i) => {
          const p = PRIMITIVES[c.type];
          const Icon = c.icon;
          return (
            <motion.button
              key={c.type}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 + i * 0.07 }}
              whileHover={{ y: -3 }}
              onClick={() => navigate(c.route)}
              className="card group relative flex flex-col gap-4 overflow-hidden p-5 text-left transition-shadow hover:shadow-card"
            >
              <div className={clsx('pointer-events-none absolute -top-16 -right-16 size-44 rounded-full opacity-70 blur-2xl', `bg-${c.type}-soft`)} />
              <div className="relative flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className={clsx('flex size-8 items-center justify-center rounded-lg', `bg-${c.type}-soft`)}>
                    <Icon className={clsx('size-4', `text-${c.type}`)} />
                  </span>
                  <span className="text-[16px] font-semibold">{p.name}</span>
                </span>
                <ArrowRight className="size-4 text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
              </div>
              <p className="relative text-[13.5px] font-medium text-ink">{p.tagline}</p>
              <div className="relative rounded-xl border border-line bg-surface-2/70 p-3">{c.demo}</div>
              <p className="relative text-xs text-ink-3">e.g. {p.example}</p>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}

function DemoChoice() {
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      {[
        ['Refund', 0.86],
        ['Order status', 0.09],
        ['Other', 0.05],
      ].map(([l, v], i) => (
        <div key={l as string} className="grid grid-cols-[84px_1fr_32px] items-center gap-2">
          <span className={i === 0 ? 'font-semibold text-ink' : 'text-ink-3'}>{l}</span>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
            <motion.div className={clsx('h-full rounded-full', i === 0 ? 'bg-choice' : 'bg-ink-3/40')} initial={{ width: 0 }} animate={{ width: `${(v as number) * 100}%` }} transition={{ delay: 0.4 + i * 0.1, duration: 0.8 }} />
          </div>
          <span className="text-right text-ink-3 tnum">{Math.round((v as number) * 100)}%</span>
        </div>
      ))}
    </div>
  );
}

function DemoNoul() {
  return (
    <div className="text-xs">
      <div className="mb-1.5 flex justify-between">
        <span className="text-ink-3">Wants a human?</span>
        <span className="font-semibold text-ink tnum">91% · YES</span>
      </div>
      <div className="relative h-2 rounded-full bg-surface-3">
        <motion.div className="h-full rounded-full bg-noul" initial={{ width: 0 }} animate={{ width: '91%' }} transition={{ delay: 0.5, duration: 0.9 }} />
        <span className="absolute -top-1 -bottom-1 left-1/2 w-0.5 rounded bg-ink" />
      </div>
      <div className="mt-1 text-[10px] text-ink-3">threshold 0.50</div>
    </div>
  );
}

function DemoScore() {
  return (
    <div className="text-xs">
      <div className="mb-1.5 flex justify-between">
        <span className="text-ink-3">Frustration</span>
        <span className="font-semibold text-ink tnum">4.1 / 5</span>
      </div>
      <div className="relative h-2 rounded-full bg-[linear-gradient(90deg,var(--surface-3),var(--score-soft)_40%,var(--score))]">
        <motion.span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-score" initial={{ left: '0%' }} animate={{ left: '82%' }} transition={{ delay: 0.6, type: 'spring', stiffness: 60, damping: 14 }} />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-ink-3">
        <span>0 calm</span>
        <span>5 furious</span>
      </div>
    </div>
  );
}

function Kpi({
  i,
  icon,
  label,
  value,
  format,
  sub,
  tone,
  tip,
}: {
  i: number;
  icon: ReactNode;
  label: string;
  value: number | null;
  format?: (v: number) => string;
  sub?: ReactNode;
  tone?: 'good' | 'bad';
  tip?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.04, type: 'spring', stiffness: 260, damping: 26 }}
      whileHover={{ y: -2 }}
      className="card p-4 transition-shadow hover:shadow-card"
    >
      <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink-3">
        <span className={clsx('flex size-6 items-center justify-center rounded-md', tone === 'good' ? 'bg-good-soft text-good-ink' : tone === 'bad' ? 'bg-bad-soft text-bad-ink' : 'bg-surface-2 text-ink-2')}>{icon}</span>
        {label}
        {tip && <InfoTip>{tip}</InfoTip>}
      </div>
      <div className="mt-2.5 text-[28px] leading-none font-semibold tracking-[-0.03em]">{value === null ? '—' : <CountUp value={value} format={format} />}</div>
      {sub && <div className="mt-1.5 truncate text-xs text-ink-3">{sub}</div>}
    </motion.div>
  );
}

type Samples = ReturnType<typeof answerSamples>;

function useQuestionPicker(samples: Samples, type: 'choice' | 'noul' | 'score') {
  const qids = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of samples) if (s.answer.type === type) counts.set(s.qid, (counts.get(s.qid) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [samples, type]);
  const [picked, setPicked] = useState<string>('');
  const qid = qids.includes(picked) ? picked : type === 'choice' ? (qids[0] ?? '') : 'all';
  const control =
    qids.length > 0 ? (
      <select className="field h-8 w-auto max-w-[150px] py-0 text-xs" value={qid} onChange={(e) => setPicked(e.target.value)} aria-label="Question">
        {type !== 'choice' && <option value="all">All questions</option>}
        {qids.map((q) => (
          <option key={q} value={q}>
            {q}
          </option>
        ))}
      </select>
    ) : null;
  return { qid, control, qids };
}

function ChoiceDistCard({ samples }: { samples: Samples }) {
  const { qid, control } = useQuestionPicker(samples, 'choice');
  const counts: Record<string, number> = {};
  for (const s of samples) if (s.answer.type === 'choice' && s.qid === qid) counts[(s.answer as ChoiceAnswer).choice] = (counts[(s.answer as ChoiceAnswer).choice] ?? 0) + 1;
  const n = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <ChartCard
      title={
        <span className="flex items-center gap-2">
          <TypeTag type="choice" /> Choice distribution
        </span>
      }
      subtitle={n ? `${n} answers for ${qid}` : 'Which option Jev picked'}
      controls={control}
      table={{ columns: ['Option', 'Answers'], rows: Object.entries(counts).map(([k, v]) => [humanize(k), v]) }}
      empty={n === 0 && <ChartEmpty>Run a Choice question.</ChartEmpty>}
    >
      <ChoiceDistributionChart counts={counts} />
    </ChartCard>
  );
}

function NoulDistCard({ samples }: { samples: Samples }) {
  const { qid, control } = useQuestionPicker(samples, 'noul');
  const values = samples.filter((s) => s.answer.type === 'noul' && (qid === 'all' || s.qid === qid)).map((s) => (s.answer as NoulAnswer).noul);
  const uncertain = values.filter((v) => v > 0.35 && v < 0.65).length;
  return (
    <ChartCard
      title={
        <span className="flex items-center gap-2">
          <TypeTag type="noul" /> Noul probability
        </span>
      }
      subtitle={values.length ? `${values.length} answers · ${uncertain} uncertain (0.35–0.65)` : 'How sure Jev is that the answer is yes'}
      controls={control}
      table={{ columns: ['Bin', 'Answers'], rows: Array.from({ length: 10 }, (_, i) => [`${(i / 10).toFixed(1)}–${((i + 1) / 10).toFixed(1)}`, values.filter((v) => Math.min(9, Math.floor(v * 10)) === i).length]) }}
      empty={values.length === 0 && <ChartEmpty>Run a Noul question.</ChartEmpty>}
    >
      <HistogramChart values={values} color="var(--noul)" threshold={0.5} unit="answers" />
    </ChartCard>
  );
}

function ScoreDistCard({ samples }: { samples: Samples }) {
  const { qid, control } = useQuestionPicker(samples, 'score');
  const rows = samples
    .filter((s) => s.answer.type === 'score' && (qid === 'all' || s.qid === qid))
    .map((s) => {
      const a = s.answer as ScoreAnswer;
      const max = Object.keys(a.legend).length - 1;
      return { pos: max ? a.score / max : 0, a, max };
    });
  const scales = [...new Set(rows.map((r) => r.max))];
  const single = scales.length === 1 ? scales[0] : null;
  return (
    <ChartCard
      title={
        <span className="flex items-center gap-2">
          <TypeTag type="score" /> Score distribution
        </span>
      }
      subtitle={rows.length ? (single !== null ? `${rows.length} answers on a 0–${single} scale` : `${rows.length} answers, normalised to 0–1 across scales`) : 'Where inputs land on the scale'}
      controls={control}
      table={{ columns: ['Score', 'Scale max'], rows: rows.slice(-50).map((r) => [r.a.score.toFixed(2), r.max]) }}
      empty={rows.length === 0 && <ChartEmpty>Run a Score question.</ChartEmpty>}
    >
      {single !== null ? (
        <HistogramChart values={rows.map((r) => r.a.score)} color="var(--score)" max={single} bins={Math.min(12, single * 2)} xLabel={(n) => n.toFixed(1)} unit="answers" />
      ) : (
        <HistogramChart values={rows.map((r) => r.pos)} color="var(--score)" xLabel={(n) => `${Math.round(n * 100)}%`} unit="answers" />
      )}
    </ChartCard>
  );
}

function LatencyCard({ records, p95 }: { records: TestRecord[]; p95: number | null }) {
  const points = records
    .filter((r) => r.status === 'success')
    .slice(-200)
    .map((r, i) => ({ i: i + 1, latency: r.latencyMs, label: truncate(r.label ?? r.suite, 40) }));
  return (
    <ChartCard
      title="Response time"
      subtitle={`Last ${points.length} successful requests, in order`}
      table={{ columns: ['#', 'Test', 'ms'], rows: points.slice(-60).map((p) => [p.i, p.label, p.latency]) }}
      empty={points.length < 2 && <ChartEmpty>Needs at least two successful requests.</ChartEmpty>}
      height={260}
    >
      <LatencyChart points={points} p95={p95} height={260} />
    </ChartCard>
  );
}

function ErrorMonitor({ records, byType }: { records: TestRecord[]; byType: Record<string, number> }) {
  const errors = records.filter((r) => r.status === 'error').slice(-5).reverse();
  return (
    <Card title="Error monitor" subtitle={errors.length ? `${Object.values(byType).reduce((a, b) => a + b, 0)} errors by type` : 'No errors recorded'} icon={<AlertTriangle className="size-4" />}>
      {errors.length === 0 ? (
        <EmptyState icon={<CheckCircle2 className="size-5" />} title="All clear" className="py-6">
          No failed requests in the current filter.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          <HBarList rows={Object.entries(byType).map(([key, value]) => ({ key, label: key, value }))} color="var(--serious)" />
          <ul className="flex flex-col gap-2">
            {errors.map((r) => (
              <li key={r.id} className="flex items-start gap-2 rounded-lg border border-line bg-surface-2/50 p-2.5 text-xs">
                <CircleX className="mt-0.5 size-3.5 shrink-0 text-bad-ink" />
                <div className="min-w-0">
                  <div className="font-medium text-ink">
                    {r.error?.type} {r.httpStatus ? `· HTTP ${r.httpStatus}` : ''} <span className="font-normal text-ink-3">· {relTime(r.createdAt)}</span>
                  </div>
                  <div className="truncate text-ink-3">{r.error?.message}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function ActivityFeed({ records }: { records: TestRecord[] }) {
  const recent = records.slice(-8).reverse();
  return (
    <Card
      title="Live activity"
      subtitle="Newest first"
      icon={<Activity className="size-4" />}
      actions={
        <Button size="sm" variant="ghost" onClick={() => navigate('history')}>
          All history <ArrowRight className="size-3.5" />
        </Button>
      }
    >
      <ul className="-mx-2 flex flex-col">
        <AnimatePresence initial={false}>
          {recent.map((r) => {
            const answers = Object.entries(r.response?.answers ?? {});
            return (
              <motion.li
                key={r.id}
                layout
                initial={{ opacity: 0, y: -10, backgroundColor: 'var(--accent-soft)' }}
                animate={{ opacity: 1, y: 0, backgroundColor: 'rgba(0,0,0,0)' }}
                transition={{ duration: 0.5 }}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg px-2 py-2"
              >
                <StatusPill record={r} />
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium">
                    {r.label ?? humanize(r.suite)}
                    {r.source === 'simulated' && <span className="ml-1.5 text-[11px] font-normal text-warn-ink">sim</span>}
                  </div>
                  <div className="truncate text-xs text-ink-3">
                    {r.status === 'error' ? r.error?.message : answers.map(([k, a]) => `${k}: ${answerText(a)}`).join(' · ') || truncate(stateText(r.request.state), 60)}
                  </div>
                </div>
                <div className="text-right text-xs text-ink-3 tnum">
                  <div>{ms(r.latencyMs)}</div>
                  <div>{relTime(r.createdAt)}</div>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </Card>
  );
}
