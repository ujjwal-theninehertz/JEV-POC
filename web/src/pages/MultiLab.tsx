import clsx from 'clsx';
import { CheckCircle2, CircleX, GitFork, Layers, ListChecks, Play, Plus, SlidersHorizontal, ToggleRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { Answer, QuestionType, TestRecord } from '../../../shared/types.ts';
import { Inspector, JsonView } from '../components/Inspector.tsx';
import { QuestionEditor, StateEditor } from '../components/editors/editors.tsx';
import { RecentRuns, SavedConfigs } from '../components/LabParts.tsx';
import { AnswerCard } from '../components/results/AnswerCard.tsx';
import { ErrorPanel, Processing, RunMeta } from '../components/results/shared.tsx';
import { PageHeader } from '../components/Shell.tsx';
import { Badge, Button, Card, CopyButton, EmptyState, Field, Progress, Segmented, Stat, Tabs } from '../components/ui.tsx';
import { useRunner } from '../hooks.ts';
import { humanize, ms, num, usd } from '../lib/format.ts';
import { MULTI_PRESETS } from '../lib/presets.ts';
import { blankQuestion, fromQuestion, parseMaybeJson, type QModel, toQuestion, toQuestions, validateQuestion } from '../lib/questions.ts';
import { useJev } from '../lib/store.ts';

interface Config {
  presetId: string;
  questions: QModel[];
  state: string;
}

function initial(id = 'triage'): Config {
  const p = MULTI_PRESETS.find((x) => x.id === id)!;
  return { presetId: id, state: p.state, questions: Object.entries(p.questions).map(([k, q]) => fromQuestion(k, q)) };
}

interface FanOut {
  batched: TestRecord;
  separate: TestRecord[];
  batchedWallMs: number;
  separateWallMs: number;
}

export function MultiLab() {
  const [cfg, setCfg] = useState<Config>(() => initial());
  const [stateError, setStateError] = useState<string | null>(null);
  const { exec, loading, record, setRecord } = useRunner();
  const [view, setView] = useState<'visual' | 'structured'>('visual');
  const [fan, setFan] = useState<FanOut | null>(null);
  const [fanProgress, setFanProgress] = useState<number | null>(null);

  const errs = cfg.questions.map((q) => validateQuestion(q, cfg.questions));
  const hasErrors = errs.some((e) => e.length) || cfg.questions.length === 0;

  const update = (uid: string, m: QModel) => setCfg({ ...cfg, questions: cfg.questions.map((q) => (q.uid === uid ? m : q)) });
  const add = (type: QuestionType) => {
    const base = type === 'choice' ? 'category' : type === 'noul' ? 'is_true' : 'rating';
    let id = base;
    let n = 2;
    while (cfg.questions.some((q) => q.id === id)) id = `${base}_${n++}`;
    setCfg({ ...cfg, questions: [...cfg.questions, blankQuestion(type, id)] });
  };

  const guard = () => {
    if (!cfg.state.trim()) {
      setStateError('Enter an input for Jev to judge.');
      return false;
    }
    if (hasErrors) {
      toast.error(cfg.questions.length ? 'Fix the highlighted questions first.' : 'Add at least one question.');
      return false;
    }
    return true;
  };

  const run = () => {
    if (!guard()) return;
    const preset = MULTI_PRESETS.find((p) => p.id === cfg.presetId);
    exec({ suite: 'multi', label: `${preset?.name ?? 'Custom'} · ${cfg.questions.length} questions`, state: parseMaybeJson(cfg.state), questions: toQuestions(cfg.questions) });
  };

  const runFanOut = async () => {
    if (!guard() || fanProgress !== null) return;
    const runOne = useJev.getState().run;
    const state = parseMaybeJson(cfg.state);
    setFan(null);
    setFanProgress(0);
    try {
      const t0 = performance.now();
      const batched = await runOne({ suite: 'fanout', label: `Fan-out · 1 call × ${cfg.questions.length} questions`, category: 'batched', state, questions: toQuestions(cfg.questions) });
      const batchedWallMs = performance.now() - t0;
      setFanProgress(1 / (cfg.questions.length + 1));
      const separate: TestRecord[] = [];
      const t1 = performance.now();
      for (const [i, q] of cfg.questions.entries()) {
        separate.push(await runOne({ suite: 'fanout', label: `Fan-out · separate call: ${q.id}`, category: 'separate', state, questions: { [q.id]: toQuestion(q) } }));
        setFanProgress((i + 2) / (cfg.questions.length + 1));
      }
      setFan({ batched, separate, batchedWallMs, separateWallMs: performance.now() - t1 });
      setRecord(batched);
      toast.success('Fan-out comparison complete');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setFanProgress(null);
    }
  };

  const answers = record?.response?.answers ?? {};

  return (
    <>
      <PageHeader
        eyebrow="Capability · Multiple questions"
        title="Multi-question lab"
        description="Ask Choice, Noul and Score questions together. Jev reads the input once and answers every question in parallel, in one request, with one typed answer per question."
        actions={<SavedConfigs<Config> lab="multi" current={() => cfg} onLoad={setCfg} />}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card title="1 · Input" subtitle="One state, shared by every question">
            <div className="flex flex-col gap-4">
              <Field label="Preset">
                <Segmented value={cfg.presetId} onChange={(id) => (setCfg(initial(id)), setFan(null))} options={MULTI_PRESETS.map((p) => ({ value: p.id, label: p.name, hint: p.hint }))} />
              </Field>
              <StateEditor value={cfg.state} onChange={(state) => (setCfg({ ...cfg, state }), setStateError(null))} onSubmit={run} error={stateError} rows={4} />
            </div>
          </Card>

          <Card
            title={`2 · Questions (${cfg.questions.length})`}
            subtitle="Mix any number of Choice, Noul and Score questions. Ids come back as answer keys."
            actions={
              <div className="flex gap-1.5">
                <Button size="sm" icon={<ListChecks className="size-3.5 text-choice" />} onClick={() => add('choice')}>
                  Choice
                </Button>
                <Button size="sm" icon={<ToggleRight className="size-3.5 text-noul" />} onClick={() => add('noul')}>
                  Noul
                </Button>
                <Button size="sm" icon={<SlidersHorizontal className="size-3.5 text-score" />} onClick={() => add('score')}>
                  Score
                </Button>
              </div>
            }
          >
            <div className="flex flex-col gap-3">
              <AnimatePresence initial={false}>
                {cfg.questions.map((q, i) => (
                  <QuestionEditor
                    key={q.uid}
                    index={i}
                    model={q}
                    errors={errs[i]}
                    onChange={(m) => update(q.uid, m)}
                    onRemove={() => setCfg({ ...cfg, questions: cfg.questions.filter((x) => x.uid !== q.uid) })}
                  />
                ))}
              </AnimatePresence>
              {cfg.questions.length === 0 && (
                <EmptyState icon={<Plus className="size-5" />} title="No questions">
                  Add a Choice, Noul or Score question above.
                </EmptyState>
              )}
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="accent" size="lg" icon={<Play className="size-4" />} loading={loading} onClick={run} disabled={fanProgress !== null}>
              Run all {cfg.questions.length} in one request
            </Button>
            <Button size="lg" icon={<GitFork className="size-4" />} loading={fanProgress !== null} onClick={runFanOut} disabled={loading}>
              Batched vs separate
            </Button>
          </div>
          {fanProgress !== null && <Progress value={fanProgress} running />}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card
            title="Structured output"
            subtitle={record ? `${Object.keys(answers).length} answers from one call` : 'Every answer arrives typed and keyed by question id'}
            actions={record?.response ? <Tabs value={view} onChange={setView} tabs={[{ value: 'visual', label: 'Visual' }, { value: 'structured', label: 'JSON' }]} /> : undefined}
          >
            <AnimatePresence mode="wait">
              {loading ? (
                <Processing key="p" questions={cfg.questions.length} />
              ) : !record ? (
                <EmptyState key="e" icon={<Layers className="size-5" />} title="Ready when you are">
                  Run the preset to see four answers of three types come back from a single request.
                </EmptyState>
              ) : (
                <motion.div key={record.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-5">
                  {record.status === 'error' ? (
                    <ErrorPanel record={record} />
                  ) : (
                    <>
                      <FormatChecklist record={record} />
                      {view === 'structured' && (
                        <div className="relative">
                          <div className="absolute top-2 right-2">
                            <CopyButton text={JSON.stringify(record.response?.answers, null, 2)} />
                          </div>
                          <JsonView value={record.response?.answers} maxHeight={520} />
                        </div>
                      )}
                    </>
                  )}
                  <RunMeta record={record} />
                  <Inspector record={record} />
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        </div>
      </div>

      {record?.status === 'success' && view === 'visual' && !loading && (
        <div className="mt-6 grid gap-6 md:grid-cols-2 2xl:grid-cols-3">
          {Object.entries(answers).map(([qid, a], i) => (
            <AnswerCard key={`${record.id}-${qid}`} qid={qid} answer={a} record={record} index={i} />
          ))}
        </div>
      )}

      <AnimatePresence>{fan && <FanOutResult fan={fan} />}</AnimatePresence>

      <div className="mt-6">
        <RecentRuns suite="multi" activeId={record?.id} onPick={setRecord} summarize={(r) => `${r.label ?? 'Run'} · ${Object.keys(r.response?.answers ?? {}).length} answers`} />
      </div>
    </>
  );
}

function FormatChecklist({ record }: { record: TestRecord }) {
  const asked = Object.keys(record.request.questions);
  const got = Object.keys(record.response?.answers ?? {});
  const types = asked.every((k) => record.response?.answers[k]?.type === record.request.questions[k].type);
  const checks = [
    { ok: asked.every((k) => got.includes(k)), label: `All ${asked.length} answers present, keyed by question id` },
    { ok: types, label: 'Each answer has the type that was asked (choice / noul / score)' },
    { ok: !record.formatIssues.some((i) => /sum to/.test(i)), label: 'Probabilities sum to 1' },
    { ok: !record.formatIssues.some((i) => /outside|not an option/.test(i)), label: 'Values within range; choices are defined options' },
    { ok: Boolean(record.usage), label: 'Usage (token counts) reported' },
  ];
  return (
    <div className="grid gap-1.5 rounded-xl border border-line bg-surface-2/60 p-3.5 sm:grid-cols-2">
      {checks.map((c, i) => (
        <motion.div key={c.label} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex items-start gap-2 text-[13px]">
          {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-good-ink" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-bad-ink" />}
          <span className={c.ok ? 'text-ink-2' : 'text-bad-ink'}>{c.label}</span>
        </motion.div>
      ))}
      {record.formatIssues.length > 0 && <p className="text-xs text-bad-ink sm:col-span-2">{record.formatIssues.join('; ')}</p>}
    </div>
  );
}

function summarize(a?: Answer) {
  if (!a) return '—';
  if (a.type === 'choice') return humanize(a.choice);
  if (a.type === 'noul') return a.noul.toFixed(2);
  return a.score.toFixed(2);
}

function agree(a?: Answer, b?: Answer): boolean | null {
  if (!a || !b) return null;
  if (a.type === 'choice' && b.type === 'choice') return a.choice === b.choice;
  if (a.type === 'noul' && b.type === 'noul') return Math.abs(a.noul - b.noul) <= 0.05;
  if (a.type === 'score' && b.type === 'score') return Math.abs(a.score - b.score) <= 0.15;
  return null;
}

function FanOutResult({ fan }: { fan: FanOut }) {
  const sepCost = fan.separate.reduce((s, r) => s + (r.costUsd ?? 0), 0);
  const sepTokens = fan.separate.reduce((s, r) => s + (r.usage?.input_tokens ?? 0), 0);
  const bCost = fan.batched.costUsd ?? 0;
  const maxWall = Math.max(fan.batchedWallMs, fan.separateWallMs);
  const maxCost = Math.max(bCost, sepCost) || 1;
  const rows = [
    { label: '1 batched call', wall: fan.batchedWallMs, cost: bCost, tokens: fan.batched.usage?.input_tokens ?? 0 },
    { label: `${fan.separate.length} separate calls`, wall: fan.separateWallMs, cost: sepCost, tokens: sepTokens },
  ];
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-6">
      <Card title="Batched vs separate calls" subtitle="Same input and questions. Separate calls run one after another, as a naive integration would.">
        {[fan.batched, ...fan.separate].some((r) => r.status === 'error') && (
          <p className="mb-4 rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad-ink">
            {[fan.batched, ...fan.separate].filter((r) => r.status === 'error').length} of {fan.separate.length + 1} calls failed (
            {[...new Set([fan.batched, ...fan.separate].filter((r) => r.status === 'error').map((r) => r.error?.type))].join(', ')}). Run the comparison again for a fair result.
          </p>
        )}
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-3 gap-4">
              <Stat label="Speed-up" value={`${(fan.separateWallMs / Math.max(1, fan.batchedWallMs)).toFixed(1)}×`} sub="wall-clock time" />
              <Stat label="Cost ratio" value={bCost ? `${(sepCost / bCost).toFixed(1)}×` : '—'} sub="separate ÷ batched" />
              <Stat label="Input tokens" value={`${num(sepTokens)}`} sub={`vs ${num(rows[0].tokens)} batched`} />
            </div>
            {(['wall', 'cost'] as const).map((m) => (
              <div key={m}>
                <div className="eyebrow mb-2">{m === 'wall' ? 'Total time' : 'Total cost'}</div>
                {rows.map((r, i) => (
                  <div key={r.label} className="mb-2 grid grid-cols-[120px_1fr_90px] items-center gap-3 text-[13px]">
                    <span className="text-ink-2">{r.label}</span>
                    <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
                      <motion.div
                        className={clsx('h-full rounded-full', i === 0 ? 'bg-accent' : 'bg-ink-3/50')}
                        initial={{ width: 0 }}
                        animate={{ width: `${((m === 'wall' ? r.wall : r.cost) / (m === 'wall' ? maxWall : maxCost)) * 100}%` }}
                        transition={{ type: 'spring', stiffness: 80, damping: 18, delay: i * 0.1 }}
                      />
                    </div>
                    <span className="text-right tnum">{m === 'wall' ? ms(r.wall) : usd(r.cost)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-xs text-ink-3">
                  <th className="py-1.5 text-left font-medium">Question</th>
                  <th className="py-1.5 text-right font-medium">Batched</th>
                  <th className="py-1.5 text-right font-medium">Separate</th>
                  <th className="py-1.5 text-right font-medium">Same?</th>
                </tr>
              </thead>
              <tbody>
                {fan.separate.map((r) => {
                  const qid = Object.keys(r.request.questions)[0];
                  const a = fan.batched.response?.answers[qid];
                  const b = r.response?.answers[qid];
                  const same = agree(a, b);
                  return (
                    <tr key={r.id} className="border-t border-line">
                      <td className="py-1.5 font-mono text-xs">{qid}</td>
                      <td className="py-1.5 text-right tnum">{summarize(a)}</td>
                      <td className="py-1.5 text-right tnum">{summarize(b)}</td>
                      <td className="py-1.5 text-right">
                        {same === null ? <Badge tone="bad">error</Badge> : <Badge tone={same ? 'good' : 'warn'}>{same ? 'Yes' : 'Differs'}</Badge>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-ink-3">“Same” allows ±0.05 on Noul and ±0.15 on Score. Each separate call re-sends the state, so input tokens and cost grow with the number of questions.</p>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}
