import clsx from 'clsx';
import { CheckCircle2, CircleCheck, CircleX } from 'lucide-react';
import { motion } from 'motion/react';
import type { ChoiceAnswer, ChoiceQuestion, QuestionEval } from '../../../../shared/types.ts';
import { confidenceBand, humanize, pct } from '../../lib/format.ts';
import { Badge, CountUp, Tooltip } from '../ui.tsx';
import { ConfidenceRing } from './shared.tsx';

export function ChoiceResult({
  answer,
  question,
  evaluation,
  compact,
}: {
  answer: ChoiceAnswer;
  question?: ChoiceQuestion;
  evaluation?: QuestionEval;
  compact?: boolean;
}) {
  const order = Object.keys(question?.criteria ?? answer.probabilities);
  const rows = Object.entries(answer.probabilities).sort((a, b) => b[1] - a[1]);
  const description = question?.criteria?.[answer.choice];
  const band = confidenceBand(answer.confidence);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 22 }}
          className="relative min-w-[190px] flex-1 overflow-hidden rounded-2xl border border-line bg-[linear-gradient(135deg,var(--choice-soft),transparent_70%)] px-5 py-4"
        >
          <div className="eyebrow">Selected option</div>
          <div className={clsx('mt-1.5 font-semibold tracking-[-0.02em] break-words', compact ? 'text-xl' : 'text-[28px] leading-tight')}>
            {humanize(answer.choice).toUpperCase()}
          </div>
          {description && typeof description === 'string' && (
            <p className="mt-1 line-clamp-2 text-[13px] text-ink-2">{description}</p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.25, type: 'spring', stiffness: 400, damping: 18 }}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-ink"
            >
              <CheckCircle2 className="size-4 text-choice" /> Selected
            </motion.span>
            {order[0] === answer.choice && order.length > 2 && (
              <Tooltip content="Jev 1.13 can lean toward the first listed option. Run the order test to check.">
                <Badge tone="neutral">listed first</Badge>
              </Tooltip>
            )}
            {evaluation && (
              <Badge tone={evaluation.pass ? 'good' : 'bad'} icon={evaluation.pass ? <CircleCheck className="size-3.5" /> : <CircleX className="size-3.5" />}>
                {evaluation.pass ? 'Matches expected' : `Expected ${evaluation.expected}`}
              </Badge>
            )}
          </div>
        </motion.div>
        <ConfidenceRing value={answer.confidence} label={band.label} tone={band.tone} size={compact ? 76 : 96} />
      </div>

      <div>
        <div className="mb-2.5 flex items-center justify-between text-xs text-ink-3">
          <span className="eyebrow">Probability per option</span>
          <span>sums to 100%</span>
        </div>
        <ul className="flex flex-col gap-2">
          {rows.map(([key, p], i) => {
            const selected = key === answer.choice;
            return (
              <li key={key} className="grid grid-cols-[minmax(84px,34%)_1fr_52px] items-center gap-3 text-[13px]">
                <Tooltip className="flex min-w-0" content={typeof question?.criteria?.[key] === 'string' ? (question.criteria[key] as string) : undefined}>
                  <span className={clsx('truncate', selected ? 'font-semibold text-ink' : 'text-ink-2')}>{humanize(key)}</span>
                </Tooltip>
                <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
                  <motion.div
                    className={clsx('h-full rounded-full', selected ? 'bg-choice' : 'bg-ink-3/40')}
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(p * 100, p > 0 ? 1.5 : 0)}%` }}
                    transition={{ delay: 0.1 + i * 0.05, type: 'spring', stiffness: 90, damping: 18 }}
                  />
                </div>
                <span className={clsx('text-right tnum', selected ? 'font-semibold' : 'text-ink-3')}>
                  <CountUp value={p * 100} format={(v) => `${v.toFixed(v < 10 && v > 0 ? 1 : 0)}%`} />
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-ink-3">
          Confidence {answer.confidence.toFixed(2)} = (top probability − 1/n) ÷ (1 − 1/n) with n = {rows.length} options · top {pct(rows[0]?.[1] ?? 0, 1)}
        </p>
      </div>
    </div>
  );
}
