import clsx from 'clsx';
import {
  AlertTriangle,
  CircleCheck,
  CircleX,
  Clock,
  Coins,
  Cpu,
  Hash,
  KeyRound,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { TestRecord } from '../../../../shared/types.ts';
import { ms, num, usd } from '../../lib/format.ts';
import { Badge, CopyButton, CountUp, Skeleton, Tooltip } from '../ui.tsx';

export function ConfidenceRing({
  value,
  label,
  tone,
  size = 96,
}: {
  value: number;
  label?: string;
  tone?: 'good' | 'warn' | 'bad';
  size?: number;
}) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = tone === 'good' ? 'var(--good)' : tone === 'warn' ? 'var(--warn)' : tone === 'bad' ? 'var(--bad)' : 'var(--accent)';
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, value))) }}
            transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.1 }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={clsx('font-semibold tracking-[-0.02em] tnum', size > 80 ? 'text-xl' : 'text-base')}>
            <CountUp value={value} format={(v) => v.toFixed(2)} />
          </span>
          <span className={clsx('font-medium text-ink-3 uppercase', size > 80 ? 'text-[10px] tracking-wide' : 'text-[8px] tracking-normal')}>confidence</span>
        </div>
      </div>
      {label && (
        <Badge tone={tone ?? 'neutral'} className="text-[11px]">
          {label}
        </Badge>
      )}
    </div>
  );
}

/** One-line technical summary of a run: status, latency, tokens, cost, model. */
export function RunMeta({ record }: { record: TestRecord }) {
  const items = [
    { icon: <Clock className="size-3.5" />, label: 'Response time', value: ms(record.latencyMs), tip: record.retries ? `${record.retries} retr${record.retries > 1 ? 'ies' : 'y'}; ${ms(record.totalMs)} in total` : 'Round trip, browser excluded' },
    { icon: <Hash className="size-3.5" />, label: 'Tokens', value: record.usage ? `${num(record.usage.input_tokens)} in · ${num(record.usage.output_tokens)} out` : '—', tip: 'Billed on input tokens only' },
    { icon: <Coins className="size-3.5" />, label: 'Cost', value: usd(record.costUsd), tip: 'Input tokens × $0.042 per million' },
    { icon: <Cpu className="size-3.5" />, label: 'Model', value: record.model ?? record.request.model, tip: 'Versioned model that answered' },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-line bg-surface-2/60 px-4 py-2.5 text-[13px]">
      <StatusPill record={record} />
      {items.map((it) => (
        <Tooltip key={it.label} content={`${it.label}: ${it.tip}`}>
          <span className="inline-flex items-center gap-1.5 text-ink-2">
            <span className="text-ink-3">{it.icon}</span>
            <span className="tnum">{it.value}</span>
          </span>
        </Tooltip>
      ))}
      {record.requestId && (
        <span className="ml-auto inline-flex items-center gap-2 text-xs text-ink-3">
          <span className="hidden font-mono sm:inline">{record.requestId.slice(0, 18)}…</span>
          <CopyButton text={record.requestId} label="Request ID" />
        </span>
      )}
    </div>
  );
}

export function StatusPill({ record }: { record: TestRecord }) {
  if (record.status === 'error')
    return (
      <Badge tone="bad" icon={<CircleX className="size-3.5" />}>
        {record.httpStatus ? `HTTP ${record.httpStatus}` : 'Error'}
      </Badge>
    );
  if (record.pass === true)
    return (
      <Badge tone="good" icon={<CircleCheck className="size-3.5" />}>
        Pass
      </Badge>
    );
  if (record.pass === false)
    return (
      <Badge tone="bad" icon={<CircleX className="size-3.5" />}>
        Fail
      </Badge>
    );
  return (
    <Badge tone="good" icon={<CircleCheck className="size-3.5" />}>
      200 OK
    </Badge>
  );
}

const ERROR_HELP: Record<string, { title: string; hint: string; icon: typeof KeyRound }> = {
  authentication_error: { title: 'Authentication failed', hint: 'The API key for this model is missing or invalid (see the exact message below).', icon: KeyRound },
  permission_denied: { title: 'Permission denied', hint: 'The key is valid but cannot use this model or endpoint.', icon: ShieldAlert },
  not_configured: { title: 'No API key configured', hint: 'See the message below for which key to set, then restart the server.', icon: KeyRound },
  model_not_found: { title: 'Model not found', hint: 'The configured model name is not valid for this account. Check OPENAI_MODEL in the server .env.', icon: AlertTriangle },
  validation_error: { title: 'Request rejected (422)', hint: 'The request body failed validation. The message below names the field.', icon: AlertTriangle },
  rate_limited: { title: 'Rate limited (429)', hint: 'Retried with backoff and still limited. Lower concurrency and try again.', icon: Clock },
  overloaded: { title: 'Overloaded (529)', hint: 'A transient capacity error. Retrying shortly usually works.', icon: Clock },
  timeout: { title: 'Timed out', hint: 'No response in time.', icon: Clock },
  network_error: { title: 'Network error', hint: 'Could not reach the model API from the local proxy.', icon: WifiOff },
  invalid_response: { title: "Model didn't return valid JSON", hint: 'The raw text it replied with is shown below.', icon: AlertTriangle },
};

export function ErrorPanel({ record }: { record: TestRecord }) {
  const e = record.error;
  const help = ERROR_HELP[e?.type ?? ''] ?? { title: 'Request failed', hint: 'See the raw response below for details.', icon: AlertTriangle };
  const Icon = help.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col gap-3 rounded-2xl border border-bad/30 bg-bad-soft p-4 sm:flex-row sm:items-start"
    >
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface text-bad-ink">
        <Icon className="size-4.5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-bad-ink">{help.title}</div>
        <p className="mt-0.5 text-[13px] text-ink-2">{help.hint}</p>
        {e?.message && <p className="mt-2 rounded-lg bg-surface/70 px-3 py-2 font-mono text-xs break-words text-ink-2">{e.type}: {e.message}</p>}
      </div>
    </motion.div>
  );
}

const STEPS = ['Sending request to the local proxy', 'Jev is evaluating the questions', 'Validating the structured response'];

/** Animated "what is happening now" panel shown while a request is in flight. */
export function Processing({ questions = 1, label }: { questions?: number; label?: string }) {
  const [step, setStep] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    const a = setTimeout(() => setStep(1), 180);
    const b = setTimeout(() => setStep(2), 900);
    const iv = setInterval(() => setElapsed(performance.now() - t0), 50);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
      clearInterval(iv);
    };
  }, []);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col gap-5" aria-live="polite">
      <div className="flex items-center gap-4">
        <div className="relative flex size-11 items-center justify-center">
          <span className="absolute inset-0 rounded-full bg-accent/20 animate-pulse-ring" />
          <span className="absolute inset-1 rounded-full border-2 border-accent/30 border-t-accent animate-spin" />
          <span className="size-2 rounded-full bg-accent" />
        </div>
        <div>
          <div className="text-[15px] font-semibold">{label ?? 'Running Jev'}</div>
          <div className="text-[13px] text-ink-3 tnum">
            {questions} question{questions === 1 ? '' : 's'} · {(elapsed / 1000).toFixed(2)} s
          </div>
        </div>
      </div>
      <ol className="flex flex-col gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2.5 text-[13px]">
            <AnimatePresence mode="wait" initial={false}>
              {i < step ? (
                <motion.span key="done" initial={{ scale: 0 }} animate={{ scale: 1 }} className="text-good-ink">
                  <CircleCheck className="size-4" />
                </motion.span>
              ) : i === step ? (
                <motion.span key="now" className="size-4 rounded-full border-2 border-accent border-t-transparent animate-spin" />
              ) : (
                <span key="wait" className="size-4 rounded-full border-2 border-line-strong" />
              )}
            </AnimatePresence>
            <span className={i <= step ? 'text-ink' : 'text-ink-3'}>{s}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-3 w-4/5" />
        <Skeleton className="h-3 w-3/5" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    </motion.div>
  );
}
