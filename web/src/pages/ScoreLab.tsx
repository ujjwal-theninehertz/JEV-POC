import { Play, Repeat, Ruler, SlidersHorizontal } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ScoreAnswer, TestRecord } from '../../../shared/types.ts';
import { consistencyOf } from '../../../shared/metrics.ts';
import { StripPlot } from '../components/charts/charts.tsx';
import { ExpectationEditor, LevelsEditor, StateEditor } from '../components/editors/editors.tsx';
import { PrimitiveExplainer, RecentRuns, SavedConfigs } from '../components/LabParts.tsx';
import { ResultPanel } from '../components/results/AnswerCard.tsx';
import { ScoreResult } from '../components/results/ScoreResult.tsx';
import { PageHeader } from '../components/Shell.tsx';
import { Badge, Button, Card, EmptyState, Field, Progress, Segmented, Stat, Tooltip } from '../components/ui.tsx';
import { useBatch, useRunner } from '../hooks.ts';
import { pct } from '../lib/format.ts';
import { SCORE_PRESET_QID, SCORE_SCALES, scoreScenarios } from '../lib/presets.ts';
import { type ExpectDraft, parseMaybeJson, type QModel, toExpectation, toQuestion, uid, validateQuestion } from '../lib/questions.ts';

interface Config {
  scaleId: string;
  model: QModel;
  state: string;
  expect: ExpectDraft;
}

function modelFor(scaleId: string): QModel {
  const s = SCORE_SCALES.find((x) => x.id === scaleId)!;
  return {
    uid: uid(),
    id: SCORE_PRESET_QID,
    type: 'score',
    instructions: s.instructions,
    options: [],
    yes: '',
    no: '',
    levels: s.levels.map((text) => ({ uid: uid(), text })),
  };
}

function initial(scaleId = 'f6'): Config {
  const max = SCORE_SCALES.find((x) => x.id === scaleId)!.levels.length - 1;
  const sc = scoreScenarios(max)[2];
  return { scaleId, model: modelFor(scaleId), state: sc.state, expect: sc.expect };
}

export function ScoreLab() {
  const [cfg, setCfg] = useState<Config>(() => initial());
  const [scenario, setScenario] = useState<string | null>('high');
  const [stateError, setStateError] = useState<string | null>(null);
  const { exec, loading, record, setRecord } = useRunner();
  const [scaleCmp, setScaleCmp] = useState<TestRecord | null>(null);
  const cmpRunner = useRunner();
  const repeat = useBatch('score');
  const errors = validateQuestion(cfg.model);
  const max = Math.max(1, cfg.model.levels.length - 1);
  const scenarios = scoreScenarios(max).map((s) => ({
    ...s,
    expect: s.expect.kind === 'range' ? { kind: 'range' as const, lo: round1(s.expect.lo), hi: round1(s.expect.hi) } : s.expect,
  }));
  const qid = cfg.model.id;

  const guard = () => {
    if (!cfg.state.trim()) {
      setStateError('Enter an input for Jev to judge.');
      return false;
    }
    if (errors.length) {
      toast.error(errors[0]);
      return false;
    }
    return true;
  };

  const input = () => {
    const exp = toExpectation(cfg.expect);
    return {
      label: `${cfg.model.levels.length}-level scale · ${scenarios.find((s) => s.kind === scenario)?.label ?? 'custom'}`,
      category: scenario ?? 'custom',
      state: parseMaybeJson(cfg.state),
      questions: { [qid]: toQuestion(cfg.model) },
      expected: exp ? { [qid]: exp } : undefined,
      meta: { scale: String(cfg.model.levels.length) },
    };
  };

  const run = () => guard() && exec({ suite: 'score', ...input() });

  const compareScales = async () => {
    if (!guard()) return;
    const questions = Object.fromEntries(
      SCORE_SCALES.map((s) => [`scale_${s.levels.length}`, { type: 'score' as const, instructions: s.instructions, criteria: s.levels }]),
    );
    const r = await cmpRunner.exec({ suite: 'score', label: 'Scale comparison (one request, 4 scales)', category: 'scale_compare', state: parseMaybeJson(cfg.state), questions });
    if (r) setScaleCmp(r);
  };

  const repeat5 = () => guard() && repeat.start({ suite: 'score', name: 'Score repeat ×5', items: [input()], repeats: 5, concurrency: 5 });

  const rep = useMemo(() => (repeat.batchRecords.length ? consistencyOf(repeat.batchRecords) : null), [repeat.batchRecords]);
  const repQ = rep?.questions[0];
  const repAsked = repeat.batchRecords[0]?.request.questions[repQ?.qid ?? ''];
  const repMax = repAsked?.type === 'score' ? repAsked.criteria.length - 1 : max;

  return (
    <>
      <PageHeader
        eyebrow="Capability · Score"
        accent="score"
        title="Score lab"
        description="Describe ordered levels; Jev returns a position on your scale (it can land between levels), the probability of each level and a confidence."
        actions={<SavedConfigs<Config> lab="score" current={() => cfg} onLoad={(c) => (setCfg(c), setScenario(null))} />}
      />
      <PrimitiveExplainer type="score" />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card title="1 · Define the scale" subtitle="The number of levels sets the range: 3 levels = 0–2, 10 levels = 0–9">
            <div className="flex flex-col gap-4">
              <Field label="Scale preset">
                <Segmented
                  value={cfg.scaleId}
                  onChange={(id) => {
                    const m = SCORE_SCALES.find((x) => x.id === id)!.levels.length - 1;
                    const sc = scoreScenarios(m).find((s) => s.kind === (scenario ?? 'high')) ?? scoreScenarios(m)[2];
                    setCfg({ scaleId: id, model: modelFor(id), state: cfg.state, expect: sc.expect.kind === 'range' ? { kind: 'range', lo: round1(sc.expect.lo), hi: round1(sc.expect.hi) } : sc.expect });
                  }}
                  options={SCORE_SCALES.map((s) => ({ value: s.id, label: s.name, hint: s.hint }))}
                />
              </Field>
              <Field label="Instructions">
                <input className="field" value={cfg.model.instructions} onChange={(e) => setCfg({ ...cfg, model: { ...cfg.model, instructions: e.target.value } })} />
              </Field>
              <LevelsEditor model={cfg.model} onChange={(model) => setCfg({ ...cfg, model })} />
              {errors.length > 0 && <p className="text-xs font-medium text-bad-ink">{errors.join(' ')}</p>}
            </div>
          </Card>

          <Card title="2 · Choose an input" subtitle="Low, medium, high and ambiguous examples; expected ranges scale with your levels">
            <div className="flex flex-col gap-4">
              <StateEditor
                value={cfg.state}
                onChange={(state) => (setCfg({ ...cfg, state }), setScenario(null), setStateError(null))}
                onSubmit={run}
                error={stateError}
                scenarios={scenarios}
                activeScenario={scenario}
                onScenario={(s) => (setCfg({ ...cfg, state: s.state, expect: s.expect }), setScenario(s.kind), setStateError(null))}
              />
              <ExpectationEditor type="score" value={cfg.expect} onChange={(expect) => setCfg({ ...cfg, expect })} max={max} />
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="accent" size="lg" icon={<Play className="size-4" />} loading={loading} onClick={run}>
              Run Score
            </Button>
            <Tooltip content="One request with the same question on 3, 5, 6 and 10-level scales">
              <Button size="lg" icon={<Ruler className="size-4" />} loading={cmpRunner.loading} onClick={compareScales}>
                Compare scales
              </Button>
            </Tooltip>
            <Tooltip content="Send this exact request 5 times and measure the spread">
              <Button size="lg" icon={<Repeat className="size-4" />} loading={repeat.running} onClick={repeat5}>
                Repeat ×5
              </Button>
            </Tooltip>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <ResultPanel
            loading={loading}
            record={record}
            empty={
              <EmptyState icon={<SlidersHorizontal className="size-5" />} title="Ready when you are">
                Run a scenario to see where the input lands on your scale, how the probability spreads over the levels, and the confidence.
              </EmptyState>
            }
          >
            {(r) => {
              const id = Object.keys(r.request.questions)[0];
              const a = r.response?.answers[id];
              const q = r.request.questions[id];
              const exp = r.expected?.[id];
              return a?.type === 'score' ? (
                <ScoreResult answer={a} question={q.type === 'score' ? q : undefined} qid={id} evaluation={r.evaluation?.[id]} range={exp && 'between' in exp ? exp.between : undefined} />
              ) : null;
            }}
          </ResultPanel>

          <AnimatePresence>
            {(cmpRunner.loading || scaleCmp) && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <Card title="Scale comparison" subtitle="Same input, four scales, one request. Positions normalised to 0–100% of each scale.">
                  {cmpRunner.loading || !scaleCmp ? (
                    <div className="flex flex-col gap-3">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="skeleton h-8" />
                      ))}
                    </div>
                  ) : scaleCmp.status === 'error' ? (
                    <p className="text-[13px] text-bad-ink">{scaleCmp.error?.message}</p>
                  ) : (
                    <ScaleComparison record={scaleCmp} />
                  )}
                </Card>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {repeat.batch && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <Card
                  title="Repeat ×5 consistency"
                  subtitle="Identical request sent five times"
                  actions={rep?.identicalRate === 1 ? <Badge tone="good">Identical every time</Badge> : rep ? <Badge tone="warn">Varies</Badge> : null}
                >
                  {repeat.running && <Progress value={repeat.batch.done / repeat.batch.total} running className="mb-4" />}
                  {repQ?.values?.length ? (
                    <div className="flex flex-col gap-4">
                      <StripPlot values={repQ.values} max={repMax} color="var(--score)" mean={repQ.mean} />
                      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                        <Stat label="Mean score" value={repQ.mean?.toFixed(3) ?? '—'} />
                        <Stat label="Std deviation" value={repQ.std?.toFixed(4) ?? '—'} />
                        <Stat label="Range" value={`${repQ.min?.toFixed(2)}–${repQ.max?.toFixed(2)}`} />
                        <Stat label="Identical answers" value={pct(rep?.identicalRate)} />
                      </div>
                    </div>
                  ) : (
                    !repeat.running && <p className="text-[13px] text-ink-3">No successful answers yet.</p>
                  )}
                </Card>
              </motion.div>
            )}
          </AnimatePresence>

          <RecentRuns
            suite="score"
            activeId={record?.id}
            onPick={setRecord}
            summarize={(r) => {
              const answers = Object.values(r.response?.answers ?? {});
              const a = answers[0];
              if (answers.length > 1) return `${r.label}`;
              return `${r.label ?? 'Run'} → ${a?.type === 'score' ? a.score.toFixed(2) : r.error?.type ?? '—'}`;
            }}
          />
        </div>
      </div>
    </>
  );
}

function ScaleComparison({ record }: { record: TestRecord }) {
  const rows = Object.entries(record.response?.answers ?? {})
    .filter(([, a]) => a.type === 'score')
    .map(([k, a]) => {
      const s = a as ScoreAnswer;
      const max = Object.keys(s.legend).length - 1;
      return { k, s, max, pos: s.score / max };
    })
    .sort((a, b) => a.max - b.max);
  const spread = Math.max(...rows.map((r) => r.pos)) - Math.min(...rows.map((r) => r.pos));
  return (
    <div className="flex flex-col gap-4">
      {rows.map((r, i) => (
        <div key={r.k} className="grid grid-cols-[92px_1fr_88px] items-center gap-3 text-[13px]">
          <span className="font-medium">0–{r.max} scale</span>
          <div className="relative h-2.5 rounded-full bg-[linear-gradient(90deg,var(--surface-3),var(--score-soft)_40%,var(--score))]">
            <motion.span
              className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface bg-score shadow"
              initial={{ left: '0%' }}
              animate={{ left: `${r.pos * 100}%` }}
              transition={{ delay: i * 0.08, type: 'spring', stiffness: 70, damping: 15 }}
            />
          </div>
          <span className="text-right tnum">
            {r.s.score.toFixed(2)} <span className="text-ink-3">· {pct(r.pos)}</span>
          </span>
        </div>
      ))}
      <p className="text-xs text-ink-3">
        Normalised positions differ by {pct(spread, 0)} across scales. Confidence: {rows.map((r) => `${r.max + 1} levels ${r.s.confidence.toFixed(2)}`).join(' · ')}. Finer scales spread probability over more levels, so confidence usually drops.
      </p>
    </div>
  );
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}
