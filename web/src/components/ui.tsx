import clsx from 'clsx';
import { Check, Copy, Info, Loader2, X } from 'lucide-react';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import {
  type ButtonHTMLAttributes,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';

/* ---------------- Button ---------------- */

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-on-ink hover:opacity-90 shadow-soft',
  accent:
    'text-white shadow-[0_6px_20px_-8px_var(--btn-a)] bg-[linear-gradient(135deg,var(--btn-a),var(--btn-b))] hover:brightness-110',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-surface-2 shadow-soft',
  ghost: 'text-ink-2 hover:text-ink hover:bg-surface-2',
  danger: 'bg-bad-soft text-bad-ink hover:bg-bad hover:text-white',
};
const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-9.5 px-4 text-sm gap-2 rounded-[10px]',
  lg: 'h-11 px-5 text-[15px] gap-2 rounded-xl',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({ variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <motion.button
      whileTap={{ scale: disabled || loading ? 1 : 0.97 }}
      className={clsx(
        'relative inline-flex select-none items-center justify-center font-medium whitespace-nowrap transition-[background,opacity,box-shadow,color,filter] duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...(rest as object)}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </motion.button>
  );
}

export function IconButton({
  label,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <Tooltip content={label}>
      <button
        aria-label={label}
        className={clsx(
          'inline-flex size-8 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink',
          className,
        )}
        {...rest}
      >
        {children}
      </button>
    </Tooltip>
  );
}

/* ---------------- Card ---------------- */

export function Card({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClass,
  icon,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  bodyClass?: string;
  icon?: ReactNode;
}) {
  return (
    <section className={clsx('card min-w-0', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4.5">
          <div className="flex min-w-0 items-start gap-2.5">
            {icon && <div className="mt-0.5 text-ink-3">{icon}</div>}
            <div className="min-w-0">
              {title && <h3 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h3>}
              {subtitle && <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={clsx('p-5', title && 'pt-4', bodyClass)}>{children}</div>
    </section>
  );
}

/* ---------------- Badges ---------------- */

export type Tone = 'neutral' | 'accent' | 'choice' | 'noul' | 'score' | 'good' | 'warn' | 'bad';

const TONES: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2 border-line',
  accent: 'bg-accent-soft text-accent-ink border-transparent',
  choice: 'bg-choice-soft text-ink border-transparent',
  noul: 'bg-noul-soft text-ink border-transparent',
  score: 'bg-score-soft text-ink border-transparent',
  good: 'bg-good-soft text-good-ink border-transparent',
  warn: 'bg-warn-soft text-warn-ink border-transparent',
  bad: 'bg-bad-soft text-bad-ink border-transparent',
};

export function Badge({ tone = 'neutral', children, className, icon }: { tone?: Tone; children: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <span
      className={clsx(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

const TYPE_DOT: Record<string, string> = { choice: 'bg-choice', noul: 'bg-noul', score: 'bg-score' };

export function TypeTag({ type, className }: { type: 'choice' | 'noul' | 'score'; className?: string }) {
  return (
    <Badge tone={type} className={className}>
      <span className={clsx('size-1.5 rounded-full', TYPE_DOT[type])} />
      {type === 'choice' ? 'Choice' : type === 'noul' ? 'Noul' : 'Score'}
    </Badge>
  );
}

export function Dot({ tone, pulse }: { tone: 'good' | 'warn' | 'bad' | 'neutral' | 'accent'; pulse?: boolean }) {
  const color = { good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad', neutral: 'bg-ink-3', accent: 'bg-accent' }[tone];
  return (
    <span className="relative inline-flex size-2">
      {pulse && <span className={clsx('absolute inset-0 rounded-full animate-pulse-ring', color)} />}
      <span className={clsx('relative size-2 rounded-full', color)} />
    </span>
  );
}

/* ---------------- Tooltip ---------------- */

export function Tooltip({ content, children, side = 'top', className }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom'; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const id = useId();

  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({ x: r.left + r.width / 2, y: side === 'top' ? r.top - 8 : r.bottom + 8 });
  }, [open, side]);

  if (!content) return className ? <span className={className}>{children}</span> : <>{children}</>;
  return (
    <span
      ref={ref}
      className={className ?? 'inline-flex'}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      aria-describedby={open ? id : undefined}
    >
      {children}
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              id={id}
              role="tooltip"
              initial={{ opacity: 0, y: side === 'top' ? 4 : -4, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={{ duration: 0.14 }}
              style={{
                position: 'fixed',
                left: pos.x,
                top: pos.y,
                translateX: '-50%',
                translateY: side === 'top' ? '-100%' : '0%',
                zIndex: 100,
              }}
              className="pointer-events-none max-w-[280px] rounded-lg bg-ink px-2.5 py-1.5 text-xs leading-snug font-medium text-on-ink shadow-pop"
            >
              {content}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </span>
  );
}

export function InfoTip({ children }: { children: ReactNode }) {
  return (
    <Tooltip content={children}>
      <span tabIndex={0} className="inline-flex cursor-help text-ink-3 transition-colors hover:text-ink" aria-label="More info">
        <Info className="size-3.5" />
      </span>
    </Tooltip>
  );
}

/* ---------------- Segmented / Tabs ---------------- */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; hint?: string }[];
  size?: 'sm' | 'md';
  className?: string;
}) {
  const group = useId();
  return (
    <div role="radiogroup" className={clsx('inline-flex flex-wrap rounded-[10px] border border-line bg-surface-2 p-0.5', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            title={o.hint}
            onClick={() => onChange(o.value)}
            className={clsx(
              'relative rounded-lg font-medium whitespace-nowrap transition-colors',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]',
              active ? 'text-ink' : 'text-ink-3 hover:text-ink',
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${group}`}
                className="absolute inset-0 rounded-lg border border-line bg-surface shadow-soft"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: ReactNode }[];
}) {
  const group = useId();
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={clsx(
            'relative px-3 py-2 text-[13px] font-medium whitespace-nowrap transition-colors',
            t.value === value ? 'text-ink' : 'text-ink-3 hover:text-ink',
          )}
        >
          {t.label}
          {t.value === value && (
            <motion.span layoutId={`tab-${group}`} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />
          )}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ink-2 select-none">
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={clsx('relative h-5 w-9 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-surface-3')}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 600, damping: 35 }}
          className={clsx('absolute top-0.5 size-4 rounded-full bg-white shadow', checked ? 'right-0.5' : 'left-0.5')}
        />
      </button>
      {label}
    </label>
  );
}

/* ---------------- Form ---------------- */

export function Field({
  label,
  hint,
  error,
  children,
  aside,
  className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('flex min-w-0 flex-col gap-1.5', className)}>
      {(label || aside) && (
        <div className="flex items-center justify-between gap-2">
          {label && <label className="flex items-center gap-1.5 text-[13px] font-medium text-ink-2">{label}</label>}
          {aside}
        </div>
      )}
      {children}
      <AnimatePresence initial={false}>
        {error ? (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="text-xs font-medium text-bad-ink"
          >
            {error}
          </motion.p>
        ) : hint ? (
          <p className="text-xs text-ink-3">{hint}</p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* ---------------- Feedback ---------------- */

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('skeleton', className)} />;
}

export function EmptyState({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={clsx('flex flex-col items-center justify-center px-6 py-10 text-center', className)}
    >
      <div className="relative mb-4">
        <div className="absolute inset-0 rounded-2xl bg-accent opacity-15 blur-xl" />
        <div className="relative flex size-12 items-center justify-center rounded-2xl border border-line bg-surface text-accent shadow-soft">
          {icon}
        </div>
      </div>
      <h4 className="text-[15px] font-semibold">{title}</h4>
      {children && <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-ink-3">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </motion.div>
  );
}

export function Progress({ value, tone = 'accent', running, className }: { value: number; tone?: 'accent' | 'good' | 'bad'; running?: boolean; className?: string }) {
  const color = { accent: 'bg-accent', good: 'bg-good', bad: 'bg-bad' }[tone];
  return (
    <div className={clsx('relative h-2 overflow-hidden rounded-full bg-surface-3', className)}>
      <motion.div
        className={clsx('h-full rounded-full', color)}
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 24 }}
      />
      {running && (
        <div className="absolute inset-0 overflow-hidden">
          <div className="h-full w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent [animation:flow_1.4s_ease-in-out_infinite]" />
        </div>
      )}
    </div>
  );
}

export function CountUp({
  value,
  format = (n) => Math.round(n).toLocaleString(),
  className,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const mv = useMotionValue(0);
  const [text, setText] = useState(() => format(0));
  useEffect(() => mv.on('change', (v) => setText(format(v))), [mv, format]);
  useEffect(() => {
    const controls = animate(mv, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [value, mv]);
  return <span className={className}>{text}</span>;
}

export function CopyButton({ text, label = 'Copy', className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          toast.success('Copied to clipboard');
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error('Copy failed. Select the text and copy it manually.');
        }
      }}
      className={clsx(
        'inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2 text-xs font-medium text-ink-2 transition-colors hover:text-ink',
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={String(done)} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}>
          {done ? <Check className="size-3.5 text-good-ink" /> : <Copy className="size-3.5" />}
        </motion.span>
      </AnimatePresence>
      {done ? 'Copied' : label}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-surface-2 px-1 font-mono text-[10px] font-medium text-ink-3">
      {children}
    </kbd>
  );
}

/* ---------------- Overlays ---------------- */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide,
  full,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** A bit wider than the default (good for a table or a comparison). */
  wide?: boolean;
  /** A near-fullscreen panel with a fixed height, for content-heavy results. */
  full?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6">
          <motion.div
            className="absolute inset-0 bg-black/40 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className={clsx(
              'relative flex w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl',
              full ? 'h-[94vh] sm:h-[90vh] sm:w-[95vw] sm:max-w-[1600px]' : clsx('max-h-[92vh]', wide ? 'sm:max-w-5xl' : 'sm:max-w-lg'),
            )}
          >
            <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold">{title}</h2>
                {subtitle && <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p>}
              </div>
              <IconButton label="Close" onClick={onClose}>
                <X className="size-4" />
              </IconButton>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface-2/60 px-5 py-3">{footer}</footer>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
  icon,
  tip,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'good' | 'bad' | 'warn';
  icon?: ReactNode;
  tip?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink-3">
        {icon}
        {label}
        {tip && <InfoTip>{tip}</InfoTip>}
      </div>
      <div
        className={clsx(
          'mt-1 truncate text-[22px] font-semibold tracking-[-0.02em]',
          tone === 'good' && 'text-good-ink',
          tone === 'bad' && 'text-bad-ink',
          tone === 'warn' && 'text-warn-ink',
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 truncate text-xs text-ink-3">{sub}</div>}
    </div>
  );
}
