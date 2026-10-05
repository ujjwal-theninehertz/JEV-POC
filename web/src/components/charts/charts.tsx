import clsx from 'clsx';
import { BarChart3, Table2 } from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { humanize, pct } from '../../lib/format.ts';
import { Card, EmptyState, IconButton, Tooltip } from '../ui.tsx';

/* ---------------- Chart card with table view ---------------- */

export interface TableData {
  columns: string[];
  rows: (string | number)[][];
}

export function ChartCard({
  title,
  subtitle,
  controls,
  table,
  children,
  empty,
  className,
  height = 240,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  controls?: ReactNode;
  table?: TableData;
  children: ReactNode;
  empty?: ReactNode | false;
  className?: string;
  height?: number;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card
      title={title}
      subtitle={subtitle}
      className={className}
      actions={
        <>
          {controls}
          {table && (
            <IconButton label={asTable ? 'Show chart' : 'Show as table'} onClick={() => setAsTable((v) => !v)}>
              {asTable ? <BarChart3 className="size-4" /> : <Table2 className="size-4" />}
            </IconButton>
          )}
        </>
      }
    >
      {empty ? (
        <div style={{ minHeight: height }} className="flex items-center justify-center">
          {empty}
        </div>
      ) : asTable && table ? (
        <div className="overflow-auto rounded-lg border border-line" style={{ maxHeight: height + 40 }}>
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-surface-2">
              <tr>
                {table.columns.map((c, i) => (
                  <th key={c} className={clsx('px-3 py-2 text-left text-xs font-medium text-ink-3', i > 0 && 'text-right')}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-t border-line">
                  {r.map((v, j) => (
                    <td key={j} className={clsx('px-3 py-1.5', j > 0 && 'text-right tnum')}>
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ height }}>{children}</div>
      )}
    </Card>
  );
}

export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <EmptyState icon={<BarChart3 className="size-5" />} title="No data yet" className="py-4">
      {children}
    </EmptyState>
  );
}

function TipBox({ title, rows }: { title?: ReactNode; rows: { label: ReactNode; value: ReactNode; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-pop">
      {title && <div className="mb-1 font-semibold text-ink">{title}</div>}
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2 text-ink-2">
          {r.color && <span className="size-2 rounded-sm" style={{ background: r.color }} />}
          <span>{r.label}</span>
          <span className="ml-auto pl-3 font-semibold text-ink tnum">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

const axis = { stroke: 'var(--axis)', tickLine: false, axisLine: false, tick: { fill: 'var(--ink-3)', fontSize: 11 } } as const;

/* ---------------- Choice distribution ---------------- */

export function ChoiceDistributionChart({ counts, height = 240 }: { counts: Record<string, number>; height?: number }) {
  const data = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([option, count]) => ({ option, label: humanize(option), count }));
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 36, left: 4, bottom: 4 }} barCategoryGap="22%">
        <CartesianGrid horizontal={false} strokeDasharray="" />
        <XAxis type="number" allowDecimals={false} {...axis} />
        <YAxis type="category" dataKey="label" width={118} {...axis} tick={{ fill: 'var(--ink-2)', fontSize: 12 }} />
        <RTooltip
          cursor={{ fill: 'var(--surface-2)' }}
          content={({ active, payload }) =>
            active && payload?.[0] ? (
              <TipBox
                title={payload[0].payload.label}
                rows={[
                  { label: 'Selected', value: payload[0].payload.count, color: 'var(--choice)' },
                  { label: 'Share', value: pct(payload[0].payload.count / total, 1) },
                ]}
              />
            ) : null
          }
        />
        <Bar
          dataKey="count"
          fill="var(--choice)"
          radius={[0, 4, 4, 0]}
          maxBarSize={22}
          label={{ position: 'right', fill: 'var(--ink-2)', fontSize: 11 }}
          animationDuration={700}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ---------------- Probability / position histograms ---------------- */

export function binValues(values: number[], bins = 10, max = 1) {
  const width = max / bins;
  const out = Array.from({ length: bins }, (_, i) => ({ x: (i + 0.5) * width, lo: i * width, hi: (i + 1) * width, count: 0 }));
  for (const v of values) {
    // Multiply before dividing: 0.3 / 0.1 is 2.999… in floating point and would land a bin low.
    const i = Math.min(bins - 1, Math.max(0, Math.floor((v * bins) / max + 1e-9)));
    out[i].count++;
  }
  return out;
}

export function HistogramChart({
  values,
  color,
  threshold,
  max = 1,
  bins = 10,
  height = 240,
  xLabel = (n: number) => n.toFixed(1),
  unit = 'tests',
}: {
  values: number[];
  color: string;
  threshold?: number;
  max?: number;
  bins?: number;
  height?: number;
  xLabel?: (n: number) => string;
  unit?: string;
}) {
  const data = useMemo(() => binValues(values, bins, max), [values, bins, max]);
  const ticks = Array.from({ length: 6 }, (_, i) => (i * max) / 5);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 18, right: 12, left: -12, bottom: 0 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="x" type="number" domain={[0, max]} ticks={ticks} tickFormatter={xLabel} {...axis} />
        <YAxis allowDecimals={false} {...axis} />
        <RTooltip
          cursor={{ fill: 'var(--surface-2)' }}
          content={({ active, payload }) =>
            active && payload?.[0] ? (
              <TipBox
                title={`${xLabel(payload[0].payload.lo)} – ${xLabel(payload[0].payload.hi)}`}
                rows={[{ label: unit, value: payload[0].payload.count, color }]}
              />
            ) : null
          }
        />
        <Bar dataKey="count" fill={color} radius={[4, 4, 0, 0]} maxBarSize={24} animationDuration={700} />
        {threshold !== undefined && (
          <ReferenceLine
            x={threshold}
            stroke="var(--ink)"
            strokeWidth={1.5}
            label={{ value: `threshold ${threshold.toFixed(2)}`, position: 'top', fill: 'var(--ink-2)', fontSize: 11 }}
          />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ---------------- Latency timeline ---------------- */

export function LatencyChart({
  points,
  height = 240,
  p95,
}: {
  points: { i: number; latency: number; label: string; error?: boolean }[];
  height?: number;
  p95?: number | null;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={points} margin={{ top: 16, right: p95 ? 64 : 16, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="i" {...axis} tickFormatter={(v) => `#${v}`} minTickGap={24} />
        <YAxis {...axis} tickFormatter={(v) => `${v} ms`} width={64} />
        <RTooltip
          cursor={{ stroke: 'var(--line-strong)' }}
          content={({ active, payload }) =>
            active && payload?.[0] ? (
              <TipBox
                title={`Test #${payload[0].payload.i}`}
                rows={[
                  { label: payload[0].payload.label, value: '' },
                  { label: 'Response time', value: `${payload[0].payload.latency} ms`, color: 'var(--accent)' },
                ]}
              />
            ) : null
          }
        />
        {p95 ? (
          <ReferenceLine y={p95} stroke="var(--ink-3)" strokeDasharray="0" strokeWidth={1} label={{ value: `p95 ${Math.round(p95)}`, position: 'right', fill: 'var(--ink-2)', fontSize: 11 }} />
        ) : null}
        <Line
          type="monotone"
          dataKey="latency"
          stroke="var(--accent)"
          strokeWidth={2}
          dot={points.length < 60 ? { r: 3, strokeWidth: 2, stroke: 'var(--surface)', fill: 'var(--accent)' } : false}
          activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--surface)' }}
          animationDuration={700}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/* ---------------- Simple bars (accuracy by group, tests by suite) ---------------- */

export function HBarList({
  rows,
  format = (v) => String(v),
  color = 'var(--accent)',
  max,
  sub,
}: {
  rows: { key: string; label?: string; value: number; sub?: string }[];
  format?: (v: number) => string;
  color?: string;
  max?: number;
  sub?: (r: { key: string; value: number; sub?: string }) => ReactNode;
}) {
  const top = max ?? Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r, i) => (
        <li key={r.key} className="grid grid-cols-[minmax(90px,32%)_1fr_auto] items-center gap-3 text-[13px]">
          <Tooltip className="flex min-w-0" content={r.sub}>
            <span className="truncate text-ink-2">{r.label ?? humanize(r.key)}</span>
          </Tooltip>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
            <motion.div
              className="h-full rounded-full"
              style={{ background: color }}
              initial={{ width: 0 }}
              animate={{ width: `${(r.value / top) * 100}%` }}
              transition={{ delay: i * 0.04, type: 'spring', stiffness: 90, damping: 18 }}
            />
          </div>
          <span className="min-w-[56px] text-right font-medium tnum">
            {format(r.value)}
            {sub && <span className="ml-1 text-xs font-normal text-ink-3">{sub(r)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- Outcome meter ---------------- */

export function OutcomeMeter({ passed, failed, errors, unscored }: { passed: number; failed: number; errors: number; unscored: number }) {
  const total = passed + failed + errors + unscored || 1;
  const parts = [
    { key: 'Passed', value: passed, color: 'var(--good)' },
    { key: 'Failed', value: failed, color: 'var(--bad)' },
    { key: 'Errors', value: errors, color: 'var(--serious)' },
    { key: 'No expectation', value: unscored, color: 'var(--surface-3)' },
  ];
  return (
    <div>
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-surface-2">
        {parts.map(
          (p) =>
            p.value > 0 && (
              <motion.div
                key={p.key}
                className="h-full"
                style={{ background: p.color }}
                initial={{ width: 0 }}
                animate={{ width: `${(p.value / total) * 100}%` }}
                transition={{ type: 'spring', stiffness: 90, damping: 20 }}
              >
                <Tooltip className="block h-full w-full" content={`${p.key}: ${p.value} (${pct(p.value / total, 1)})`}>
                  <span className="block h-full w-full" />
                </Tooltip>
              </motion.div>
            ),
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-2">
        {parts.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm" style={{ background: p.color }} />
            {p.key} <span className="font-semibold text-ink tnum">{p.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Confusion matrix ---------------- */

export function ConfusionMatrix({ labels, matrix }: { labels: string[]; matrix: number[][] }) {
  const max = Math.max(1, ...matrix.flat());
  return (
    <div className="overflow-x-auto pr-16">
      <table className="text-xs">
        <thead>
          <tr>
            <th className="px-2 py-1 text-left text-[11px] font-medium text-ink-3">expected ↓ / predicted →</th>
            {labels.map((l) => (
              <th key={l} className="h-28 w-[42px] min-w-[42px] p-0 align-bottom">
                <div className="relative h-28 w-[42px]">
                  <span className="absolute bottom-2 left-[22px] origin-bottom-left -rotate-45 text-[11px] font-medium whitespace-nowrap text-ink-2">{humanize(l)}</span>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((row, i) => (
            <tr key={row}>
              <td className="pr-3 text-right text-[11px] font-medium whitespace-nowrap text-ink-2">{humanize(row)}</td>
              {labels.map((col, j) => {
                const v = matrix[i][j];
                const a = v / max;
                return (
                  <td key={col} className="p-[1px]">
                    <Tooltip content={`Expected ${humanize(row)} → predicted ${humanize(col)}: ${v}`}>
                      <div
                        className={clsx(
                          'flex size-10 items-center justify-center rounded-md font-semibold tnum',
                          i === j && v > 0 && 'ring-2 ring-good/60 ring-inset',
                        )}
                        style={{
                          background: v ? `color-mix(in srgb, var(--choice) ${Math.round(12 + a * 78)}%, var(--surface))` : 'var(--surface-2)',
                          color: a > 0.5 ? '#fff' : 'var(--ink-2)',
                        }}
                      >
                        {v || ''}
                      </div>
                    </Tooltip>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Strip plot (consistency) ---------------- */

export function StripPlot({ values, max = 1, color, mean }: { values: number[]; max?: number; color: string; mean?: number | null }) {
  const W = 100;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} 22`} preserveAspectRatio="none" className="h-11 w-full overflow-visible" aria-hidden>
        <line x1={0} x2={W} y1={11} y2={11} stroke="var(--axis)" strokeWidth={0.4} vectorEffect="non-scaling-stroke" />
        {mean !== null && mean !== undefined && (
          <line x1={(mean / max) * W} x2={(mean / max) * W} y1={2} y2={20} stroke="var(--ink)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {values.map((v, i) => (
        <Tooltip key={i} content={`Run ${i + 1}: ${v.toFixed(3)}`}>
          <motion.span
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 0.85 }}
            transition={{ delay: i * 0.03 }}
            className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
            style={{ left: `${(v / max) * 100}%`, top: `${50 + ((i % 5) - 2) * 9}%`, background: color }}
          />
        </Tooltip>
      ))}
      <div className="mt-1 flex justify-between text-[10px] text-ink-3 tnum">
        <span>0</span>
        <span>{(max / 2).toFixed(max === 1 ? 1 : 1)}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}

/* ---------------- Generic line (threshold sweep) ---------------- */

export function SweepChart({
  data,
  threshold,
  height = 200,
}: {
  data: { t: number; accuracy: number }[];
  threshold: number;
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 18, right: 12, left: -12, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="t" type="number" domain={[0, 1]} ticks={[0, 0.2, 0.4, 0.6, 0.8, 1]} {...axis} />
        <YAxis domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} {...axis} />
        <RTooltip
          content={({ active, payload }) =>
            active && payload?.[0] ? (
              <TipBox title={`Threshold ${Number(payload[0].payload.t).toFixed(2)}`} rows={[{ label: 'Accuracy', value: pct(payload[0].payload.accuracy, 0), color: 'var(--noul)' }]} />
            ) : null
          }
        />
        <ReferenceLine x={threshold} stroke="var(--ink)" strokeWidth={1.5} label={{ value: threshold.toFixed(2), position: 'top', fill: 'var(--ink-2)', fontSize: 11 }} />
        <Line type="stepAfter" dataKey="accuracy" stroke="var(--noul)" strokeWidth={2} dot={false} animationDuration={600} />
      </LineChart>
    </ResponsiveContainer>
  );
}
