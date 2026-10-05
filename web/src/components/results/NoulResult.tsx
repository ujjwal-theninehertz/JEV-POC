import clsx from 'clsx';
import { CircleCheck, CircleX, ThumbsDown, ThumbsUp } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Expectation, NoulAnswer } from '../../../../shared/types.ts';
import { Badge, CountUp, InfoTip } from '../ui.tsx';

export function noulReading(p: number): string {
  if (p >= 0.85) return 'Confident yes';
  if (p >= 0.65) return 'Leaning yes';
  if (p > 0.35) return 'Uncertain: yes and no are close';
  if (p > 0.15) return 'Leaning no';
  return 'Confident no';
}

const SWEEP = [0.3, 0.5, 0.7, 0.9];

export function NoulResult({
  answer,
  threshold,
  onThreshold,
  expected,
  compact,
}: {
  answer: NoulAnswer;
  threshold: number;
  onThreshold?: (t: number) => void;
  expected?: Expectation;
  compact?: boolean;
}) {
  const p = answer.noul;
  const yes = p >= threshold;
  const pass =
    expected && 'is' in expected
      ? yes === expected.is
      : expected && 'between' in expected
        ? p >= expected.between[0] && p <= expected.between[1]
        : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">Yes probability</div>
          <div className={clsx('mt-1 font-semibold tracking-[-0.03em] tnum', compact ? 'text-3xl' : 'text-[52px] leading-none')}>
            <CountUp value={p * 100} format={(v) => `${v.toFixed(0)}%`} />
          </div>
          <div className="mt-1.5 text-[13px] text-ink-2">
            {noulReading(p)} <span className="text-ink-3">· noul = {p.toFixed(3)}</span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={String(yes)}
              initial={{ opacity: 0, y: 8, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 420, damping: 26 }}
              className={clsx(
                'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-lg font-semibold tracking-tight',
                yes ? 'bg-noul-soft text-ink' : 'bg-surface-3 text-ink',
              )}
            >
              {yes ? <ThumbsUp className="size-5 text-noul" /> : <ThumbsDown className="size-5 text-ink-3" />}
              {yes ? 'YES' : 'NO'}
            </motion.div>
          </AnimatePresence>
          <span className="text-xs text-ink-3 tnum">at threshold {threshold.toFixed(2)}</span>
        </div>
      </div>

      <div className="pt-3">
        <div className="relative h-4 rounded-full bg-surface-3">
          <motion.div
            className="absolute inset-y-0 left-0 rounded-full bg-noul"
            initial={{ width: 0 }}
            animate={{ width: `${p * 100}%` }}
            transition={{ type: 'spring', stiffness: 70, damping: 16, delay: 0.05 }}
          />
          <motion.div
            className="absolute -top-1.5 -bottom-1.5 w-0.5 rounded-full bg-ink"
            animate={{ left: `calc(${threshold * 100}% - 1px)` }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
          >
            <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded bg-ink px-1 text-[10px] font-semibold text-on-ink tnum">
              {threshold.toFixed(2)}
            </span>
          </motion.div>
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] font-medium text-ink-3">
          <span>0 · No</span>
          <span>0.5</span>
          <span>Yes · 1</span>
        </div>
      </div>

      {onThreshold && (
        <div className="rounded-xl border border-line bg-surface-2/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[13px] font-medium">
              Decision threshold
              <InfoTip>
                Your code turns the probability into a decision. Raise the threshold when a false yes is expensive (refunds, paging).
                Lower it when missing a true yes is expensive (safety flags).
              </InfoTip>
            </span>
            <div className="flex gap-1">
              {SWEEP.map((t) => (
                <button
                  key={t}
                  onClick={() => onThreshold(t)}
                  className={clsx(
                    'h-6 rounded-md px-2 text-xs font-medium tnum transition-colors',
                    Math.abs(threshold - t) < 0.001 ? 'bg-ink text-on-ink' : 'bg-surface text-ink-2 hover:text-ink',
                  )}
                >
                  {t.toFixed(1)}
                </button>
              ))}
            </div>
          </div>
          <input
            type="range"
            className="range mt-2"
            min={0.05}
            max={0.95}
            step={0.01}
            value={threshold}
            aria-label="Decision threshold"
            onChange={(e) => onThreshold(Number(e.target.value))}
          />
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {SWEEP.map((t) => {
              const d = p >= t;
              return (
                <div key={t} className="rounded-lg border border-line bg-surface px-2 py-1.5 text-center">
                  <div className="text-[10px] font-medium text-ink-3 tnum">≥ {t.toFixed(1)}</div>
                  <div className={clsx('text-[13px] font-semibold', d ? 'text-ink' : 'text-ink-3')}>{d ? 'YES' : 'NO'}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {pass !== undefined && (
        <Badge tone={pass ? 'good' : 'bad'} icon={pass ? <CircleCheck className="size-3.5" /> : <CircleX className="size-3.5" />} className="self-start">
          {pass
            ? 'Matches expected'
            : `Expected ${'is' in expected! ? (expected.is ? 'YES' : 'NO') : `${(expected as { between: number[] }).between.join('–')}`}`}
        </Badge>
      )}
    </div>
  );
}
