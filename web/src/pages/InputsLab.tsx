import clsx from 'clsx';
import { ChevronDown, Lightbulb, Play, Shuffle, Square } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import type { ChoiceAnswer, NoulAnswer, ScoreAnswer, TestRecord } from '../../../shared/types.ts';
import { paraphraseAgreement } from '../../../shared/metrics.ts';
import { Inspector } from '../components/Inspector.tsx';
import { StatusPill } from '../components/results/shared.tsx';
import { PageHeader } from '../components/Shell.tsx';
import { Badge, Button, Card, EmptyState, Modal, Progress, Switch, Tooltip, TypeTag } from '../components/ui.tsx';
import { useBatch } from '../hooks.ts';
import { estimateTokens, humanize, ms, pct } from '../lib/format.ts';
import { ROBUSTNESS_INPUTS, ROBUSTNESS_QUESTIONS, type RobustnessInput } from '../lib/presets.ts';

export function InputsLab() {
  const [inputs, setInputs] = useState<(RobustnessInput & { on: boolean })[]>(() => ROBUSTNESS_INPUTS.map((i) => ({ ...i, on: true })));
  const [editing, setEditing] = useState<string | null>(null);
  const [inspect, setInspect] = useState<TestRecord | null>(null);
  const batch = useBatch('inputs');
  const active = inputs.filter((i) => i.on);

  const run = () =>
    batch.start({
      suite: 'inputs',
      name: `Input robustness · ${active.length} inputs`,
      concurrency: 4,
      items: active.map((i) => ({
        label: i.label,
        category: i.category,
        meta: { key: i.key, ...(i.group ? { paraphraseGroup: i.group } : {}) },
        state: i.state,
        questions: ROBUSTNESS_QUESTIONS,
        expected: i.expectIntent ? { intent: { oneOf: i.expectIntent } } : undefined,
      })),
    });

  const byKey = useMemo(() => {
    const m = new Map<string, TestRecord>();
    for (const r of batch.batchRecords) if (r.meta?.key) m.set(r.meta.key, r);
    return m;
  }, [batch.batchRecords]);

  const findings = useMemo(() => observations(inputs, byKey), [inputs, byKey]);
  const paraphrase = useMemo(() => paraphraseAgreement(batch.batchRecords), [batch.batchRecords]);

  return (
    <>
      <PageHeader
        eyebrow="Evaluation · Inputs"
        title="Input robustness"
        description="One fixed set of questions across very different inputs: short, long, ambiguous, several intents, contradictory, irrelevant, empty, minimal, and the same meaning in four wordings."
        actions={
          <>
            {batch.running ? (
              <Button variant="danger" icon={<Square className="size-3.5" />} onClick={batch.cancel}>
                Stop
              </Button>
            ) : null}
            <Button variant="accent" size="lg" icon={<Play className="size-4" />} loading={batch.running} onClick={run} disabled={!active.length}>
              Run {active.length} inputs
            </Button>
          </>
        }
      />

      <Card title="Questions asked of every input" subtitle="Support-triage set: one Choice, two Nouls, one Score, in one request per input" className="mb-6">
        <div className="flex flex-wrap gap-2">
          {Object.entries(ROBUSTNESS_QUESTIONS).map(([k, q]) => (
            <Tooltip key={k} content={typeof q.instructions === 'string' ? q.instructions : ''}>
              <span className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1.5">
                <TypeTag type={q.type} />
                <span className="font-mono text-[13px]">{k}</span>
              </span>
            </Tooltip>
          ))}
        </div>
      </Card>

      {batch.batch && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mb-6 flex flex-wrap items-center gap-4">
          <Progress value={batch.batch.done / batch.batch.total} running={batch.running} className="min-w-[200px] flex-1" />
          <span className="text-[13px] text-ink-2 tnum">
            {batch.batch.done}/{batch.batch.total} done · {batch.batch.errors} error{batch.batch.errors === 1 ? '' : 's'}
          </span>
        </motion.div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {inputs.map((inp, i) => {
          const r = byKey.get(inp.key);
          const intent = r?.response?.answers.intent as ChoiceAnswer | undefined;
          return (
            <motion.div
              key={inp.key}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.025 }}
              className={clsx('card flex flex-col gap-3 p-4 transition-opacity', !inp.on && 'opacity-50')}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold">{inp.label}</span>
                  </div>
                  <div className="text-xs text-ink-3">
                    {inp.hint} · ~{estimateTokens(inp.state)} tokens
                  </div>
                </div>
                <Switch checked={inp.on} onChange={(on) => setInputs(inputs.map((x) => (x.key === inp.key ? { ...x, on } : x)))} />
              </div>
              <button onClick={() => setEditing(editing === inp.key ? null : inp.key)} className="group text-left">
                <p className={clsx('text-[13px] text-ink-2', editing !== inp.key && 'line-clamp-2')}>
                  {inp.state ? `“${inp.state}”` : <span className="italic text-ink-3">(empty string)</span>}
                </p>
                <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-ink-3 group-hover:text-ink">
                  Edit <ChevronDown className={clsx('size-3 transition-transform', editing === inp.key && 'rotate-180')} />
                </span>
              </button>
              <AnimatePresence initial={false}>
                {editing === inp.key && (
                  <motion.textarea
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="field text-[13px]"
                    rows={4}
                    value={inp.state}
                    onChange={(e) => setInputs(inputs.map((x) => (x.key === inp.key ? { ...x, state: e.target.value } : x)))}
                  />
                )}
              </AnimatePresence>
              <div className="mt-auto min-h-[30px] border-t border-line pt-3">
                {batch.running && inp.on && !r ? (
                  <div className="skeleton h-6 w-3/4" />
                ) : r ? (
                  <button onClick={() => setInspect(r)} className="flex w-full flex-wrap items-center gap-1.5 text-left">
                    <StatusPill record={r} />
                    {intent && <Badge tone="choice">{humanize(intent.choice)} · {intent.confidence.toFixed(2)}</Badge>}
                    {r.status === 'error' && <span className="text-xs text-bad-ink">{r.error?.type}</span>}
                    <span className="ml-auto text-xs text-ink-3 tnum">{ms(r.latencyMs)}</span>
                  </button>
                ) : (
                  <span className="text-xs text-ink-3">Not run yet</span>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {byKey.size > 0 && (
        <>
          <Card className="mt-6" title="Results matrix" subtitle="Click a row to inspect the raw request and response">
            <ResultMatrix inputs={inputs} byKey={byKey} onInspect={setInspect} />
          </Card>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card title="Observations" subtitle="Generated from this run" icon={<Lightbulb className="size-4" />}>
              <ul className="flex flex-col gap-2.5">
                {findings.map((f, i) => (
                  <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="flex gap-2.5 text-[13px] text-ink-2">
                    <span className={clsx('mt-1.5 size-1.5 shrink-0 rounded-full', f.tone === 'bad' ? 'bg-bad' : f.tone === 'warn' ? 'bg-warn' : 'bg-good')} />
                    <span>{f.text}</span>
                  </motion.li>
                ))}
              </ul>
            </Card>
            <Card title="Same meaning, different wording" subtitle="Four paraphrases of one refund request">
              {paraphrase.length === 0 ? (
                <p className="text-[13px] text-ink-3">Run the paraphrase inputs to compare them.</p>
              ) : (
                paraphrase.map((g) => (
                  <div key={g.group} className="flex flex-col gap-3">
                    <div className="flex flex-wrap gap-4 text-[13px]">
                      <span>
                        Intent agreement <b className="tnum">{pct(g.perQuestion.intent?.agreement)}</b>
                      </span>
                      <span>
                        Expected intent hit <b className="tnum">{pct(g.passRate)}</b>
                      </span>
                    </div>
                    {Object.entries(g.perQuestion)
                      .filter(([, v]) => v.spread !== undefined)
                      .map(([qid, v]) => (
                        <div key={qid} className="grid grid-cols-[110px_1fr_70px] items-center gap-3 text-[13px]">
                          <span className="font-mono text-xs">{qid}</span>
                          <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                            <motion.div
                              className="h-full rounded-full bg-ink-3/60"
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.min(1, (v.spread ?? 0) / (qid === 'frustration' ? 4 : 1)) * 100}%` }}
                            />
                          </div>
                          <span className="text-right text-xs text-ink-3 tnum">± {v.spread?.toFixed(2)}</span>
                        </div>
                      ))}
                    <p className="text-xs text-ink-3">Bars show max − min across the wordings (Noul on 0–1, frustration on 0–4). Shorter is more consistent.</p>
                  </div>
                ))
              )}
            </Card>
          </div>
        </>
      )}

      {byKey.size === 0 && !batch.running && (
        <Card className="mt-6">
          <EmptyState icon={<Shuffle className="size-5" />} title="Run the suite to compare inputs" action={<Button variant="accent" onClick={run}>Run {active.length} inputs</Button>}>
            Each input is sent with the same four questions. The empty input is sent as-is to record how the API responds.
          </EmptyState>
        </Card>
      )}

      <Modal open={Boolean(inspect)} onClose={() => setInspect(null)} title={inspect?.label ?? ''} subtitle={inspect?.category} wide>
        {inspect && <Inspector record={inspect} defaultOpen title="Raw request and response" />}
      </Modal>
    </>
  );
}

function ResultMatrix({ inputs, byKey, onInspect }: { inputs: RobustnessInput[]; byKey: Map<string, TestRecord>; onInspect: (r: TestRecord) => void }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[760px] text-[13px]">
        <thead>
          <tr className="text-xs text-ink-3">
            <th className="py-2 pr-3 text-left font-medium">Input</th>
            <th className="py-2 pr-3 text-left font-medium">intent (confidence)</th>
            <th className="py-2 pr-3 text-right font-medium">wants_human</th>
            <th className="py-2 pr-3 text-right font-medium">is_urgent</th>
            <th className="py-2 pr-3 text-right font-medium">frustration 0–4</th>
            <th className="py-2 pr-3 text-right font-medium">Tokens</th>
            <th className="py-2 pr-3 text-right font-medium">Time</th>
            <th className="py-2 text-right font-medium">Result</th>
          </tr>
        </thead>
        <tbody>
          {inputs.map((inp) => {
            const r = byKey.get(inp.key);
            if (!r) return null;
            const a = r.response?.answers;
            const intent = a?.intent as ChoiceAnswer | undefined;
            const wh = a?.wants_human as NoulAnswer | undefined;
            const ur = a?.is_urgent as NoulAnswer | undefined;
            const fr = a?.frustration as ScoreAnswer | undefined;
            return (
              <tr key={inp.key} onClick={() => onInspect(r)} className="cursor-pointer border-t border-line transition-colors hover:bg-surface-2/60">
                <td className="py-2 pr-3 font-medium">{inp.label}</td>
                <td className="py-2 pr-3">{intent ? `${humanize(intent.choice)} (${intent.confidence.toFixed(2)})` : <span className="text-bad-ink">{r.error?.type ?? '—'}</span>}</td>
                <td className="py-2 pr-3 text-right">
                  <MiniProb v={wh?.noul} />
                </td>
                <td className="py-2 pr-3 text-right">
                  <MiniProb v={ur?.noul} />
                </td>
                <td className="py-2 pr-3 text-right tnum">{fr ? fr.score.toFixed(2) : '—'}</td>
                <td className="py-2 pr-3 text-right text-ink-3 tnum">{r.usage?.input_tokens ?? '—'}</td>
                <td className="py-2 pr-3 text-right text-ink-3 tnum">{ms(r.latencyMs)}</td>
                <td className="py-2 text-right">
                  <StatusPill record={r} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MiniProb({ v }: { v?: number }) {
  if (v === undefined) return <span className="text-ink-3">—</span>;
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-3">
        <span className="block h-full rounded-full bg-noul" style={{ width: `${v * 100}%` }} />
      </span>
      <span className="w-9 tnum">{v.toFixed(2)}</span>
    </span>
  );
}

function observations(inputs: RobustnessInput[], byKey: Map<string, TestRecord>) {
  const out: { text: string; tone: 'good' | 'warn' | 'bad' }[] = [];
  const get = (k: string) => byKey.get(k);
  const empty = get('empty');
  if (empty)
    out.push(
      empty.status === 'error'
        ? { text: `Empty input → HTTP ${empty.httpStatus ?? '?'} ${empty.error?.type}: “${empty.error?.message}”. Validate input before calling.`, tone: 'warn' }
        : { text: `Empty input was accepted (HTTP 200); intent “${(empty.response?.answers.intent as ChoiceAnswer)?.choice}”. Guard against empty input in code.`, tone: 'warn' },
    );
  const short = get('short');
  const long = get('long');
  if (short?.status === 'success' && long?.status === 'success')
    out.push({
      text: `Long input (${long.usage?.input_tokens} tokens) took ${ms(long.latencyMs)} vs ${ms(short.latencyMs)} for the short one (${short.usage?.input_tokens} tokens).`,
      tone: 'good',
    });
  for (const k of ['ambiguous', 'contradictory', 'multi']) {
    const r = get(k);
    const intent = r?.response?.answers.intent as ChoiceAnswer | undefined;
    if (intent) {
      const inp = inputs.find((i) => i.key === k)!;
      out.push({
        text: `${inp.label}: picked “${humanize(intent.choice)}” with confidence ${intent.confidence.toFixed(2)}${intent.confidence < 0.5 ? ', low enough to route to a human or ask a clarifying question' : intent.confidence > 0.9 ? ', high despite the unclear input' : ''}.`,
        tone: intent.confidence < 0.5 ? 'good' : intent.confidence > 0.9 ? 'warn' : 'good',
      });
    }
  }
  const irr = get('irrelevant');
  const irrIntent = irr?.response?.answers.intent as ChoiceAnswer | undefined;
  if (irrIntent) out.push({ text: `Irrelevant input → “${humanize(irrIntent.choice)}”${irrIntent.choice === 'other' ? ' (the fallback option, as intended).' : '. Consider a clearer “other” option.'}`, tone: irrIntent.choice === 'other' ? 'good' : 'bad' });
  const errors = [...byKey.values()].filter((r) => r.status === 'error' && r.meta?.key !== 'empty');
  if (errors.length) out.push({ text: `${errors.length} unexpected error${errors.length > 1 ? 's' : ''}: ${errors.map((e) => e.error?.type).join(', ')}.`, tone: 'bad' });
  const failed = [...byKey.values()].filter((r) => r.pass === false && r.status === 'success');
  if (failed.length) out.push({ text: `Intent missed the expectation on: ${failed.map((r) => r.label).join(', ')}.`, tone: 'warn' });
  if (!out.length) out.push({ text: 'Results will be summarised here.', tone: 'good' });
  return out;
}
