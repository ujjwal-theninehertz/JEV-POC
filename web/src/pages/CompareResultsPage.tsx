import clsx from 'clsx';
import { AlertTriangle, ArrowLeft, Bot, CheckCircle2, MessageSquareQuote, Minus, RotateCcw, Scale, Sparkles, X, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import type { Answer, Question, QuestionType, TestRecord } from '../../../shared/types.ts';
import { Inspector } from '../components/Inspector.tsx';
import { ErrorPanel, StatusPill } from '../components/results/shared.tsx';
import { PageHeader } from '../components/Shell.tsx';
import { Badge, Button, EmptyState } from '../components/ui.tsx';
import { agree, JEV_COLOR, LLM_COLOR, useCompareStore } from '../lib/compareStore.ts';
import { type Dim, idsFor, PALETTE, textTone, tint, TYPE_LABEL } from '../lib/dims.ts';
import { humanize, num, pct, usd } from '../lib/format.ts';
import { navigate } from '../lib/router.ts';

export function CompareResultsPage() {
  const cfg = useCompareStore((s) => s.cfg);
  const run = useCompareStore((s) => s.run);
  const loading = useCompareStore((s) => s.loading);
  const runCompare = useCompareStore((s) => s.runCompare);
  const message = cfg.message.trim();

  return (
    <>
      <PageHeader
        eyebrow="Jev vs GPT"
        title="Comparison results"
        description={message ? `“${message.length > 140 ? `${message.slice(0, 139)}…` : message}”` : undefined}
        actions={
          <>
            <Button icon={<ArrowLeft className="size-4" />} onClick={() => navigate('compare')}>
              Edit setup
            </Button>
            <Button variant="accent" icon={<Sparkles className="size-4" />} loading={loading} onClick={runCompare} disabled={!message || !cfg.dims.length}>
              Run again
            </Button>
          </>
        }
      />

      {loading ? (
        <LoadingResults dims={cfg.dims} ids={idsFor(cfg.dims)} />
      ) : run ? (
        <Results run={run} />
      ) : (
        <EmptyState
          icon={<Scale className="size-5" />}
          title="No comparison yet"
          action={
            <Button variant="accent" icon={<RotateCcw className="size-4" />} onClick={() => navigate('compare')}>
              Set up a comparison
            </Button>
          }
        >
          Go to the setup page, write a message and define a few questions, then compare Jev against the LLM.
        </EmptyState>
      )}
    </>
  );
}

/* ---------------- Loading ---------------- */

function LoadingResults({ dims, ids }: { dims: Dim[]; ids: string[] }) {
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <p className="mb-4 text-[13px] text-ink-3">
        All {dims.length} questions are sent to Jev and to the LLM in one request each, at the same time. Jev usually answers in well under a second; a reasoning LLM can take several seconds — that gap is part of the result.
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
        {dims.map((d, i) => (
          <div key={d.uid} className="card relative overflow-hidden p-4">
            <div className="h-1 rounded-full" style={{ background: PALETTE[d.color] }} />
            <div className="mt-3 text-[15px] font-bold">{d.title}</div>
            <div className="font-mono text-[11px] text-ink-3">{ids[i]}</div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <motion.div className="h-14 rounded-lg" style={{ background: tint(JEV_COLOR, 18) }} animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.1, delay: i * 0.1 }} />
              <motion.div className="h-14 rounded-lg" style={{ background: tint(LLM_COLOR, 18) }} animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.1, delay: i * 0.1 + 0.3 }} />
            </div>
          </div>
        ))}
      </div>
    </motion.section>
  );
}

/* ---------------- Results ---------------- */

interface RunSnapshot {
  jev: TestRecord;
  llm: TestRecord;
  dims: { id: string; title: string; color: string; type: QuestionType }[];
}

function Results({ run }: { run: RunSnapshot }) {
  const { jev, llm } = run;
  const bothOk = jev.status === 'success' && llm.status === 'success';
  const matches = bothOk ? run.dims.map((d) => agree(jev.response?.answers[d.id], llm.response?.answers[d.id])).filter((m): m is boolean => m !== null) : [];
  const matchRate = matches.length ? matches.filter(Boolean).length / matches.length : null;

  return (
    <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-6">
      <MetricsTable jev={jev} llm={llm} matchRate={matchRate} totalQuestions={run.dims.length} />

      <p className="-mt-2 text-xs text-ink-3">
        All {run.dims.length} questions above were sent to Jev and to the LLM together, one request per model — the totals above cover the whole batch, not one question each.
      </p>

      {run.dims.map((d, i) => {
        const question = jev.request.questions[d.id] ?? llm.request.questions[d.id];
        const jevAnswer = jev.response?.answers[d.id];
        const llmAnswer = llm.response?.answers[d.id];
        const match = agree(jevAnswer, llmAnswer);
        return (
          <motion.div key={d.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 * i }} className="overflow-hidden rounded-2xl border border-line">
            {/* Shared recap: identical for both sides, shown once */}
            <div className="relative overflow-hidden p-4" style={{ background: tint(d.color, 10) }}>
              <div className="pointer-events-none absolute inset-y-0 left-0 w-1.5" style={{ background: d.color }} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex size-6 items-center justify-center rounded-md text-[11px] font-bold text-white" style={{ background: d.color }}>
                    {i + 1}
                  </span>
                  <span className="text-[16px] font-bold">{d.title}</span>
                  <Badge tone={d.type}>{TYPE_LABEL[d.type]}</Badge>
                  <span className="font-mono text-[11px] text-ink-3">{d.id}</span>
                </div>
                {match !== null && (
                  <Badge tone={match ? 'good' : 'bad'} icon={match ? <CheckCircle2 className="size-3.5" /> : <X className="size-3.5" />}>
                    {match ? 'Models agree' : 'Models disagree'}
                  </Badge>
                )}
              </div>
              <p className="mt-2 text-[15px] font-semibold text-ink">
                {question ? (typeof question.instructions === 'string' ? question.instructions : JSON.stringify(question.instructions)) : '—'}
              </p>
              {question && <QuestionRecap question={question} color={d.color} />}
            </div>

            {/* Side by side */}
            <div className="grid divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              <EngineColumn label="Jev" icon={<Zap className="size-4" />} color={JEV_COLOR} record={jev} answer={jevAnswer} />
              <EngineColumn label={llm.model ?? llm.request.model} icon={<Bot className="size-4" />} color={LLM_COLOR} record={llm} answer={llmAnswer} reason={llm.llmReasons?.[d.id]} isLlm />
            </div>
          </motion.div>
        );
      })}

      <div className="grid gap-4 sm:grid-cols-2">
        <Inspector record={jev} title="Jev · raw request / response" />
        <Inspector record={llm} title={`${llm.model ?? llm.request.model} · raw request / response`} />
      </div>
    </motion.section>
  );
}

function QuestionRecap({ question, color }: { question: Question; color: string }) {
  if (question.type === 'choice')
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {Object.keys(question.criteria).map((k) => (
          <span key={k} className="rounded-full border px-2 py-0.5 text-[11px] font-medium" style={{ borderColor: tint(color, 35), background: tint(color, 14) }}>
            {humanize(k)}
          </span>
        ))}
      </div>
    );
  if (question.type === 'score')
    return (
      <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-ink-2">
        {question.criteria.map((lvl, i) => (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <Minus className="size-3 text-ink-3" />}
            <span className="rounded-full border px-2 py-0.5 font-medium" style={{ borderColor: tint(color, 35), background: tint(color, 14) }}>
              {i}: {typeof lvl === 'string' ? lvl : JSON.stringify(lvl)}
            </span>
          </span>
        ))}
      </div>
    );
  return question.criteria ? (
    <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-ink-2">
      {question.criteria.true && <span>Yes: {String(question.criteria.true)}</span>}
      {question.criteria.false && <span>No: {String(question.criteria.false)}</span>}
    </div>
  ) : null;
}

/** The answer in one bold line — no per-option/per-level probability breakdown. */
function verdictText(a: Answer): string {
  if (a.type === 'choice') return humanize(a.choice);
  if (a.type === 'noul') return `${a.noul >= 0.5 ? 'Yes' : 'No'} · ${Math.round(a.noul * 100)}%`;
  return `${a.legend[String(Math.round(a.score))] ?? a.score.toFixed(1)} (${a.score.toFixed(1)}/${Object.keys(a.legend).length - 1})`;
}

/** The top 3 options/levels by probability, as a plain label + number — no bar, no per-option graph. Noul has only one number, already shown in the verdict, so it returns nothing. */
function topEntries(a: Answer): { label: string; value: number }[] {
  if (a.type === 'choice') {
    return Object.entries(a.probabilities)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 3)
      .map(([k, v]) => ({ label: humanize(k), value: v }));
  }
  if (a.type === 'score') {
    return Object.entries(a.probabilities)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 3)
      .map(([k, v]) => ({ label: a.legend[k] ?? k, value: v }));
  }
  return [];
}

function EngineColumn({
  label,
  icon,
  color,
  record,
  answer,
  reason,
  isLlm,
}: {
  label: string;
  icon: ReactNode;
  color: string;
  record: TestRecord;
  answer?: Answer;
  reason?: string;
  isLlm?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: textTone(color) }}>
          {icon} {label}
        </span>
        <StatusPill record={record} />
      </div>
      {record.status === 'error' ? (
        <ErrorPanel record={record} />
      ) : answer ? (
        <div>
          <div className="text-[28px] leading-tight font-extrabold tracking-[-0.01em] break-words" style={{ color: textTone(color) }}>
            {verdictText(answer)}
          </div>
          {answer.type !== 'noul' && <div className="mt-1 text-[13px] font-semibold text-ink-2">confidence {answer.confidence.toFixed(2)}</div>}
          {answer.type !== 'noul' && (
            <div className="mt-3">
              <div className="eyebrow mb-1">Top 3</div>
              <ul className="flex flex-col gap-1">
                {topEntries(answer).map((e, i) => (
                  <li key={e.label} className="flex items-center gap-2 text-[13px]">
                    <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[10px] font-bold text-ink-3">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink">{e.label}</span>
                    <span className="shrink-0 font-bold tnum" style={{ color: textTone(color) }}>
                      {Math.round(e.value * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {isLlm && (
            <>
              {reason ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-surface-2/60 p-3">
                  <MessageSquareQuote className="mt-0.5 size-4 shrink-0 text-ink-3" />
                  <p className="text-[14px] leading-snug font-medium text-ink-2 italic">“{reason}”</p>
                </div>
              ) : (
                <p className="mt-3 text-[13px] text-ink-3">The model gave no text explanation for this answer.</p>
              )}
              <p className="mt-2 flex items-start gap-1.5 text-[11px] text-ink-3">
                <AlertTriangle className="mt-0.5 size-3 shrink-0" /> Confidence here is the model's own self-reported number — not calibrated like Jev's.
              </p>
            </>
          )}
        </div>
      ) : (
        <p className="text-[13px] text-ink-3">No answer for this question.</p>
      )}
    </div>
  );
}

/* ---------------- Metrics table (replaces the old summary cards) ---------------- */

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(2)} s`;
}

function MetricsTable({ jev, llm, matchRate, totalQuestions }: { jev: TestRecord; llm: TestRecord; matchRate: number | null; totalQuestions: number }) {
  const bothOk = jev.status === 'success' && llm.status === 'success';
  const jevIn = jev.usage?.input_tokens ?? 0;
  const jevOut = jev.usage?.output_tokens ?? 0;
  const llmIn = llm.usage?.input_tokens ?? 0;
  const llmOut = llm.usage?.output_tokens ?? 0;

  const rows: { label: string; jev: ReactNode; llm: ReactNode }[] = [
    { label: 'Model', jev: jev.model ?? jev.request.model, llm: llm.model ?? llm.request.model },
    { label: 'Input tokens', jev: num(jevIn), llm: num(llmIn) },
    { label: 'Output tokens', jev: num(jevOut), llm: llm.reasoningTokens ? `${num(llmOut)} (incl. ${num(llm.reasoningTokens)} reasoning)` : num(llmOut) },
    { label: 'Total tokens', jev: num(jevIn + jevOut), llm: num(llmIn + llmOut) },
    { label: 'Cost', jev: usd(jev.costUsd), llm: usd(llm.costUsd) },
    { label: 'Response time', jev: seconds(jev.latencyMs), llm: seconds(llm.latencyMs) },
  ];

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <span className="eyebrow">Jev vs GPT · same request, both models</span>
        {matchRate !== null && (
          <Badge tone={matchRate === 1 ? 'good' : matchRate >= 0.5 ? 'warn' : 'bad'} icon={<CheckCircle2 className="size-3.5" />}>
            {Math.round(matchRate * totalQuestions)} of {totalQuestions} answers match ({pct(matchRate, 0)})
          </Badge>
        )}
      </div>
      {!bothOk && (
        <p className="px-5 pt-3 text-[13px] text-ink-2">One side failed — see its panel below for the error. The numbers below still show what each side used.</p>
      )}
      <table className="w-full text-[14px]">
        <thead>
          <tr className="text-xs text-ink-3">
            <th className="px-5 py-2 text-left font-medium">Metric</th>
            <th className="px-5 py-2 text-left font-medium" style={{ color: textTone(JEV_COLOR) }}>
              Jev
            </th>
            <th className="px-5 py-2 text-left font-medium" style={{ color: textTone(LLM_COLOR) }}>
              LLM
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-line">
              <td className="px-5 py-2.5 text-ink-2">{r.label}</td>
              <td className={clsx('px-5 py-2.5 font-semibold tnum', r.label === 'Model' && 'font-mono text-[13px]')} style={{ color: textTone(JEV_COLOR) }}>
                {r.jev}
              </td>
              <td className={clsx('px-5 py-2.5 font-semibold tnum', r.label === 'Model' && 'font-mono text-[13px]')} style={{ color: textTone(LLM_COLOR) }}>
                {r.llm}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
