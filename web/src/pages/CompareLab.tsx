import clsx from 'clsx';
import { Bot, Check, Gauge, Plus, RotateCcw, Scale, Sparkles, Zap } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import type { QuestionType } from '../../../shared/types.ts';
import { DimCard } from '../components/editors/DimCard.tsx';
import { SavedConfigs } from '../components/LabParts.tsx';
import { Kbd } from '../components/ui.tsx';
import {
  type CompareConfig,
  freshCompareConfig,
  JEV_COLOR,
  LLM_COLOR,
  useCompareStore,
} from '../lib/compareStore.ts';
import { blankDim, type Dim, duplicateDim as duplicateDimColor, EXAMPLE_MESSAGES, idsFor, PALETTE, problemsOf, TYPE_LABEL } from '../lib/dims.ts';
import { estimateTokens } from '../lib/format.ts';
import { navigate } from '../lib/router.ts';
import { useJev } from '../lib/store.ts';

const TYPE_ICON = { choice: Scale, score: Gauge, noul: Check } as const;

/** Builder: the shared message and questions. Running a comparison navigates to its own results page. */
export function CompareLab() {
  const status = useJev((s) => s.status);
  const cfg = useCompareStore((s) => s.cfg);
  const setCfg = useCompareStore((s) => s.setCfg);
  const loading = useCompareStore((s) => s.loading);
  const hasRun = useCompareStore((s) => s.run !== null);
  const runCompare = useCompareStore((s) => s.runCompare);
  const llmReady = status?.llm?.configured ?? true; // unknown yet: don't block the button on a flash of false

  const ids = idsFor(cfg.dims);
  const problems = cfg.dims.map(problemsOf);
  const badCount = problems.filter((p) => p.length).length;
  const messageEmpty = !cfg.message.trim();
  const canRun = !loading && !messageEmpty && cfg.dims.length > 0 && badCount === 0;

  const setDim = (u: string, patch: Partial<Dim>) => setCfg((c) => ({ ...c, dims: c.dims.map((d) => (d.uid === u ? { ...d, ...patch } : d)) }));
  const removeDim = (u: string) => setCfg((c) => ({ ...c, dims: c.dims.filter((d) => d.uid !== u) }));
  const addDim = (type: QuestionType) => setCfg((c) => ({ ...c, dims: [...c.dims, blankDim(type, c.dims)] }));
  const duplicateDim = (d: Dim) =>
    setCfg((c) => {
      const i = c.dims.findIndex((x) => x.uid === d.uid);
      const copy = duplicateDimColor(d);
      return { ...c, dims: [...c.dims.slice(0, i + 1), copy, ...c.dims.slice(i + 1)] };
    });

  const compare = () => canRun && runCompare();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        compare();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      {/* ---------- Hero ---------- */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative mb-6 overflow-hidden rounded-3xl p-6 text-white shadow-pop sm:p-8"
        style={{ background: `linear-gradient(115deg, ${JEV_COLOR} 0%, #0f1720 42%, #0f1720 58%, ${LLM_COLOR} 100%)` }}
      >
        <div className="pointer-events-none absolute top-1/2 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-white/10 text-sm font-black tracking-wide backdrop-blur-md">
          VS
        </div>
        <div className="relative grid gap-6 sm:grid-cols-2">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
              <Zap className="size-3.5" /> Jev
            </div>
            <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.03em] sm:text-[34px]">Jev vs GPT</h1>
            <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-white/75">
              The exact same message and the exact same questions, sent to Jev and to a chat LLM at the same time — so accuracy, tokens, cost and speed are compared under identical conditions.
            </p>
          </div>
          <div className="sm:text-right">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur sm:flex-row-reverse">
              <Bot className="size-3.5" /> {status?.llm?.model ?? 'LLM'}
            </div>
            <p className="max-w-sm text-[13px] leading-relaxed text-white/65 sm:ml-auto">
              {llmReady
                ? 'Both models see the same instructions and options, built once and sent unchanged to each.'
                : 'LLM not configured — add OPENAI_API_KEY in .env to run this side.'}
            </p>
          </div>
        </div>
      </motion.section>

      {/* ---------- Message ---------- */}
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="card relative mb-6 overflow-hidden p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">Input / query</h2>
            <p className="text-[13px] text-ink-3">Sent unchanged to both models. Try an example or write your own.</p>
          </div>
          <div className="flex items-center gap-2">
            <SavedConfigs<CompareConfig> lab="compare" current={() => cfg} onLoad={(c) => setCfg(structuredClone(c))} />
            <button
              onClick={() => setCfg(freshCompareConfig())}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <RotateCcw className="size-3.5" /> Reset
            </button>
          </div>
        </div>
        <div
          className="group relative rounded-2xl bg-[linear-gradient(120deg,var(--c1),var(--c2))] p-[1.5px] transition-shadow focus-within:shadow-[0_0_0_4px_rgba(20,184,166,0.15)]"
          style={{ '--c1': JEV_COLOR, '--c2': LLM_COLOR } as React.CSSProperties}
        >
          <div className="relative overflow-hidden rounded-[15px] bg-surface">
            <textarea
              value={cfg.message}
              onChange={(e) => setCfg({ ...cfg, message: e.target.value })}
              rows={3}
              placeholder="e.g. I urgently need to purchase a laptop for $500. I'm really stressed because I need it as soon as possible for an important presentation tomorrow."
              aria-label="Input message"
              aria-invalid={messageEmpty}
              className="block w-full resize-none bg-transparent px-5 py-4 text-[17px] leading-relaxed outline-none placeholder:text-ink-3"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-3">Examples</span>
          {EXAMPLE_MESSAGES.map((ex, i) => (
            <motion.button
              key={ex}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setCfg({ ...cfg, message: ex })}
              className={clsx(
                'max-w-[260px] truncate rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                cfg.message === ex ? 'border-transparent text-white' : 'border-line bg-surface text-ink-2 hover:text-ink',
              )}
              style={cfg.message === ex ? { background: i % 2 === 0 ? JEV_COLOR : LLM_COLOR } : undefined}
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
          <h2 className="text-lg font-semibold tracking-[-0.01em]">Questions / instructions / options</h2>
          <p className="text-[13px] text-ink-3">Defined once here. The same instructions and options are sent to both Jev and the LLM, unchanged.</p>
        </div>
        <span className="text-xs text-ink-3">
          {cfg.dims.length} question{cfg.dims.length === 1 ? '' : 's'} · each run in 1 request per model
        </span>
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
          <div className="flex size-11 items-center justify-center rounded-2xl text-white shadow-soft" style={{ background: `linear-gradient(135deg, ${JEV_COLOR}, ${LLM_COLOR})` }}>
            <Plus className="size-5" />
          </div>
          <div className="text-[14px] font-semibold">Add a question</div>
          <div className="flex flex-wrap justify-center gap-2">
            {(['choice', 'score', 'noul'] as const).map((t) => {
              const Icon = TYPE_ICON[t];
              return (
                <button
                  key={t}
                  onClick={() => addDim(t)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-ink-2 shadow-soft transition-all hover:-translate-y-0.5 hover:text-ink"
                >
                  <Icon className="size-3.5" /> {TYPE_LABEL[t]}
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
                <span className="text-bad-ink">Write an input message first.</span>
              ) : badCount ? (
                <span className="text-bad-ink">
                  Fix {badCount} question{badCount > 1 ? 's' : ''} before comparing.
                </span>
              ) : (
                <span className="text-ink-2">
                  <b className="text-ink">{cfg.dims.length}</b> questions ready · Jev + LLM
                </span>
              )}
            </span>
          </div>
          <span className="hidden items-center gap-1 text-[11px] text-ink-3 sm:inline-flex">
            <Kbd>⌘</Kbd>
            <Kbd>↵</Kbd>
          </span>
          {hasRun && !loading && (
            <motion.button
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => navigate('compare-results')}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong px-4 text-[14px] font-semibold text-ink-2 hover:text-ink"
            >
              <Scale className="size-4" /> View last comparison
            </motion.button>
          )}
          <motion.button
            whileHover={canRun ? { scale: 1.02 } : undefined}
            whileTap={canRun ? { scale: 0.97 } : undefined}
            onClick={compare}
            disabled={!canRun}
            className="relative inline-flex h-11 items-center gap-2 overflow-hidden rounded-xl px-6 text-[15px] font-semibold text-white shadow-[0_10px_30px_-10px_rgba(20,184,166,0.5)] disabled:cursor-not-allowed disabled:opacity-45"
            style={{ background: `linear-gradient(120deg, ${JEV_COLOR}, ${LLM_COLOR})` }}
          >
            {loading && <span className="beam opacity-70" />}
            <Sparkles className={clsx('relative size-4', loading && 'animate-spin-slow')} />
            <span className="relative">{loading ? 'Comparing…' : 'Compare Jev vs GPT'}</span>
          </motion.button>
        </div>
      </div>
    </>
  );
}
