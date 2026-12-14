import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  Clock,
  Coins,
  Copy,
  Cpu,
  Hash,
  ListChecks,
  Maximize2,
  Plus,
  RotateCcw,
  ScanSearch,
  SlidersHorizontal,
  Sparkles,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import type { Answer, ChoiceAnswer, NoulAnswer, Question, QuestionType, Questions, ScoreAnswer, TestRecord } from '../../../shared/types.ts';
import { Inspector } from '../components/Inspector.tsx';
import { SavedConfigs } from '../components/LabParts.tsx';
import { ErrorPanel } from '../components/results/shared.tsx';
import { CountUp, Kbd, Modal, Tooltip } from '../components/ui.tsx';
import { useRunner } from '../hooks.ts';
import { estimateTokens, humanize, ms, num, usd } from '../lib/format.ts';

/* ---------------- Model ---------------- */

/** One intent question. `options` doubles as Choice options and Score levels, so switching type keeps them. */
interface Dim {
  uid: string;
  title: string;
  type: QuestionType;
  instructions: string;
  options: string[];
  yes: string;
  no: string;
  color: number;
}

interface Config {
  message: string;
  dims: Dim[];
}

/** Distinct hue per question, readable on light and dark surfaces. */
const PALETTE = ['#8b5cf6', '#06b6d4', '#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#d946ef', '#f97316', '#84cc16', '#14b8a6'];

const TYPE_META: Record<QuestionType, { label: string; icon: typeof ListChecks; hint: string }> = {
  choice: { label: 'Choice', icon: ListChecks, hint: 'Pick one option from a list' },
  score: { label: 'Score', icon: SlidersHorizontal, hint: 'Rate on ordered levels, lowest first' },
  noul: { label: 'Noul', icon: ToggleRight, hint: 'Yes/no, returns the probability of yes' },
};

const uid = () => Math.random().toString(36).slice(2, 10);

const PRESET: Config = {
  message: 'I urgently need to purchase a laptop for $500. I\'m really stressed because I need it as soon as possible for an important presentation tomorrow.',
  dims: [
    {
          uid: uid(),
          title: 'Urgency',
          type: 'noul',
          instructions: "Is the customer's request urgent?",
          options: [],
          yes: 'The customer says it is urgent or needs it quickly',
          no: 'No time pressure is expressed',
          color: 0,
        },
        {
          uid: uid(),
          title: 'Primary intent',
          type: 'choice',
          instructions: 'What is the primary intent of the customer?',
          options: ['purchase', 'product_information', 'price_inquiry', 'product_recommendation', 'availability', 'delivery', 'return', 'refund', 'cancellation', 'technical_support'],
          yes: '',
          no: '',
          color: 1,
        },
        {
          uid: uid(),
          title: 'Product category',
          type: 'choice',
          instructions: 'Which category does the product belong to?',
          options: ['Mechanical', 'Electrical', 'Civil', 'Electronics', 'Automotive', 'Healthcare', 'Finance', 'Education', 'Construction'],
          yes: '',
          no: '',
          color: 2,
        },
        {
          uid: uid(),
          title: 'Customer Sentiment',
          type: 'choice',
          instructions: 'What overall sentiment does the customer express in this message?',
          options: ["Positive", "Negative", "Neutral", "Frustrated", "Angry", "Worried", "Sad", "Excited", "Confused", "Mixed"],
          yes: '',
          no: '',
          color: 3,
        },
        {
          uid: uid(),
          title: 'Product',
          type: 'choice',
          instructions: 'Which product is the customer talking about?',
          options: [
            'laptop', 'mobile_phone', 'tablet', 'desktop_pc', 'monitor', 'keyboard', 'mouse', 'headphones', 'earbuds',
            'smartwatch', 'ssd', 'hdd', 'RAM', 'graphics_card', 'processor', 'motherboard', 'printer', 'router', 'camera',
            'tv', 'other',
          ],
          yes: '',
          no: '',
          color: 4,
        },
        {
          uid: uid(),
          title: 'Currency',
          type: 'choice',
          instructions: 'Which currency is the price mentioned in?',
          options: ['USD — US Dollar', 'INR — Indian Rupee', 'EUR — Euro', 'GBP — British Pound', 'AED — UAE Dirham', 'CAD — Canadian Dollar', 'AUD — Australian Dollar',],
          yes: '',
          no: '',
          color: 5,
        },
  ],
};

const EXAMPLES = [
  'I want to purchase a laptop that is $500 and it is urgent.',
  'My brake pads order still has not arrived and I need my car for work tomorrow.',
  'Can you recommend a good stethoscope under $100 for nursing school?',
  'Please cancel my cement order, the price is far too high.',
  'How do I reset the WiFi router I bought last week? It keeps dropping.',
];

const slug = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** Question ids from titles, made unique. */
function idsFor(dims: Dim[]): string[] {
  const used = new Set<string>();
  return dims.map((d, i) => {
    const base = slug(d.title) || `question_${i + 1}`;
    let id = base;
    let n = 2;
    while (used.has(id)) id = `${base}_${n++}`;
    used.add(id);
    return id;
  });
}

function problemsOf(d: Dim): string[] {
  const out: string[] = [];
  if (!d.title.trim()) out.push('Add a title.');
  if (!d.instructions.trim()) out.push('Add an instruction.');
  if (d.type === 'choice' && d.options.length < 2) out.push('A Choice needs at least 2 options.');
  if (d.type === 'choice' && new Set(d.options.map((o) => o.toLowerCase())).size !== d.options.length) out.push('Options must be unique.');
  if (d.type === 'score' && d.options.length < 2) out.push('A Score needs at least 2 levels.');
  if (d.type === 'score' && d.options.length > 10) out.push('A Score allows at most 10 levels.');
  return out;
}

function toQuestion(d: Dim): Question {
  if (d.type === 'choice') return { type: 'choice', instructions: d.instructions.trim(), criteria: Object.fromEntries(d.options.map((o) => [o, null])) };
  if (d.type === 'score') return { type: 'score', instructions: d.instructions.trim(), criteria: d.options };
  const criteria: { true?: string; false?: string } = {};
  if (d.yes.trim()) criteria.true = d.yes.trim();
  if (d.no.trim()) criteria.false = d.no.trim();
  return Object.keys(criteria).length ? { type: 'noul', instructions: d.instructions.trim(), criteria } : { type: 'noul', instructions: d.instructions.trim() };
}

const tint = (c: string, pct: number) => `color-mix(in srgb, ${c} ${pct}%, var(--surface))`;
/** A question's hue mixed toward the ink colour, so large text stays readable in both themes. */
const textTone = (c: string) => `color-mix(in srgb, ${c} 72%, var(--ink))`;

/* ---------------- Page ---------------- */

interface RunSnapshot {
  record: TestRecord;
  dims: { id: string; title: string; color: string; type: QuestionType }[];
}

export function IntentLab() {
  const [cfg, setCfg] = useState<Config>(() => structuredClone(PRESET));
  const { exec, loading } = useRunner();
  const [run, setRun] = useState<RunSnapshot | null>(null);
  const [resultsOpen, setResultsOpen] = useState(false);

  const ids = idsFor(cfg.dims);
  const problems = cfg.dims.map(problemsOf);
  const badCount = problems.filter((p) => p.length).length;
  const messageEmpty = !cfg.message.trim();
  const canRun = !loading && !messageEmpty && cfg.dims.length > 0 && badCount === 0;

  const setDim = (u: string, patch: Partial<Dim>) => setCfg((c) => ({ ...c, dims: c.dims.map((d) => (d.uid === u ? { ...d, ...patch } : d)) }));
  const removeDim = (u: string) => setCfg((c) => ({ ...c, dims: c.dims.filter((d) => d.uid !== u) }));
  const addDim = (type: QuestionType) =>
    setCfg((c) => {
      const used = new Set(c.dims.map((d) => d.color));
      const color = PALETTE.findIndex((_, i) => !used.has(i));
      const base = {
        choice: { title: 'New choice', instructions: 'Which option fits the message best?', options: ['option_a', 'option_b', 'other'] },
        score: { title: 'New score', instructions: 'How strongly does the message show this?', options: ['Low', 'Medium', 'High'] },
        noul: { title: 'New yes/no', instructions: 'Is this true for the message?', options: [] },
      }[type];
      return { ...c, dims: [...c.dims, { uid: uid(), type, yes: '', no: '', color: color === -1 ? c.dims.length % PALETTE.length : color, ...base }] };
    });
  const duplicateDim = (d: Dim) =>
    setCfg((c) => {
      const i = c.dims.findIndex((x) => x.uid === d.uid);
      const copy = { ...d, uid: uid(), title: `${d.title} copy`, options: [...d.options], color: (d.color + 5) % PALETTE.length };
      return { ...c, dims: [...c.dims.slice(0, i + 1), copy, ...c.dims.slice(i + 1)] };
    });

  const analyze = async () => {
    if (!canRun) return;
    const questions: Questions = Object.fromEntries(cfg.dims.map((d, i) => [ids[i], toQuestion(d)]));
    const snapshot = cfg.dims.map((d, i) => ({ id: ids[i], title: d.title, color: PALETTE[d.color], type: d.type }));
    setResultsOpen(true); // open right away so the loading animation shows while Jev answers
    const record = await exec({ suite: 'intent', label: `Intent · ${cfg.message.slice(0, 48)}${cfg.message.length > 48 ? '…' : ''}`, state: cfg.message.trim(), questions });
    if (record) setRun({ record, dims: snapshot });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        analyze();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      {/* ---------- Hero ---------- */}
      <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="aurora relative mb-6 overflow-hidden rounded-3xl p-6 text-white shadow-pop sm:p-8">
        <div className="aurora-glow pointer-events-none absolute inset-0" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-xs font-medium backdrop-blur">
              <ScanSearch className="size-3.5" /> Intent analyzer
            </div>
            <h1 className="text-[32px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">
              Understand what a customer{' '}
              <span className="bg-[linear-gradient(90deg,#f0abfc,#67e8f9,#fcd34d)] bg-clip-text text-transparent">really wants</span>
            </h1>
            <p className="mt-2 text-[15px] leading-relaxed text-white/75">
              Write a message, define the intent questions you care about, and Jev answers all of them in one request. Every question, instruction and option is yours to change.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['choice', 'score', 'noul'] as const).map((t, i) => {
              const M = TYPE_META[t];
              return (
                <motion.div
                  key={t}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 + i * 0.08 }}
                  className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/8 px-3 py-2 backdrop-blur-md"
                >
                  <M.icon className="size-4 text-white/80" />
                  <div>
                    <div className="text-[13px] font-semibold">{M.label}</div>
                    <div className="text-[11px] text-white/60">{M.hint}</div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </motion.section>

      {/* ---------- Message ---------- */}
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="card relative mb-6 overflow-hidden p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">Customer message</h2>
            <p className="text-[13px] text-ink-3">The text Jev analyses. Try an example or write your own.</p>
          </div>
          <div className="flex items-center gap-2">
            <SavedConfigs<Config> lab="intent" current={() => cfg} onLoad={(c) => setCfg(structuredClone(c))} />
            <button
              onClick={() => setCfg(structuredClone(PRESET))}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <RotateCcw className="size-3.5" /> Reset
            </button>
          </div>
        </div>
        <div className="group relative rounded-2xl bg-[linear-gradient(120deg,#8b5cf6,#06b6d4,#f43f5e,#f59e0b)] p-[1.5px] transition-shadow focus-within:shadow-[0_0_0_4px_rgba(139,92,246,0.15)]">
          <div className="relative overflow-hidden rounded-[15px] bg-surface">
            <textarea
              value={cfg.message}
              onChange={(e) => setCfg({ ...cfg, message: e.target.value })}
              rows={3}
              placeholder="e.g. I urgently need to purchase a laptop for $500. I\'m really stressed because I need it as soon as possible for an important presentation tomorrow."
              aria-label="Customer message"
              aria-invalid={messageEmpty}
              className="block w-full resize-none bg-transparent px-5 py-4 text-[17px] leading-relaxed outline-none placeholder:text-ink-3"
            />
            {loading && <div className="sweep" />}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-3">Examples</span>
          {EXAMPLES.map((ex, i) => (
            <motion.button
              key={ex}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setCfg({ ...cfg, message: ex })}
              className={clsx(
                'max-w-[260px] truncate rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                cfg.message === ex ? 'border-transparent text-white' : 'border-line bg-surface text-ink-2 hover:text-ink',
              )}
              style={cfg.message === ex ? { background: PALETTE[i % PALETTE.length] } : undefined}
            >
              {ex}
            </motion.button>
          ))}
          <span className="ml-auto text-xs text-ink-3 tnum">~{estimateTokens(cfg.message)} tokens</span>
        </div>
      </motion.section>

      {/* ---------- Questions ---------- */}
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.01em]">Intent questions</h2>
          <p className="text-[13px] text-ink-3">Edit any title, type, instruction or option. Ids are made from the titles.</p>
        </div>
        <span className="text-xs text-ink-3">{cfg.dims.length} question{cfg.dims.length === 1 ? '' : 's'} · answered in 1 request</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        <AnimatePresence initial={false}>
          {cfg.dims.map((d, i) => (
            <DimCard
              key={d.uid}
              dim={d}
              id={ids[i]}
              index={i}
              problems={problems[i]}
              onChange={(patch) => setDim(d.uid, patch)}
              onRemove={() => removeDim(d.uid)}
              onDuplicate={() => duplicateDim(d)}
            />
          ))}
        </AnimatePresence>
        <motion.div layout className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line-strong p-5 text-center">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#8b5cf6,#06b6d4)] text-white shadow-soft">
            <Plus className="size-5" />
          </div>
          <div className="text-[14px] font-semibold">Add a question</div>
          <div className="flex flex-wrap justify-center gap-2">
            {(['choice', 'score', 'noul'] as const).map((t) => {
              const M = TYPE_META[t];
              return (
                <button
                  key={t}
                  onClick={() => addDim(t)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-ink-2 shadow-soft transition-all hover:-translate-y-0.5 hover:text-ink"
                >
                  <M.icon className="size-3.5" /> {M.label}
                </button>
              );
            })}
          </div>
        </motion.div>
      </div>

      {/* ---------- Sticky action bar ---------- */}
      <div className="sticky bottom-4 z-20 mt-6">
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface/85 p-3 shadow-pop backdrop-blur-xl">
          <div className="flex min-w-0 flex-1 items-center gap-2 pl-1">
            <div className="flex -space-x-1.5">
              {cfg.dims.slice(0, 8).map((d) => (
                <span key={d.uid} className="size-4 rounded-full border-2 border-surface" style={{ background: PALETTE[d.color] }} />
              ))}
            </div>
            <span className="truncate text-[13px]">
              {messageEmpty ? (
                <span className="text-bad-ink">Write a customer message first.</span>
              ) : badCount ? (
                <span className="text-bad-ink">
                  Fix {badCount} question{badCount > 1 ? 's' : ''} before analysing.
                </span>
              ) : (
                <span className="text-ink-2">
                  <b className="text-ink">{cfg.dims.length}</b> intent questions ready · one request
                </span>
              )}
            </span>
          </div>
          <span className="hidden items-center gap-1 text-[11px] text-ink-3 sm:inline-flex">
            <Kbd>⌘</Kbd>
            <Kbd>↵</Kbd>
          </span>
          {run && !resultsOpen && (
            <motion.button
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setResultsOpen(true)}
              className="inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-[14px] font-semibold"
              style={{ borderColor: tint(run.dims[0]?.color ?? PALETTE[0], 40), color: textTone(run.dims[0]?.color ?? PALETTE[0]), background: tint(run.dims[0]?.color ?? PALETTE[0], 10) }}
            >
              <Maximize2 className="size-4" /> View results
            </motion.button>
          )}
          <motion.button
            whileHover={canRun ? { scale: 1.02 } : undefined}
            whileTap={canRun ? { scale: 0.97 } : undefined}
            onClick={analyze}
            disabled={!canRun}
            className="relative inline-flex h-11 items-center gap-2 overflow-hidden rounded-xl bg-[linear-gradient(120deg,#7c3aed,#db2777,#ea580c)] px-6 text-[15px] font-semibold text-white shadow-[0_10px_30px_-10px_#db2777] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {loading && <span className="beam opacity-70" />}
            <Sparkles className={clsx('relative size-4', loading && 'animate-spin-slow')} />
            <span className="relative">{loading ? 'Analysing…' : 'Analyze intent'}</span>
          </motion.button>
        </div>
      </div>

      {/* ---------- Results (big modal, so the page itself stays short) ---------- */}
      <Modal
        open={resultsOpen}
        onClose={() => setResultsOpen(false)}
        full
        title="Intent results"
        subtitle={cfg.message.trim() ? `“${cfg.message.trim().slice(0, 100)}${cfg.message.trim().length > 100 ? '…' : ''}”` : undefined}
      >
        <AnimatePresence mode="wait">
          {loading ? (
            <LoadingResults key="loading" dims={cfg.dims} ids={ids} />
          ) : run ? (
            <Results key={run.record.id} run={run} />
          ) : null}
        </AnimatePresence>
      </Modal>
    </>
  );
}

/* ---------------- Question card ---------------- */

function DimCard({
  dim,
  id,
  index,
  problems,
  onChange,
  onRemove,
  onDuplicate,
}: {
  dim: Dim;
  id: string;
  index: number;
  problems: string[];
  onChange: (patch: Partial<Dim>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
}) {
  const color = PALETTE[dim.color];
  const group = useId();
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.96, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 300, damping: 28, delay: index * 0.03 }}
      className={clsx('group/card relative flex flex-col overflow-hidden rounded-2xl border bg-surface shadow-soft', problems.length ? 'border-bad/40' : 'border-line')}
    >
      <div className="h-1.5" style={{ background: `linear-gradient(90deg, ${color}, ${tint(color, 40)})` }} />
      <div className="pointer-events-none absolute -top-20 -right-20 size-48 rounded-full opacity-60 blur-3xl" style={{ background: tint(color, 22) }} />
      <div className="relative flex flex-1 flex-col gap-3 p-4">
        {/* Title row */}
        <div className="flex items-start gap-2">
          <span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold text-white" style={{ background: color }}>
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <input
              value={dim.title}
              onChange={(e) => onChange({ title: e.target.value })}
              aria-label="Question title"
              placeholder="Question title"
              className="w-full rounded-md bg-transparent px-1 text-[16px] font-semibold tracking-[-0.01em] outline-none hover:bg-surface-2 focus:bg-surface-2"
            />
            <div className="px-1 font-mono text-[11px] text-ink-3">id: {id}</div>
          </div>
          <div className="flex opacity-60 transition-opacity group-hover/card:opacity-100">
            <Tooltip content="Duplicate">
              <button onClick={onDuplicate} aria-label="Duplicate question" className="flex size-7 items-center justify-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink">
                <Copy className="size-3.5" />
              </button>
            </Tooltip>
            <Tooltip content="Remove">
              <button onClick={onRemove} aria-label="Remove question" className="flex size-7 items-center justify-center rounded-md text-ink-3 hover:bg-bad-soft hover:text-bad-ink">
                <Trash2 className="size-3.5" />
              </button>
            </Tooltip>
          </div>
        </div>

        {/* Type switch */}
        <div role="radiogroup" aria-label="Question type" className="grid grid-cols-3 rounded-xl bg-surface-2 p-1">
          {(['choice', 'score', 'noul'] as const).map((t) => {
            const M = TYPE_META[t];
            const active = dim.type === t;
            return (
              <Tooltip key={t} content={M.hint} className="flex">
                <button
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChange({ type: t })}
                  className={clsx('relative flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium transition-colors', active ? 'text-white' : 'text-ink-3 hover:text-ink')}
                >
                  {active && <motion.span layoutId={`type-${group}`} className="absolute inset-0 rounded-lg shadow-soft" style={{ background: color }} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                  <M.icon className="relative size-3.5" />
                  <span className="relative">{M.label}</span>
                </button>
              </Tooltip>
            );
          })}
        </div>

        {/* Instruction */}
        <textarea
          value={dim.instructions}
          onChange={(e) => onChange({ instructions: e.target.value })}
          rows={2}
          aria-label="Instruction"
          placeholder="The question Jev should answer"
          className="field min-h-[60px] text-[14px]"
        />

        {/* Options / criteria */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={dim.type} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
            {dim.type === 'noul' ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-3">
                  Yes means
                  <input className="field py-1.5 text-[13px]" value={dim.yes} placeholder="Optional" onChange={(e) => onChange({ yes: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-3">
                  No means
                  <input className="field py-1.5 text-[13px]" value={dim.no} placeholder="Optional" onChange={(e) => onChange({ no: e.target.value })} />
                </label>
              </div>
            ) : (
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-ink-3">
                  <span>{dim.type === 'choice' ? `Options (${dim.options.length})` : `Levels, lowest first (scale 0–${Math.max(0, dim.options.length - 1)})`}</span>
                  <span className="text-[11px] font-normal">Enter to add · click to edit</span>
                </div>
                <ChipEditor items={dim.options} ordered={dim.type === 'score'} color={color} onChange={(options) => onChange({ options })} max={dim.type === 'score' ? 10 : 255} />
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <AnimatePresence>
          {problems.length > 0 && (
            <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="flex items-start gap-1.5 text-xs font-medium text-bad-ink">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {problems.join(' ')}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

/* ---------------- Chip editor ---------------- */

function ChipEditor({ items, onChange, ordered, color, max }: { items: string[]; onChange: (v: string[]) => void; ordered: boolean; color: string; max: number }) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState('');

  const add = (raw: string) => {
    const parts = raw
      .split(/[,\n]/)
      .map((p) => p.trim())
      .filter(Boolean)
      .filter((p) => !items.some((x) => x.toLowerCase() === p.toLowerCase()));
    if (!parts.length) return;
    onChange([...items, ...parts].slice(0, max));
    setDraft('');
  };
  const move = (i: number, d: number) => {
    const next = [...items];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    onChange(next);
  };
  const commitEdit = () => {
    if (editing === null) return;
    const v = editText.trim();
    if (v && items.some((x, i) => i !== editing && x.toLowerCase() === v.toLowerCase())) {
      setEditing(null); // would duplicate another option: keep the original
      return;
    }
    onChange(v ? items.map((x, i) => (i === editing ? v : x)) : items.filter((_, i) => i !== editing));
    setEditing(null);
  };

  return (
    <div className="flex flex-wrap gap-1.5 rounded-xl border border-line bg-surface-2/50 p-2">
      <AnimatePresence initial={false}>
        {items.map((item, i) => (
          <motion.span
            key={item}
            layout
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            className="group/chip inline-flex h-7 max-w-full items-center gap-1 rounded-full border pr-1 text-[12.5px] font-medium"
            style={{ background: tint(color, 12), borderColor: tint(color, 35) }}
          >
            {ordered && (
              <span className="ml-1 flex size-5 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: color }}>
                {i}
              </span>
            )}
            {editing === i ? (
              <input
                autoFocus
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitEdit();
                  if (e.key === 'Escape') setEditing(null);
                }}
                className="w-28 bg-transparent px-1.5 outline-none"
              />
            ) : (
              <button onClick={() => (setEditing(i), setEditText(item))} className={clsx('truncate text-ink', ordered ? 'pl-0.5' : 'pl-2.5')} title="Click to edit">
                {item}
              </button>
            )}
            {ordered && (
              <span className="hidden items-center group-hover/chip:inline-flex">
                <button disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move down a level" className="text-ink-3 hover:text-ink disabled:opacity-30">
                  <ArrowLeft className="size-3" />
                </button>
                <button disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move up a level" className="text-ink-3 hover:text-ink disabled:opacity-30">
                  <ArrowRight className="size-3" />
                </button>
              </span>
            )}
            <button onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${item}`} className="flex size-5 items-center justify-center rounded-full text-ink-3 hover:bg-surface hover:text-bad-ink">
              <X className="size-3" />
            </button>
          </motion.span>
        ))}
      </AnimatePresence>
      {items.length < max && (
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add(draft);
            }
            if (e.key === 'Backspace' && !draft && items.length) onChange(items.slice(0, -1));
          }}
          onBlur={() => draft.trim() && add(draft)}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text');
            if (/[,\n]/.test(t)) {
              e.preventDefault();
              add(t);
            }
          }}
          placeholder={ordered ? '+ level' : '+ option'}
          aria-label={ordered ? 'Add level' : 'Add option'}
          className="h-7 min-w-[90px] flex-1 bg-transparent px-1.5 text-[12.5px] outline-none placeholder:text-ink-3"
        />
      )}
    </div>
  );
}

/* ---------------- Results ---------------- */

function LoadingResults({ dims, ids }: { dims: Dim[]; ids: string[] }) {
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <h2 className="mb-3 text-lg font-semibold">Analysing…</h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(215px,1fr))] gap-4">
        {dims.map((d, i) => (
          <div key={d.uid} className="card relative overflow-hidden p-4">
            <div className="h-1 rounded-full" style={{ background: PALETTE[d.color] }} />
            <div className="mt-3 text-[13px] font-semibold">{d.title}</div>
            <div className="font-mono text-[11px] text-ink-3">{ids[i]}</div>
            <motion.div className="mt-4 h-8 rounded-lg" style={{ background: tint(PALETTE[d.color], 18) }} animate={{ opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1.2, delay: i * 0.15 }} />
            <div className="skeleton mt-3 h-2.5 w-4/5" />
            <div className="skeleton mt-2 h-2.5 w-3/5" />
          </div>
        ))}
      </div>
    </motion.section>
  );
}

function valueText(a: Answer): string {
  if (a.type === 'choice') return humanize(a.choice);
  if (a.type === 'noul') return `${a.noul >= 0.5 ? 'Yes' : 'No'} · ${Math.round(a.noul * 100)}%`;
  return a.legend[String(Math.round(a.score))] ?? a.score.toFixed(1);
}

function Results({ run }: { run: RunSnapshot }) {
  const { record } = run;
  if (record.status === 'error') {
    return (
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-4">
        <ErrorPanel record={record} />
        <Inspector record={record} />
      </motion.section>
    );
  }
  const answers = record.response?.answers ?? {};
  return (
    <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-5">
      {/* Intent profile */}
      <div className="card relative overflow-hidden p-5">
        <div className="pointer-events-none absolute inset-0 opacity-50 [background:radial-gradient(40%_80%_at_0%_0%,rgba(139,92,246,0.12),transparent),radial-gradient(40%_80%_at_100%_100%,rgba(6,182,212,0.12),transparent)]" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="eyebrow">Intent profile</div>
            <p className="mt-1 max-w-3xl text-[15px] text-ink-2">“{typeof record.request.state === 'string' ? record.request.state : JSON.stringify(record.request.state)}”</p>
          </div>
          {record.source === 'simulated' && <span className="rounded-md bg-warn-soft px-2 py-1 text-xs font-medium text-warn-ink">simulated</span>}
        </div>
        <div className="relative mt-4 flex flex-wrap gap-2">
          {run.dims.map((d, i) => {
            const a = answers[d.id];
            if (!a) return null;
            return (
              <motion.span
                key={d.id}
                initial={{ opacity: 0, scale: 0.8, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ delay: 0.1 + i * 0.09, type: 'spring', stiffness: 400, damping: 22 }}
                className="inline-flex items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-1.5 text-[13px]"
                style={{ background: tint(d.color, 12), borderColor: tint(d.color, 35) }}
              >
                <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: d.color }}>
                  {d.title}
                </span>
                <span className="font-semibold">{valueText(a)}</span>
              </motion.span>
            );
          })}
        </div>
        <div className="relative mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
          <Meta icon={<Clock className="size-3.5" />} text={ms(record.latencyMs)} />
          <Meta icon={<Hash className="size-3.5" />} text={record.usage ? `${num(record.usage.input_tokens)} in · ${num(record.usage.output_tokens)} out` : '—'} />
          <Meta icon={<Coins className="size-3.5" />} text={usd(record.costUsd)} />
          <Meta icon={<Cpu className="size-3.5" />} text={record.model ?? record.request.model} />
          <Meta icon={<ListChecks className="size-3.5" />} text={`${Object.keys(answers).length} answers · ${record.formatValid ? 'valid format' : 'format issues'}`} />
        </div>
      </div>

      {/* One tile per question, in one row */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(215px,1fr))] gap-4">
        {run.dims.map((d, i) => {
          const a = answers[d.id];
          return a ? (
            <div key={d.id} className="min-w-0">
              <ResultTile title={d.title} id={d.id} color={d.color} answer={a} index={i} />
            </div>
          ) : null;
        })}
      </div>

      <Inspector record={record} />
    </motion.section>
  );
}

function Meta({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 tnum">
      <span className="text-ink-3">{icon}</span>
      {text}
    </span>
  );
}

function ResultTile({ title, id, color, answer, index }: { title: string; id: string; color: string; answer: Answer; index: number }) {
  const M = TYPE_META[answer.type];
  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: 0.15 + index * 0.08, type: 'spring', stiffness: 260, damping: 24 }}
      className="relative flex h-full flex-col overflow-hidden rounded-2xl border bg-surface p-4 shadow-soft"
      style={{ borderColor: tint(color, 35) }}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24" style={{ background: `linear-gradient(180deg, ${tint(color, 16)}, transparent)` }} />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[14px] font-semibold">{title}</div>
          <div className="font-mono text-[11px] text-ink-3">{id}</div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white" style={{ background: color }}>
          <M.icon className="size-3" /> {M.label}
        </span>
      </div>
      <div className="relative mt-4 flex-1">
        {answer.type === 'choice' && <ChoiceTile a={answer} color={color} />}
        {answer.type === 'score' && <ScoreTile a={answer} color={color} />}
        {answer.type === 'noul' && <NoulTile a={answer} color={color} />}
      </div>
    </motion.div>
  );
}

function ChoiceTile({ a, color }: { a: ChoiceAnswer; color: string }) {
  const rows = Object.entries(a.probabilities).sort((x, y) => y[1] - x[1]).slice(0, 4);
  return (
    <div>
      <div className="text-[26px] leading-tight font-bold tracking-[-0.02em] break-words" style={{ color: textTone(color) }}>
        {humanize(a.choice)}
      </div>
      <div className="mt-1 text-xs text-ink-3">
        confidence <b className="text-ink tnum">{a.confidence.toFixed(2)}</b>
      </div>
      <ul className="mt-4 flex flex-col gap-1.5">
        {rows.map(([k, p], i) => (
          <li key={k} className="grid grid-cols-[minmax(0,40%)_1fr_38px] items-center gap-2 text-xs">
            <span className={clsx('truncate', i === 0 ? 'font-semibold text-ink' : 'text-ink-2')}>{humanize(k)}</span>
            <span className="h-2 overflow-hidden rounded-full bg-surface-3">
              <motion.span
                className="block h-full rounded-full"
                style={{ background: i === 0 ? color : tint(color, 40) }}
                initial={{ width: 0 }}
                animate={{ width: `${p * 100}%` }}
                transition={{ delay: 0.3 + i * 0.06, type: 'spring', stiffness: 90, damping: 18 }}
              />
            </span>
            <span className="text-right text-ink-2 tnum">{Math.round(p * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ScoreTile({ a, color }: { a: ScoreAnswer; color: string }) {
  const levels = Object.keys(a.legend).map(Number).sort((x, y) => x - y);
  const max = levels[levels.length - 1] || 1;
  const nearest = Math.round(a.score);
  return (
    <div>
      <div className="text-[26px] leading-tight font-bold tracking-[-0.02em] break-words" style={{ color: textTone(color) }}>
        {a.legend[String(nearest)]}
      </div>
      <div className="mt-1 text-xs text-ink-3">
        score <b className="text-ink tnum">{a.score.toFixed(2)}</b> of {max} · confidence <b className="text-ink tnum">{a.confidence.toFixed(2)}</b>
      </div>
      <div className="mt-5 px-1">
        <div className="relative h-2.5 rounded-full" style={{ background: `linear-gradient(90deg, ${tint(color, 12)}, ${color})` }}>
          <motion.span
            className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface shadow-[0_2px_8px_rgba(0,0,0,0.25)]"
            style={{ background: color }}
            initial={{ left: '0%' }}
            animate={{ left: `${(a.score / max) * 100}%` }}
            transition={{ delay: 0.3, type: 'spring', stiffness: 60, damping: 14 }}
          />
        </div>
        <div className="mt-2 flex justify-between gap-1 text-[10.5px] text-ink-3">
          {levels.map((l) => (
            <span key={l} className={clsx('min-w-0 truncate', l === nearest && 'font-semibold text-ink')} style={{ maxWidth: `${100 / levels.length}%` }}>
              {a.legend[String(l)]}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function NoulTile({ a, color }: { a: NoulAnswer; color: string }) {
  const yes = a.noul >= 0.5;
  const size = 92;
  const r = 38;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={8} />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={8}
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c * (1 - a.noul) }}
            transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.25 }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-[18px] font-bold tnum">
          <CountUp value={a.noul * 100} format={(v) => `${Math.round(v)}%`} />
        </div>
      </div>
      <div>
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.5, type: 'spring', stiffness: 400, damping: 18 }} className="text-[26px] leading-none font-bold" style={{ color: yes ? textTone(color) : 'var(--ink-3)' }}>
          {yes ? 'Yes' : 'No'}
        </motion.div>
        <div className="mt-1.5 text-xs text-ink-3">
          probability of yes · noul <b className="text-ink tnum">{a.noul.toFixed(3)}</b>
        </div>
        <div className="mt-0.5 text-xs text-ink-3">decision at 0.50</div>
      </div>
    </div>
  );
}
