import { Layers, Play, ToggleRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { NoulAnswer, TestRecord } from '../../../shared/types.ts';
import { ChartCard, ChartEmpty, HistogramChart, SweepChart } from '../components/charts/charts.tsx';
import { ExpectationEditor, NoulCriteriaEditor, StateEditor } from '../components/editors/editors.tsx';
import { PrimitiveExplainer, RecentRuns, SavedConfigs } from '../components/LabParts.tsx';
import { ResultPanel } from '../components/results/AnswerCard.tsx';
import { NoulResult } from '../components/results/NoulResult.tsx';
import { PageHeader } from '../components/Shell.tsx';
import { Badge, Button, Card, EmptyState, Field, InfoTip, Progress, Segmented, Stat } from '../components/ui.tsx';
import { useBatch, useRunner } from '../hooks.ts';
import { pct, truncate, stateText } from '../lib/format.ts';
import { NOUL_PRESETS } from '../lib/presets.ts';
import { type ExpectDraft, fromQuestion, parseMaybeJson, type QModel, toExpectation, toQuestion, validateQuestion } from '../lib/questions.ts';
import { useJev } from '../lib/store.ts';

interface Config {
  presetId: string;
  model: QModel;
  state: string;
  expect: ExpectDraft;
  threshold: number;
}

function initial(presetId = 'wants_human', threshold = 0.5): Config {
  const p = NOUL_PRESETS.find((x) => x.id === presetId)!;
  return { presetId, model: fromQuestion(p.qid, p.question), state: p.scenarios[0].state, expect: p.scenarios[0].expect, threshold };
}

export function NoulLab() {
  const [cfg, setCfg] = useState<Config>(() => initial());
  const [scenario, setScenario] = useState<string | null>('yes');
  const [stateError, setStateError] = useState<string | null>(null);
  const { exec, loading, record, setRecord } = useRunner();
  const batch = useBatch('noul');
  const preset = NOUL_PRESETS.find((p) => p.id === cfg.presetId);
  const errors = validateQuestion(cfg.model);
  const records = useJev((s) => s.records);
  const qid = cfg.model.id;

  const run = () => {
    if (!cfg.state.trim()) return setStateError('Enter an input for Jev to judge.');
    if (errors.length) return void toast.error(errors[0]);
    const exp = toExpectation(cfg.expect);
    exec({
      suite: 'noul',
      label: `${preset?.name ?? 'Custom'} · ${preset?.scenarios.find((s) => s.kind === scenario)?.label ?? 'custom'}`,
      category: scenario ?? 'custom',
      state: parseMaybeJson(cfg.state),
      questions: { [qid]: toQuestion(cfg.model) },
      expected: exp ? { [qid]: exp } : undefined,
      thresholds: { [qid]: cfg.threshold },
    });
  };

  const runAll = () => {
    if (!preset || errors.length) return;
    batch.start({
      suite: 'noul',
      name: `${preset.name}: all scenarios`,
      concurrency: 4,
      items: preset.scenarios.map((s) => {
        const exp = toExpectation(s.expect);
        return {
          label: `${preset.name} · ${s.label}`,
          category: s.kind,
          state: s.state,
          questions: { [qid]: toQuestion(cfg.model) },
          expected: exp ? { [qid]: exp } : undefined,
          thresholds: { [qid]: cfg.threshold },
        };
      }),
    });
  };

  // Every Noul answer in this lab for the current question id, for the threshold analysis.
  const samples = useMemo(
    () =>
      records
        .filter((r) => r.suite === 'noul' && r.status === 'success' && r.response?.answers[qid]?.type === 'noul')
        .map((r) => ({ r, p: (r.response!.answers[qid] as NoulAnswer).noul, exp: r.expected?.[qid] })),
    [records, qid],
  );
  const labelled = samples.filter((s) => s.exp && 'is' in s.exp) as { r: TestRecord; p: number; exp: { is: boolean } }[];
  const accuracyAt = (t: number) => (labelled.length ? labelled.filter((s) => s.p >= t === s.exp.is).length / labelled.length : 0);
  const sweep = useMemo(() => Array.from({ length: 101 }, (_, i) => ({ t: i / 100, accuracy: accuracyAt(i / 100) })), [labelled]);
  // Middle of the thresholds that reach the top accuracy: more robust than the first one.
  const top = Math.max(...sweep.map((x) => x.accuracy));
  const tops = sweep.filter((x) => x.accuracy === top);
  const best = tops[Math.floor(tops.length / 2)] ?? { t: 0.5, accuracy: 0 };

  return (
    <>
      <PageHeader
        eyebrow="Capability · Noul"
        accent="noul"
        title="Noul lab"
        description="Ask a yes/no question. Jev returns the probability that the answer is yes; your code picks the threshold that turns it into a decision."
        actions={<SavedConfigs<Config> lab="noul" current={() => cfg} onLoad={(c) => (setCfg(c), setScenario(null))} />}
      />
      <PrimitiveExplainer type="noul" />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card title="1 · Define the yes/no question" subtitle="Instructions, plus optional descriptions of yes and no">
            <div className="flex flex-col gap-4">
              <Field label="Preset">
                <Segmented
                  value={cfg.presetId}
                  onChange={(id) => {
                    setCfg(initial(id, cfg.threshold));
                    setScenario('yes');
                  }}
                  options={NOUL_PRESETS.map((p) => ({ value: p.id, label: p.name }))}
                />
              </Field>
              <Field label="Question (instructions)">
                <textarea
                  className="field min-h-[64px]"
                  rows={2}
                  value={cfg.model.instructions}
                  onChange={(e) => setCfg({ ...cfg, model: { ...cfg.model, instructions: e.target.value } })}
                />
              </Field>
              <NoulCriteriaEditor model={cfg.model} onChange={(model) => setCfg({ ...cfg, model })} />
              {errors.length > 0 && <p className="text-xs font-medium text-bad-ink">{errors.join(' ')}</p>}
            </div>
          </Card>

          <Card title="2 · Choose an input" subtitle="Clear yes, clear no, ambiguous, or a literal-reading trap">
            <div className="flex flex-col gap-4">
              <StateEditor
                value={cfg.state}
                onChange={(state) => (setCfg({ ...cfg, state }), setScenario(null), setStateError(null))}
                onSubmit={run}
                error={stateError}
                scenarios={preset?.scenarios}
                activeScenario={scenario}
                onScenario={(s) => (setCfg({ ...cfg, state: s.state, expect: s.expect }), setScenario(s.kind), setStateError(null))}
              />
              <ExpectationEditor type="noul" value={cfg.expect} onChange={(expect) => setCfg({ ...cfg, expect })} />
              <Field
                label={
                  <>
                    Decision threshold <span className="font-mono text-ink tnum">{cfg.threshold.toFixed(2)}</span>
                    <InfoTip>Yes when noul ≥ threshold. Pass/fail for Yes/No expectations uses this value. You can also drag it on the result.</InfoTip>
                  </>
                }
              >
                <input type="range" className="range" min={0.05} max={0.95} step={0.01} value={cfg.threshold} onChange={(e) => setCfg({ ...cfg, threshold: Number(e.target.value) })} />
              </Field>
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="accent" size="lg" icon={<Play className="size-4" />} loading={loading} onClick={run}>
              Run Noul
            </Button>
            <Button size="lg" icon={<Layers className="size-4" />} loading={batch.running} onClick={runAll}>
              Run all {preset?.scenarios.length ?? 0} scenarios
            </Button>
          </div>
          {batch.batch && batch.running && <Progress value={batch.batch.done / batch.batch.total} running />}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <ResultPanel
            loading={loading}
            record={record}
            empty={
              <EmptyState icon={<ToggleRight className="size-5" />} title="Ready when you are">
                Run a scenario to see the yes-probability, the decision at your threshold, and how the decision changes from 0.3 to 0.9.
              </EmptyState>
            }
          >
            {(r) => {
              const id = Object.keys(r.request.questions)[0];
              const a = r.response?.answers[id];
              return a?.type === 'noul' ? (
                <NoulResult answer={a} threshold={cfg.threshold} onThreshold={(threshold) => setCfg((c) => ({ ...c, threshold }))} expected={r.expected?.[id]} />
              ) : null;
            }}
          </ResultPanel>
          <RecentRuns
            suite="noul"
            activeId={record?.id}
            onPick={setRecord}
            summarize={(r) => {
              const a = Object.values(r.response?.answers ?? {})[0];
              return `${r.label ?? 'Run'} → ${a?.type === 'noul' ? `${Math.round(a.noul * 100)}% yes` : r.error?.type ?? '—'}`;
            }}
          />
        </div>
      </div>

      <h2 className="mt-10 mb-1 text-lg font-semibold tracking-[-0.01em]">Threshold analysis</h2>
      <p className="mb-4 text-[13px] text-ink-2">
        Every <code className="font-mono">{qid}</code> answer from this lab, re-scored at the threshold you set. Drag the threshold above to see decisions flip.
      </p>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="At this threshold" subtitle={`${labelled.length} runs with a Yes/No expectation`}>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Accuracy" value={labelled.length ? pct(accuracyAt(cfg.threshold)) : '—'} tip="Share of labelled runs where (noul ≥ threshold) matches the expected yes/no" />
            <Stat label="Best threshold" value={labelled.length ? best.t.toFixed(2) : '—'} sub={labelled.length ? `${pct(best.accuracy)} accuracy` : undefined} tip="Middle of the threshold range with the highest accuracy on these runs. Few runs = noisy." />
            <Stat label="Decided yes" value={samples.filter((s) => s.p >= cfg.threshold).length} sub={`of ${samples.length} answers`} />
            <Stat label="Uncertain (0.35–0.65)" value={samples.filter((s) => s.p > 0.35 && s.p < 0.65).length} sub="candidates for human review" />
          </div>
        </Card>
        <ChartCard
          title="Probability distribution"
          subtitle="Answers by yes-probability"
          empty={samples.length === 0 && <ChartEmpty>Run a few scenarios to fill this in.</ChartEmpty>}
          table={{ columns: ['Input', 'noul', `Decision @ ${cfg.threshold.toFixed(2)}`], rows: samples.map((s) => [truncate(stateText(s.r.request.state), 40), s.p.toFixed(3), s.p >= cfg.threshold ? 'YES' : 'NO']) }}
          height={200}
        >
          <HistogramChart values={samples.map((s) => s.p)} color="var(--noul)" threshold={cfg.threshold} height={200} unit="answers" />
        </ChartCard>
        <ChartCard
          title="Accuracy vs threshold"
          subtitle="How the cut-off changes correctness"
          empty={labelled.length === 0 && <ChartEmpty>Needs runs with a Yes or No expectation. Try “Run all scenarios”.</ChartEmpty>}
          height={200}
        >
          <SweepChart data={sweep} threshold={cfg.threshold} height={200} />
        </ChartCard>
      </div>
      {labelled.length > 0 && (
        <Card className="mt-6" title="Decisions at this threshold" subtitle="Rows turn red when the decision disagrees with the expectation">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-xs text-ink-3">
                  <th className="py-1.5 text-left font-medium">Input</th>
                  <th className="py-1.5 text-right font-medium">noul</th>
                  <th className="py-1.5 text-right font-medium">Expected</th>
                  <th className="py-1.5 text-right font-medium">Decision</th>
                  <th className="py-1.5 text-right font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {labelled
                  .slice(-12)
                  .reverse()
                  .map((s) => {
                    const yes = s.p >= cfg.threshold;
                    const ok = yes === s.exp.is;
                    return (
                      <tr key={s.r.id} className="border-t border-line">
                        <td className="max-w-[420px] truncate py-1.5 pr-3">{stateText(s.r.request.state)}</td>
                        <td className="py-1.5 text-right tnum">{s.p.toFixed(3)}</td>
                        <td className="py-1.5 text-right">{s.exp.is ? 'YES' : 'NO'}</td>
                        <td className="py-1.5 text-right font-semibold">{yes ? 'YES' : 'NO'}</td>
                        <td className="py-1.5 text-right">
                          <Badge tone={ok ? 'good' : 'bad'}>{ok ? 'Pass' : 'Fail'}</Badge>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
