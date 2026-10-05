import { ArrowRightLeft, ListChecks, Play } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { ChoiceAnswer, TestRecord } from '../../../shared/types.ts';
import { ExpectationEditor, OptionsEditor, StateEditor } from '../components/editors/editors.tsx';
import { PrimitiveExplainer, RecentRuns, SavedConfigs } from '../components/LabParts.tsx';
import { ChoiceResult } from '../components/results/ChoiceResult.tsx';
import { ResultPanel } from '../components/results/AnswerCard.tsx';
import { PageHeader } from '../components/Shell.tsx';
import { Badge, Button, Card, EmptyState, Field, Segmented } from '../components/ui.tsx';
import { useRunner } from '../hooks.ts';
import { humanize, pct } from '../lib/format.ts';
import { CHOICE_PRESETS } from '../lib/presets.ts';
import { type ExpectDraft, fromQuestion, parseMaybeJson, type QModel, toExpectation, toQuestion, validateQuestion } from '../lib/questions.ts';
import { useJev } from '../lib/store.ts';

interface Config {
  presetId: string;
  model: QModel;
  state: string;
  expect: ExpectDraft;
}

function initial(presetId = 'intent'): Config {
  const p = CHOICE_PRESETS.find((x) => x.id === presetId)!;
  return { presetId, model: fromQuestion(p.qid, p.question), state: p.scenarios[0].state, expect: p.scenarios[0].expect };
}

export function ChoiceLab() {
  const [cfg, setCfg] = useState<Config>(() => initial());
  const [scenario, setScenario] = useState<string | null>('correct');
  const [stateError, setStateError] = useState<string | null>(null);
  const { exec, loading, record, setRecord } = useRunner();
  const [orderTest, setOrderTest] = useState<{ original: TestRecord; reversed: TestRecord; qid: string } | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const preset = CHOICE_PRESETS.find((p) => p.id === cfg.presetId);
  const errors = validateQuestion(cfg.model);

  const build = (model: QModel, label: string) => {
    const exp = toExpectation(cfg.expect);
    return {
      suite: 'choice' as const,
      label,
      category: scenario ?? 'custom',
      state: parseMaybeJson(cfg.state),
      questions: { [model.id]: toQuestion(model) },
      expected: exp ? { [model.id]: exp } : undefined,
    };
  };

  const check = () => {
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

  const run = () => {
    if (!check()) return;
    exec(build(cfg.model, `${preset?.name ?? 'Custom'} · ${scenario ? (preset?.scenarios.find((s) => s.kind === scenario)?.label ?? 'custom') : 'custom'}`));
  };

  const runOrderTest = async () => {
    if (!check() || orderLoading) return;
    setOrderLoading(true);
    try {
      const reversedModel = { ...cfg.model, options: [...cfg.model.options].reverse() };
      const runOne = useJev.getState().run;
      const [original, reversed] = await Promise.all([
        runOne({ ...build(cfg.model, 'Order test · original order'), category: 'order_test' }),
        runOne({ ...build(reversedModel, 'Order test · reversed order'), category: 'order_test' }),
      ]);
      setOrderTest({ original, reversed, qid: cfg.model.id });
      setRecord(original);
      const a = original.response?.answers[cfg.model.id] as ChoiceAnswer | undefined;
      const b = reversed.response?.answers[cfg.model.id] as ChoiceAnswer | undefined;
      if (a && b) toast[a.choice === b.choice ? 'success' : 'warning'](a.choice === b.choice ? 'Same answer in both orders' : 'Answer changed when options were reversed');
      else toast.error('Order test: one of the requests failed');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOrderLoading(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Capability · Choice"
        accent="choice"
        title="Choice lab"
        description="Give Jev a set of options and an input. It returns the best option, a probability for every option and a confidence score."
        actions={
          <SavedConfigs<Config>
            lab="choice"
            current={() => cfg}
            onLoad={(c) => {
              setCfg(c);
              setScenario(null);
            }}
          />
        }
      />
      <PrimitiveExplainer type="choice" />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card title="1 · Define the question" subtitle="Instructions plus the options Jev can pick from">
            <div className="flex flex-col gap-4">
              <Field label="Preset">
                <Segmented
                  value={cfg.presetId}
                  onChange={(id) => {
                    setCfg(initial(id));
                    setScenario('correct');
                    setOrderTest(null);
                  }}
                  options={CHOICE_PRESETS.map((p) => ({ value: p.id, label: p.name }))}
                />
              </Field>
              <Field label="Instructions">
                <input className="field" value={cfg.model.instructions} onChange={(e) => setCfg({ ...cfg, model: { ...cfg.model, instructions: e.target.value } })} />
              </Field>
              <OptionsEditor model={cfg.model} onChange={(model) => setCfg({ ...cfg, model })} />
              {errors.length > 0 && <p className="text-xs font-medium text-bad-ink">{errors.join(' ')}</p>}
            </div>
          </Card>

          <Card title="2 · Choose an input" subtitle="Try a correct, ambiguous or unrelated input, or write your own">
            <div className="flex flex-col gap-4">
              <StateEditor
                value={cfg.state}
                onChange={(state) => {
                  setCfg({ ...cfg, state });
                  setScenario(null);
                  setStateError(null);
                }}
                onSubmit={run}
                error={stateError}
                scenarios={preset?.scenarios}
                activeScenario={scenario}
                onScenario={(s) => {
                  setCfg({ ...cfg, state: s.state, expect: s.expect });
                  setScenario(s.kind);
                  setStateError(null);
                }}
              />
              <ExpectationEditor
                type="choice"
                value={cfg.expect}
                onChange={(expect) => setCfg({ ...cfg, expect })}
                options={cfg.model.options.map((o) => o.key.trim())}
              />
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="accent" size="lg" icon={<Play className="size-4" />} loading={loading} onClick={run} disabled={orderLoading}>
              Run Choice
            </Button>
            <Button size="lg" icon={<ArrowRightLeft className="size-4" />} loading={orderLoading} onClick={runOrderTest} disabled={loading}>
              Order test
            </Button>
            <span className="text-xs text-ink-3">Order test sends the same question twice, options in original and reversed order.</span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <ResultPanel
            loading={loading || orderLoading}
            record={record}
            empty={
              <EmptyState icon={<ListChecks className="size-5" />} title="Ready when you are">
                Pick a scenario on the left and press <b>Run Choice</b>. The selected option, the probability of every option and the confidence will appear here.
              </EmptyState>
            }
          >
            {(r) => {
              const a = r.response?.answers[Object.keys(r.request.questions)[0]];
              const qid = Object.keys(r.request.questions)[0];
              const q = r.request.questions[qid];
              return a?.type === 'choice' ? <ChoiceResult answer={a} question={q.type === 'choice' ? q : undefined} evaluation={r.evaluation?.[qid]} /> : null;
            }}
          </ResultPanel>

          <AnimatePresence>
            {orderTest && <OrderComparison key={orderTest.original.id} test={orderTest} qid={orderTest.qid} />}
          </AnimatePresence>

          <RecentRuns
            suite="choice"
            activeId={record?.id}
            onPick={(r) => setRecord(r)}
            summarize={(r) => {
              const a = Object.values(r.response?.answers ?? {})[0];
              return `${r.label ?? 'Run'} → ${a?.type === 'choice' ? humanize(a.choice) : r.error?.type ?? '—'}`;
            }}
          />
        </div>
      </div>
    </>
  );
}

function OrderComparison({ test, qid }: { test: { original: TestRecord; reversed: TestRecord }; qid: string }) {
  const a = test.original.response?.answers[qid] as ChoiceAnswer | undefined;
  const b = test.reversed.response?.answers[qid] as ChoiceAnswer | undefined;
  const same = a && b && a.choice === b.choice;
  const q = test.original.request.questions[qid];
  const keys = q?.type === 'choice' ? Object.keys(q.criteria) : Object.keys(a?.probabilities ?? {});
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
      <Card
        title="Option order test"
        subtitle="Jev 1.13 can lean toward the first listed option. Same input, options reversed."
        actions={a && b ? <Badge tone={same ? 'good' : 'warn'}>{same ? 'Stable across order' : 'Order changed the answer'}</Badge> : <Badge tone="bad">Request failed</Badge>}
      >
        {a && b ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-xs text-ink-3">
                  <th className="py-1.5 text-left font-medium">Option</th>
                  <th className="py-1.5 text-right font-medium">Original order</th>
                  <th className="py-1.5 text-right font-medium">Reversed order</th>
                  <th className="py-1.5 text-right font-medium">Shift</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => {
                  const d = (b.probabilities[k] ?? 0) - (a.probabilities[k] ?? 0);
                  return (
                    <tr key={k} className="border-t border-line">
                      <td className="py-1.5">
                        {humanize(k)}
                        {(k === a.choice || k === b.choice) && <span className="ml-1.5 text-xs text-ink-3">{k === a.choice && k === b.choice ? '· picked both' : k === a.choice ? '· picked originally' : '· picked reversed'}</span>}
                      </td>
                      <td className="py-1.5 text-right tnum">{pct(a.probabilities[k], 1)}</td>
                      <td className="py-1.5 text-right tnum">{pct(b.probabilities[k], 1)}</td>
                      <td className="py-1.5 text-right text-ink-3 tnum">
                        {d >= 0 ? '+' : ''}
                        {(d * 100).toFixed(1)} pt
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-ink-3">
              Confidence {a.confidence.toFixed(2)} → {b.confidence.toFixed(2)} · first option was “{humanize(keys[0])}” originally and “{humanize(keys[keys.length - 1])}” when reversed.
            </p>
          </div>
        ) : (
          <p className="text-[13px] text-ink-2">One of the two requests failed. Open Test history for details.</p>
        )}
      </Card>
    </motion.div>
  );
}
