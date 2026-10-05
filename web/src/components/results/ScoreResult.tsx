import clsx from 'clsx';
import { CircleCheck, CircleX } from 'lucide-react';
import { motion } from 'motion/react';
import type { QuestionEval, ScoreAnswer, ScoreQuestion } from '../../../../shared/types.ts';
import { confidenceBand, humanize } from '../../lib/format.ts';
import { Badge, CountUp, Tooltip } from '../ui.tsx';
import { ConfidenceRing } from './shared.tsx';

export function ScoreResult({
  answer,
  question,
  qid,
  evaluation,
  range,
  compact,
}: {
  answer: ScoreAnswer;
  question?: ScoreQuestion;
  qid?: string;
  evaluation?: QuestionEval;
  range?: [number, number];
  compact?: boolean;
}) {
  const levels = Object.keys(answer.legend)
    .map(Number)
    .sort((a, b) => a - b);
  const max = levels[levels.length - 1] ?? (question ? question.criteria.length - 1 : 1);
  const pos = max > 0 ? answer.score / max : 0;
  const nearest = Math.round(answer.score);
  const probs = levels.map((l) => answer.probabilities[String(l)] ?? 0);
  const peak = probs.indexOf(Math.max(...probs));
  const band = confidenceBand(answer.confidence);
  const manyLevels = levels.length > 6;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow">{qid ? humanize(qid) : 'Score'}</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className={clsx('font-semibold tracking-[-0.03em] tnum', compact ? 'text-3xl' : 'text-[52px] leading-none')}>
              <CountUp value={answer.score} format={(v) => v.toFixed(1)} />
            </span>
            <span className="text-[15px] text-ink-3 tnum">/ {max}</span>
          </div>
          <p className="mt-1.5 line-clamp-2 max-w-md text-[13px] text-ink-2">
            Closest level <span className="font-semibold tnum">{nearest}</span> · {answer.legend[String(nearest)]}
          </p>
        </div>
        <ConfidenceRing value={answer.confidence} label={band.label} tone={band.tone} size={compact ? 76 : 96} />
      </div>

      {/* Scale */}
      <div className="px-1 pt-7">
        <div className="relative h-3 rounded-full bg-[linear-gradient(90deg,var(--surface-3),var(--score-soft)_40%,var(--score))]">
          {range && (
            <Tooltip content={`Expected range ${range[0]}–${range[1]}`}>
              <div
                className="absolute -inset-y-1.5 rounded-md border border-dashed border-ink-3/60 bg-ink/5"
                style={{ left: `${(range[0] / max) * 100}%`, width: `${((range[1] - range[0]) / max) * 100}%` }}
              />
            </Tooltip>
          )}
          {levels.map((l) => (
            <span
              key={l}
              className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface"
              style={{ left: `${(l / max) * 100}%` }}
            />
          ))}
          <motion.div
            className="absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
            initial={{ left: '0%' }}
            animate={{ left: `${pos * 100}%` }}
            transition={{ type: 'spring', stiffness: 60, damping: 14, delay: 0.1 }}
          >
            <div className="size-5 rounded-full border-[3px] border-surface bg-score shadow-[0_2px_8px_rgba(0,0,0,0.25)]" />
            <div className="absolute -top-7 left-1/2 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-semibold text-on-ink tnum">
              {answer.score.toFixed(2)}
            </div>
          </motion.div>
        </div>
        <div className="relative mt-2 h-4 text-[11px] font-medium text-ink-3">
          {levels.map((l) => (
            <span key={l} className="absolute -translate-x-1/2 tnum" style={{ left: `${(l / max) * 100}%` }}>
              {l}
            </span>
          ))}
        </div>
        {!manyLevels && !compact && (
          <div className="mt-1 grid gap-2 text-[11px] leading-tight text-ink-3" style={{ gridTemplateColumns: `repeat(${levels.length}, minmax(0, 1fr))` }}>
            {levels.map((l) => (
              <Tooltip key={l} className="block min-w-0" content={answer.legend[String(l)]}>
                <span className={clsx('line-clamp-2 block', l === 0 ? 'text-left' : l === max ? 'text-right' : 'text-center', l === nearest && 'font-semibold text-ink-2')}>
                  {answer.legend[String(l)]}
                </span>
              </Tooltip>
            ))}
          </div>
        )}
      </div>

      {/* Probability per level */}
      <div>
        <div className="eyebrow mb-2">Probability per level</div>
        <div className="flex h-20 items-end gap-1.5">
          {probs.map((p, i) => (
            <Tooltip key={i} className="flex h-20 flex-1" content={`Level ${levels[i]} · ${(p * 100).toFixed(1)}% · ${answer.legend[String(levels[i])]}`}>
              <div className="flex h-20 w-full flex-col items-center justify-end gap-1">
                <span className="text-[10px] font-medium text-ink-3 tnum">{p >= 0.01 ? `${Math.round(p * 100)}%` : ''}</span>
                <motion.div
                  className={clsx('w-full max-w-6 rounded-t-[4px]', i === peak ? 'bg-score' : 'bg-ink-3/35')}
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(p * 56, p > 0 ? 2 : 0)}px` }}
                  transition={{ delay: 0.15 + i * 0.04, type: 'spring', stiffness: 120, damping: 18 }}
                />
              </div>
            </Tooltip>
          ))}
        </div>
        <div className="mt-1 flex gap-1.5 border-t border-line pt-1">
          {levels.map((l) => (
            <span key={l} className="flex-1 text-center text-[10px] text-ink-3 tnum">
              {l}
            </span>
          ))}
        </div>
      </div>

      {evaluation && (
        <Badge tone={evaluation.pass ? 'good' : 'bad'} icon={evaluation.pass ? <CircleCheck className="size-3.5" /> : <CircleX className="size-3.5" />} className="self-start">
          {evaluation.pass ? `Within expected ${evaluation.expected}` : `Expected ${evaluation.expected}`}
        </Badge>
      )}
    </div>
  );
}
