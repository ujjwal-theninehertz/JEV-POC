import { Play, Repeat, Square } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { consistencyOf, type QuestionConsistency } from '../../../shared/metrics.ts';
import { ChartCard, LatencyChart, StripPlot } from '../components/charts/charts.tsx';
import { StateEditor } from '../components/editors/editors.tsx';
import { PageHeader } from '../components/Shell.tsx';
import { Badge, Button, Card, CountUp, EmptyState, Field, Progress, Segmented, Stat, Tooltip, TypeTag } from '../components/ui.tsx';
import { useBatch } from '../hooks.ts';
import { clockTime, humanize, ms, pct } from '../lib/format.ts';
import { MULTI_PRESETS } from '../lib/presets.ts';
import { parseMaybeJson } from '../lib/questions.ts';

export function ConsistencyLab() {
  const [presetId, setPresetId] = useState('triage');
  const preset = MULTI_PRESETS.find((p) => p.id === presetId)!;
  const [state, setState] = useState(preset.state);
  const [repeats, setRepeats] = useState(10);
  const [concurrency, setConcurrency] = useState(4);
  const batch = useBatch('consistency');

  const run = () =>
    state.trim() &&
    batch.start({
      suite: 'consistency',
      name: `${preset.name} × ${repeats}`,
      repeats,
      concurrency,
      items: [{ label: `${preset.name} · consistency`, category: presetId, state: parseMaybeJson(state), questions: preset.questions }],
    });

  const report = useMemo(() => consistencyOf(batch.batchRecords), [batch.batchRecords]);
  const latencyPoints = batch.batchRecords
    .filter((r) => r.status === 'success')
    .map((r, i) => ({ i: i + 1, latency: r.latencyMs, label: `Run ${(r.repeatIndex ?? i) + 1}` }));

  return (
    <>
      <PageHeader
        eyebrow="Evaluation · Repeatability"
        title="Consistency"
        description="Send the exact same request many times. A dependable decision model should pick the same option, return near-identical probabilities and scores, and keep the same response format every time."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Card title="Configure the run" subtitle="One request, repeated">
          <div className="flex flex-col gap-4">
            <Field label="Question set">
              <Segmented
                value={presetId}
                onChange={(id) => {
                  setPresetId(id);
                  setState(MULTI_PRESETS.find((p) => p.id === id)!.state);
                }}
                options={MULTI_PRESETS.map((p) => ({ value: p.id, label: p.name, hint: p.hint }))}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              {Object.entries(preset.questions).map(([k, q]) => (
                <span key={k} className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-2/60 px-2 py-1">
                  <TypeTag type={q.type} />
                  <span className="font-mono text-xs">{k}</span>
                </span>
              ))}
            </div>
            <StateEditor value={state} onChange={setState} onSubmit={run} rows={4} error={state.trim() ? null : 'Enter an input.'} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={<>Repetitions <span className="font-mono text-ink tnum">{repeats}</span></>} hint="3–30 identical requests">
                <input type="range" className="range" min={3} max={30} value={repeats} onChange={(e) => setRepeats(Number(e.target.value))} />
              </Field>
              <Field label={<>Concurrency <span className="font-mono text-ink tnum">{concurrency}</span></>} hint="Parallel requests in flight">
                <input type="range" className="range" min={1} max={8} value={concurrency} onChange={(e) => setConcurrency(Number(e.target.value))} />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="accent" size="lg" icon={<Play className="size-4" />} loading={batch.running} onClick={run} disabled={!state.trim()}>
                Run {repeats}×
              </Button>
              {batch.running && (
                <Button variant="danger" icon={<Square className="size-3.5" />} onClick={batch.cancel}>
                  Stop
                </Button>
              )}
              {batch.pastBatches.length > 0 && (
                <select className="field h-9.5 w-auto min-w-[200px] py-1 text-[13px]" value={batch.batchId ?? ''} onChange={(e) => batch.setBatchId(e.target.value || null)} aria-label="Show a previous run">
                  <option value="">Previous runs…</option>
                  {batch.pastBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} · {clockTime(b.startedAt)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {batch.batch && <Progress value={batch.batch.done / batch.batch.total} running={batch.running} />}
          </div>
        </Card>

        <Card title="Consistency summary" subtitle={batch.batch ? `${batch.batch.name} · ${batch.batch.done}/${batch.batch.total} runs` : 'Results appear as runs complete'}>
          {!report ? (
            <EmptyState icon={<Repeat className="size-5" />} title="No run selected">
              Start a run on the left. Every repetition streams in live.
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
                <Stat
                  label="Identical answers"
                  value={<CountUp value={(report.identicalRate ?? 0) * 100} format={(v) => `${v.toFixed(0)}%`} />}
                  sub="byte-identical to run 1"
                  tip="Share of successful runs whose answers JSON is exactly the same as the first run's"
                />
                <Stat label="Format consistency" value={pct(report.formatConsistency)} sub="valid + same shape" tip="Valid format and the same answer keys and fields as run 1" />
                <Stat label="Mean response time" value={ms(report.latency.mean)} sub={`± ${ms(report.latency.std)} std`} />
                <Stat label="Errors" value={report.errors} tone={report.errors ? 'bad' : undefined} sub={`of ${report.runs} runs`} />
              </div>
              <div className="flex flex-col gap-3">
                {report.questions.map((q, i) => {
                  const asked = batch.batchRecords[0]?.request.questions[q.qid];
                  return <QuestionRow key={q.qid} q={q} index={i} max={asked?.type === 'score' ? asked.criteria.length - 1 : 1} />;
                })}
              </div>
            </div>
          )}
        </Card>
      </div>

      {latencyPoints.length > 1 && (
        <ChartCard
          className="mt-6"
          title="Response time per run"
          subtitle="Same request every time; variation is network and service jitter"
          table={{ columns: ['Run', 'Response time (ms)'], rows: latencyPoints.map((p) => [p.label, p.latency]) }}
        >
          <LatencyChart points={latencyPoints} />
        </ChartCard>
      )}
    </>
  );
}

function QuestionRow({ q, index, max }: { q: QuestionConsistency; index: number; max: number }) {
  const color = q.type === 'choice' ? 'var(--choice)' : q.type === 'noul' ? 'var(--noul)' : 'var(--score)';
  const stable = q.type === 'choice' ? q.agreement === 1 : (q.std ?? 1) < 0.02;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06 }} className="rounded-xl border border-line p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <TypeTag type={q.type} />
        <span className="font-mono text-[13px] font-semibold">{q.qid}</span>
        <span className="text-xs text-ink-3">{q.runs} answers</span>
        <Badge tone={stable ? 'good' : 'warn'} className="ml-auto">
          {stable ? 'Stable' : 'Varies'}
        </Badge>
      </div>
      {q.type === 'choice' ? (
        <div>
          <div className="flex h-7 gap-[2px] overflow-hidden rounded-lg">
            {Object.entries(q.counts ?? {})
              .sort((a, b) => b[1] - a[1])
              .map(([opt, n], i) => (
                <motion.div
                  key={opt}
                  className="h-full min-w-0"
                  style={{ background: i === 0 ? color : 'var(--ink-3)' }}
                  initial={{ width: 0 }}
                  animate={{ width: `${(n / q.runs) * 100}%` }}
                  transition={{ type: 'spring', stiffness: 90, damping: 18 }}
                >
                  <Tooltip className="flex h-full w-full items-center px-2 text-xs font-semibold text-white" content={`${humanize(opt)}: ${n} of ${q.runs}`}>
                    <span className="truncate">{humanize(opt)}</span>
                  </Tooltip>
                </motion.div>
              ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-ink-3">
            <span>
              Agreement <b className="text-ink tnum">{pct(q.agreement)}</b> on “{humanize(q.modeChoice ?? '')}”
            </span>
            <span>
              Confidence std <b className="text-ink tnum">{q.confidenceStd?.toFixed(4) ?? '—'}</b>
            </span>
          </div>
        </div>
      ) : (
        <div>
          <StripPlot values={q.values ?? []} max={max} color={color} mean={q.mean} />
          <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-ink-3">
            <span>
              Mean <b className="text-ink tnum">{q.mean?.toFixed(3)}</b>
            </span>
            <span>
              Std <b className="text-ink tnum">{q.std?.toFixed(4)}</b>
            </span>
            <span>
              Range <b className="text-ink tnum">{q.min?.toFixed(3)} – {q.max?.toFixed(3)}</b>
            </span>
            {q.type === 'score' && (
              <span>
                Confidence std <b className="text-ink tnum">{q.confidenceStd?.toFixed(4) ?? '—'}</b>
              </span>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
}
