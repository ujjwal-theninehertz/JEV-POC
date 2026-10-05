import clsx from 'clsx';
import { BookMarked, ChevronDown, ExternalLink, History, Save, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Suite, TestRecord } from '../../../shared/types.ts';
import { clockTime, ms, stateText, truncate } from '../lib/format.ts';
import { PRIMITIVES } from '../lib/presets.ts';
import { deleteSaved, loadSaved, saveConfig, type SavedConfig } from '../lib/saved.ts';
import { useJev } from '../lib/store.ts';
import { StatusPill } from './results/shared.tsx';
import { Button, Card, EmptyState, IconButton } from './ui.tsx';

const DOCS = {
  choice: 'https://docs.typesafe.ai/primitives/choice',
  noul: 'https://docs.typesafe.ai/primitives/noul',
  score: 'https://docs.typesafe.ai/primitives/score',
};

export function PrimitiveExplainer({ type }: { type: 'choice' | 'noul' | 'score' }) {
  const p = PRIMITIVES[type];
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="card relative mb-6 overflow-hidden p-5 sm:p-6"
    >
      <div className={clsx('absolute inset-y-0 left-0 w-1', `bg-${type}`)} />
      <div className={clsx('pointer-events-none absolute -top-24 -right-24 size-72 rounded-full opacity-60 blur-3xl', `bg-${type}-soft`)} />
      <div className="relative grid gap-5 md:grid-cols-[1.3fr_1fr_1fr]">
        <div>
          <div className="eyebrow">What it does</div>
          <p className="mt-1.5 text-[17px] leading-snug font-semibold tracking-[-0.01em]">{p.tagline}</p>
          <p className="mt-2 text-[13px] text-ink-2">
            Asks {p.ask} Example: {p.example}
          </p>
        </div>
        <div>
          <div className="eyebrow">Returns</div>
          <ul className="mt-1.5 flex flex-col gap-1 text-[13px] text-ink-2">
            {p.returns.map((r) => (
              <li key={r} className="flex gap-2">
                <span className={clsx('mt-[7px] size-1.5 shrink-0 rounded-full', `bg-${type}`)} />
                <span>
                  <code className="font-mono text-[12px] text-ink">{r.split(' — ')[0]}</code>
                  {r.includes(' — ') ? ` — ${r.split(' — ')[1]}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col justify-between gap-3">
          <div>
            <div className="eyebrow">What to test here</div>
            <p className="mt-1.5 text-[13px] text-ink-2">
              {type === 'choice' && 'Clear, ambiguous and unrelated inputs; which option wins; whether option order changes the answer.'}
              {type === 'noul' && 'Clear yes, clear no and ambiguous cases; the probability; how the threshold changes the decision.'}
              {type === 'score' && 'Low, medium, high and ambiguous inputs; different scales (0–2 up to 0–9); repeat runs for stability.'}
            </p>
          </div>
          <a href={DOCS[type]} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-ink hover:underline">
            Read the {p.name} docs <ExternalLink className="size-3.5" />
          </a>
        </div>
      </div>
    </motion.div>
  );
}

export function SavedConfigs<T>({ lab, current, onLoad }: { lab: string; current: () => T; onLoad: (c: T) => void }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SavedConfig[]>([]);
  const [name, setName] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) setItems(loadSaved(lab));
  }, [open, lab]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <Button size="sm" variant="ghost" icon={<BookMarked className="size-4" />} onClick={() => setOpen((o) => !o)}>
        Saved <ChevronDown className="size-3.5" />
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 z-20 mt-1.5 w-72 rounded-xl border border-line bg-surface p-2 shadow-pop"
          >
            <form
              className="flex gap-1.5 p-1"
              onSubmit={(e) => {
                e.preventDefault();
                const n = name.trim() || `Config ${new Date().toLocaleTimeString()}`;
                if (saveConfig(lab, n, current())) {
                  toast.success(`Saved “${n}”`);
                  setItems(loadSaved(lab));
                  setName('');
                } else toast.error('Could not save: browser storage is unavailable');
              }}
            >
              <input className="field h-8 py-1 text-[13px]" placeholder="Name this configuration" value={name} onChange={(e) => setName(e.target.value)} />
              <Button size="sm" variant="primary" type="submit" icon={<Save className="size-3.5" />}>
                Save
              </Button>
            </form>
            <div className="my-1 border-t border-line" />
            {items.length === 0 ? (
              <p className="px-2 py-3 text-center text-xs text-ink-3">No saved configurations for this lab yet.</p>
            ) : (
              <ul className="max-h-64 overflow-y-auto">
                {items.map((c) => (
                  <li key={c.id} className="group flex items-center gap-1 rounded-lg hover:bg-surface-2">
                    <button
                      className="min-w-0 flex-1 px-2 py-1.5 text-left"
                      onClick={() => {
                        onLoad(c.config as T);
                        setOpen(false);
                        toast.success(`Loaded “${c.name}”`);
                      }}
                    >
                      <div className="truncate text-[13px] font-medium">{c.name}</div>
                      <div className="text-[11px] text-ink-3">{new Date(c.savedAt).toLocaleString()}</div>
                    </button>
                    <IconButton
                      label="Delete"
                      className="opacity-0 group-hover:opacity-100"
                      onClick={() => {
                        deleteSaved(c.id);
                        setItems(loadSaved(lab));
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Recent runs in one lab; clicking one shows it in the result panel. */
export function RecentRuns({
  suite,
  activeId,
  onPick,
  summarize,
  limit = 8,
}: {
  suite: Suite;
  activeId?: string;
  onPick: (r: TestRecord) => void;
  summarize: (r: TestRecord) => string;
  limit?: number;
}) {
  const records = useJev((s) => s.records);
  const rows = useMemo(() => records.filter((r) => r.suite === suite).slice(-limit).reverse(), [records, suite, limit]);
  return (
    <Card title="Recent runs in this lab" subtitle="Click a run to show it again" icon={<History className="size-4" />}>
      {rows.length === 0 ? (
        <EmptyState icon={<History className="size-5" />} title="Nothing yet" className="py-4">
          Runs from this lab are listed here.
        </EmptyState>
      ) : (
        <ul className="-mx-2 flex flex-col">
          <AnimatePresence initial={false}>
            {rows.map((r) => (
              <motion.li key={r.id} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}>
                <button
                  onClick={() => onPick(r)}
                  className={clsx(
                    'grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-2',
                    activeId === r.id && 'bg-surface-2',
                  )}
                >
                  <StatusPill record={r} />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium">{summarize(r)}</div>
                    <div className="truncate text-xs text-ink-3">{truncate(stateText(r.request.state) || '(empty)', 80)}</div>
                  </div>
                  <div className="text-right text-xs text-ink-3 tnum">
                    <div>{ms(r.latencyMs)}</div>
                    <div>{clockTime(r.createdAt)}</div>
                  </div>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </Card>
  );
}
