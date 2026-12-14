// The editable card for one dynamic question (title, type, instructions, options/levels).
// Shared by the Intent analyzer and the Jev-vs-LLM comparison page.

import clsx from 'clsx';
import { ArrowLeft, ArrowRight, CircleAlert, Copy, ListChecks, SlidersHorizontal, ToggleRight, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useId, useState } from 'react';
import type { QuestionType } from '../../../../shared/types.ts';
import { type Dim, PALETTE, tint, TYPE_HINT, TYPE_LABEL } from '../../lib/dims.ts';
import { Tooltip } from '../ui.tsx';

const TYPE_ICON: Record<QuestionType, typeof ListChecks> = { choice: ListChecks, score: SlidersHorizontal, noul: ToggleRight };

export function DimCard({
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
            const Icon = TYPE_ICON[t];
            const active = dim.type === t;
            return (
              <Tooltip key={t} content={TYPE_HINT[t]} className="flex">
                <button
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChange({ type: t })}
                  className={clsx('relative flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium transition-colors', active ? 'text-white' : 'text-ink-3 hover:text-ink')}
                >
                  {active && <motion.span layoutId={`type-${group}`} className="absolute inset-0 rounded-lg shadow-soft" style={{ background: color }} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                  <Icon className="relative size-3.5" />
                  <span className="relative">{TYPE_LABEL[t]}</span>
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

export function ChipEditor({ items, onChange, ordered, color, max }: { items: string[]; onChange: (v: string[]) => void; ordered: boolean; color: string; max: number }) {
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
