import clsx from 'clsx';
import { ArrowDown, ArrowUp, Braces, Eraser, GripVertical, Plus, Trash2 } from 'lucide-react';
import { AnimatePresence, Reorder, motion } from 'motion/react';
import type { ReactNode } from 'react';
import type { QuestionType } from '../../../../shared/types.ts';
import { estimateTokens, humanize } from '../../lib/format.ts';
import type { Scenario } from '../../lib/presets.ts';
import { type ExpectDraft, isJsonText, type QModel, uid } from '../../lib/questions.ts';
import { Badge, Button, Field, IconButton, InfoTip, Kbd, Segmented, Tooltip, TypeTag } from '../ui.tsx';

/* ---------------- State (input) ---------------- */

export function StateEditor({
  value,
  onChange,
  onSubmit,
  scenarios,
  activeScenario,
  onScenario,
  error,
  rows = 5,
  label = 'Input',
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: () => void;
  scenarios?: Scenario[];
  activeScenario?: string | null;
  onScenario?: (s: Scenario) => void;
  error?: string | null;
  rows?: number;
  label?: ReactNode;
}) {
  const json = isJsonText(value);
  return (
    <Field
      label={
        <>
          {label}
          <InfoTip>The state: the text Jev judges. Plain text, or a JSON object/array for structured context (chat logs, records).</InfoTip>
        </>
      }
      error={error}
      aside={
        <span className="flex items-center gap-2 text-xs text-ink-3 tnum">
          {json && (
            <Badge tone="accent" icon={<Braces className="size-3" />}>
              JSON
            </Badge>
          )}
          {value.length.toLocaleString()} chars · ~{estimateTokens(value).toLocaleString()} tokens
        </span>
      }
    >
      {scenarios && scenarios.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1.5">
          {scenarios.map((s) => (
            <Tooltip key={s.kind} content={s.hint}>
              <button
                onClick={() => onScenario?.(s)}
                className={clsx(
                  'h-7 rounded-full border px-3 text-xs font-medium transition-all',
                  activeScenario === s.kind
                    ? 'border-accent bg-accent-soft text-accent-ink'
                    : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink',
                )}
              >
                {s.label}
              </button>
            </Tooltip>
          ))}
        </div>
      )}
      <div className="relative">
        <textarea
          className={clsx('field', json && 'font-mono text-[13px]')}
          rows={rows}
          value={value}
          aria-invalid={Boolean(error)}
          placeholder="Paste a customer message, review, ticket… or a JSON object."
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              onSubmit?.();
            }
          }}
        />
        {value && (
          <div className="absolute right-2 bottom-2">
            <IconButton label="Clear input" onClick={() => onChange('')} className="bg-surface/80 backdrop-blur">
              <Eraser className="size-3.5" />
            </IconButton>
          </div>
        )}
      </div>
      {onSubmit && (
        <div className="flex items-center gap-1 text-[11px] text-ink-3">
          <Kbd>⌘</Kbd>
          <Kbd>↵</Kbd> to run
        </div>
      )}
    </Field>
  );
}

/* ---------------- Choice options ---------------- */

export function OptionsEditor({ model, onChange }: { model: QModel; onChange: (m: QModel) => void }) {
  const set = (options: QModel['options']) => onChange({ ...model, options });
  const hasOther = model.options.some((o) => /^(other|none|unknown)$/i.test(o.key.trim()));
  return (
    <Field
      label={
        <>
          Options <span className="font-normal text-ink-3">({model.options.length})</span>
          <InfoTip>Each option is a key plus a short rubric. Jev returns the key and a probability for every option. Up to 255 options.</InfoTip>
        </>
      }
      aside={
        <div className="flex gap-1.5">
          <Tooltip content="Reverse option order to test first-position bias">
            <Button size="sm" variant="ghost" onClick={() => set([...model.options].reverse())} icon={<ArrowDown className="size-3.5" />}>
              Reverse
            </Button>
          </Tooltip>
          {!hasOther && (
            <Button size="sm" variant="ghost" onClick={() => set([...model.options, { uid: uid(), key: 'other', description: 'Anything that does not fit the options above' }])}>
              + other
            </Button>
          )}
        </div>
      }
    >
      <Reorder.Group axis="y" values={model.options} onReorder={set} className="flex flex-col gap-2">
        <AnimatePresence initial={false}>
          {model.options.map((o, i) => (
            <Reorder.Item
              key={o.uid}
              value={o}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="group flex items-start gap-1.5"
            >
              <span className="mt-2.5 cursor-grab text-ink-3 opacity-50 group-hover:opacity-100 active:cursor-grabbing" aria-hidden>
                <GripVertical className="size-4" />
              </span>
              <input
                className="field w-[34%] min-w-[96px] font-mono text-[13px]"
                value={o.key}
                aria-label={`Option ${i + 1} key`}
                placeholder="key"
                onChange={(e) => set(model.options.map((x) => (x.uid === o.uid ? { ...x, key: e.target.value.replace(/\s+/g, '_') } : x)))}
              />
              <input
                className="field min-w-0 flex-1"
                value={o.description}
                aria-label={`Option ${i + 1} description`}
                placeholder="What this option means (optional)"
                onChange={(e) => set(model.options.map((x) => (x.uid === o.uid ? { ...x, description: e.target.value } : x)))}
              />
              <IconButton label="Remove option" onClick={() => set(model.options.filter((x) => x.uid !== o.uid))} className="mt-0.5">
                <Trash2 className="size-3.5" />
              </IconButton>
            </Reorder.Item>
          ))}
        </AnimatePresence>
      </Reorder.Group>
      <button
        onClick={() => set([...model.options, { uid: uid(), key: `option_${model.options.length + 1}`, description: '' }])}
        className="mt-1 flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-line-strong text-[13px] font-medium text-ink-3 transition-colors hover:border-accent hover:text-accent-ink"
      >
        <Plus className="size-4" /> Add option
      </button>
    </Field>
  );
}

/* ---------------- Score levels ---------------- */

export function LevelsEditor({ model, onChange }: { model: QModel; onChange: (m: QModel) => void }) {
  const set = (levels: QModel['levels']) => onChange({ ...model, levels });
  const move = (i: number, d: number) => {
    const next = [...model.levels];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    set(next);
  };
  return (
    <Field
      label={
        <>
          Levels <span className="font-normal text-ink-3">(scale 0–{Math.max(0, model.levels.length - 1)})</span>
          <InfoTip>Ordered from lowest (0) to highest. The number of levels sets the scale. Describe each level in words; 2–10 levels.</InfoTip>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <AnimatePresence initial={false}>
          {model.levels.map((l, i) => (
            <motion.div
              key={l.uid}
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="flex items-center gap-1.5"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-score-soft text-[13px] font-semibold tnum">{i}</span>
              <input
                className="field min-w-0 flex-1"
                value={l.text}
                aria-label={`Level ${i}`}
                placeholder={`Describe level ${i}`}
                onChange={(e) => set(model.levels.map((x) => (x.uid === l.uid ? { ...x, text: e.target.value } : x)))}
              />
              <div className="flex">
                <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="disabled:opacity-30">
                  <ArrowUp className="size-3.5" />
                </IconButton>
                <IconButton label="Move down" disabled={i === model.levels.length - 1} onClick={() => move(i, 1)} className="disabled:opacity-30">
                  <ArrowDown className="size-3.5" />
                </IconButton>
                <IconButton label="Remove level" onClick={() => set(model.levels.filter((x) => x.uid !== l.uid))}>
                  <Trash2 className="size-3.5" />
                </IconButton>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <button
        disabled={model.levels.length >= 10}
        onClick={() => set([...model.levels, { uid: uid(), text: '' }])}
        className="mt-1 flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-line-strong text-[13px] font-medium text-ink-3 transition-colors hover:border-accent hover:text-accent-ink disabled:opacity-40"
      >
        <Plus className="size-4" /> Add level {model.levels.length >= 10 && '(max 10)'}
      </button>
    </Field>
  );
}

/* ---------------- Noul criteria ---------------- */

export function NoulCriteriaEditor({ model, onChange }: { model: QModel; onChange: (m: QModel) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field
        label={
          <>
            What counts as <span className="font-semibold text-ink">yes</span>
            <InfoTip>Optional. Sent as criteria.true. Use it when the yes/no boundary is subtle.</InfoTip>
          </>
        }
      >
        <input className="field" value={model.yes} placeholder="Optional" onChange={(e) => onChange({ ...model, yes: e.target.value })} />
      </Field>
      <Field label={<>What counts as <span className="font-semibold text-ink">no</span></>}>
        <input className="field" value={model.no} placeholder="Optional" onChange={(e) => onChange({ ...model, no: e.target.value })} />
      </Field>
    </div>
  );
}

/* ---------------- Full question editor (multi-question lab) ---------------- */

export function QuestionEditor({
  model,
  onChange,
  onRemove,
  errors,
  index,
}: {
  model: QModel;
  onChange: (m: QModel) => void;
  onRemove?: () => void;
  errors?: string[];
  index: number;
}) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      className={clsx('rounded-2xl border bg-surface p-4', errors?.length ? 'border-bad/40' : 'border-line')}
    >
      <div className="mb-3 flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-md bg-surface-2 text-xs font-semibold text-ink-3 tnum">{index + 1}</span>
        <TypeTag type={model.type} />
        <input
          className="field h-8 max-w-[220px] py-1 font-mono text-[13px]"
          value={model.id}
          aria-label="Question id"
          onChange={(e) => onChange({ ...model, id: e.target.value.replace(/\s+/g, '_') })}
        />
        <div className="ml-auto">
          {onRemove && (
            <IconButton label="Remove question" onClick={onRemove}>
              <Trash2 className="size-4" />
            </IconButton>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Field label="Instructions">
          <input className="field" value={model.instructions} onChange={(e) => onChange({ ...model, instructions: e.target.value })} />
        </Field>
        {model.type === 'choice' && <OptionsEditor model={model} onChange={onChange} />}
        {model.type === 'score' && <LevelsEditor model={model} onChange={onChange} />}
        {model.type === 'noul' && <NoulCriteriaEditor model={model} onChange={onChange} />}
      </div>
      {errors && errors.length > 0 && <p className="mt-3 text-xs font-medium text-bad-ink">{errors.join(' ')}</p>}
    </motion.div>
  );
}

/* ---------------- Expected result ---------------- */

export function ExpectationEditor({
  type,
  value,
  onChange,
  options = [],
  max = 1,
}: {
  type: QuestionType;
  value: ExpectDraft;
  onChange: (v: ExpectDraft) => void;
  options?: string[];
  max?: number;
}) {
  const kind = value.kind;
  return (
    <Field
      label={
        <>
          Expected result <span className="font-normal text-ink-3">(optional)</span>
          <InfoTip>Set what a correct answer looks like. Each run is then marked Pass or Fail and counts toward accuracy.</InfoTip>
        </>
      }
    >
      {type === 'choice' && (
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => onChange({ kind: 'none' })}
            className={clsx('h-7 rounded-full border px-3 text-xs font-medium', kind === 'none' ? 'border-ink bg-ink text-on-ink' : 'border-line text-ink-2 hover:text-ink')}
          >
            None
          </button>
          {options.filter(Boolean).map((o) => {
            const on = kind === 'choice' && value.oneOf.includes(o);
            return (
              <button
                key={o}
                onClick={() => {
                  const cur = kind === 'choice' ? value.oneOf : [];
                  const next = on ? cur.filter((x) => x !== o) : [...cur, o];
                  onChange(next.length ? { kind: 'choice', oneOf: next } : { kind: 'none' });
                }}
                className={clsx(
                  'h-7 rounded-full border px-3 text-xs font-medium transition-colors',
                  on ? 'border-choice bg-choice-soft text-ink' : 'border-line text-ink-2 hover:text-ink',
                )}
              >
                {humanize(o)}
              </button>
            );
          })}
          <span className="self-center text-[11px] text-ink-3">Select several to accept any of them.</span>
        </div>
      )}
      {type === 'noul' && (
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            size="sm"
            value={kind === 'range' ? 'range' : kind === 'yes' ? 'yes' : kind === 'no' ? 'no' : 'none'}
            onChange={(v) => onChange(v === 'range' ? { kind: 'range', lo: 0.15, hi: 0.85 } : ({ kind: v } as ExpectDraft))}
            options={[
              { value: 'none', label: 'None' },
              { value: 'yes', label: 'Yes' },
              { value: 'no', label: 'No' },
              { value: 'range', label: 'Uncertain', hint: 'A calibrated model should not be confident either way' },
            ]}
          />
          {kind === 'range' && <RangeInputs lo={value.lo} hi={value.hi} max={1} step={0.05} onChange={(l, h) => onChange({ kind: 'range', lo: l, hi: h })} />}
        </div>
      )}
      {type === 'score' && (
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            size="sm"
            value={kind === 'range' ? 'range' : 'none'}
            onChange={(v) => onChange(v === 'range' ? { kind: 'range', lo: 0, hi: Math.max(1, max / 2) } : { kind: 'none' })}
            options={[
              { value: 'none', label: 'None' },
              { value: 'range', label: 'Range' },
            ]}
          />
          {kind === 'range' && <RangeInputs lo={value.lo} hi={value.hi} max={max} step={0.1} onChange={(l, h) => onChange({ kind: 'range', lo: l, hi: h })} />}
        </div>
      )}
    </Field>
  );
}

function RangeInputs({ lo, hi, max, step, onChange }: { lo: number; hi: number; max: number; step: number; onChange: (lo: number, hi: number) => void }) {
  const clamp = (n: number) => Math.max(0, Math.min(max, Number.isFinite(n) ? n : 0));
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-3">
      between
      <input type="number" className="field h-7 w-18 px-2 py-0 text-xs tnum" step={step} min={0} max={max} value={lo} onChange={(e) => onChange(clamp(Number(e.target.value)), hi)} />
      and
      <input type="number" className="field h-7 w-18 px-2 py-0 text-xs tnum" step={step} min={0} max={max} value={hi} onChange={(e) => onChange(lo, clamp(Number(e.target.value)))} />
    </span>
  );
}
