import clsx from 'clsx';
import { ChevronRight, Columns2, Download, History, Search, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { Answer, TestRecord } from '../../../shared/types.ts';
import { Inspector } from '../components/Inspector.tsx';
import { StatusPill } from '../components/results/shared.tsx';
import { PageHeader } from '../components/Shell.tsx';
import { Badge, Button, Card, EmptyState, Modal, Skeleton, TypeTag } from '../components/ui.tsx';
import { clockTime, humanize, ms, num, stateText, usd } from '../lib/format.ts';
import { useJev } from '../lib/store.ts';

type Sort = 'newest' | 'oldest' | 'slowest' | 'fastest' | 'cost';

export function answerText(a?: Answer): string {
  if (!a) return '—';
  if (a.type === 'choice') return `${humanize(a.choice)} (${a.confidence.toFixed(2)})`;
  if (a.type === 'noul') return `${(a.noul * 100).toFixed(0)}% yes`;
  return `${a.score.toFixed(2)} / ${Object.keys(a.legend).length - 1}`;
}

export function HistoryPage() {
  const records = useJev((s) => s.records);
  const loaded = useJev((s) => s.loaded);
  const clear = useJev((s) => s.clear);
  const [q, setQ] = useState('');
  const [suite, setSuite] = useState('all');
  const [status, setStatus] = useState('all');
  const [source, setSource] = useState('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [limit, setLimit] = useState(50);
  const [open, setOpen] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [compare, setCompare] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const suites = [...new Set(records.map((r) => r.suite))];
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = records.filter((r) => {
      if (suite !== 'all' && r.suite !== suite) return false;
      if (source !== 'all' && r.source !== source) return false;
      if (status === 'error' && r.status !== 'error') return false;
      if (status === 'pass' && r.pass !== true) return false;
      if (status === 'fail' && !(r.pass === false && r.status === 'success')) return false;
      if (status === 'unscored' && !(r.pass === null && r.status === 'success')) return false;
      if (needle && !`${r.label ?? ''} ${r.caseId ?? ''} ${r.id} ${r.requestId ?? ''} ${stateText(r.request.state)} ${r.error?.message ?? ''}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    const by: Record<Sort, (a: TestRecord, b: TestRecord) => number> = {
      newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
      oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
      slowest: (a, b) => b.latencyMs - a.latencyMs,
      fastest: (a, b) => a.latencyMs - b.latencyMs,
      cost: (a, b) => (b.costUsd ?? 0) - (a.costUsd ?? 0),
    };
    return out.sort(by[sort]);
  }, [records, q, suite, status, source, sort]);

  const pair = selected.map((id) => records.find((r) => r.id === id)).filter(Boolean) as TestRecord[];
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s.slice(-1), id]));

  return (
    <>
      <PageHeader
        eyebrow="Data"
        title="Test history"
        description="Every request made from this POC, live or simulated, with the full request and response. Search, filter, compare two runs, or export everything."
        actions={
          <>
            <a href="/api/export.csv" className="inline-flex h-9.5 items-center gap-2 rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-medium shadow-soft hover:bg-surface-2">
              <Download className="size-4" /> CSV
            </a>
            <a href="/api/export.json" className="inline-flex h-9.5 items-center gap-2 rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-medium shadow-soft hover:bg-surface-2">
              <Download className="size-4" /> JSON
            </a>
            <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setConfirmClear(true)} disabled={!records.length}>
              Clear
            </Button>
          </>
        }
      />

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
            <input className="field h-9 pl-9 text-[13px]" placeholder="Search text, label, case id, request id, error…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select label="Suite" value={suite} onChange={setSuite} options={suites.map((s) => [s, humanize(s)])} />
          <Select label="Result" value={status} onChange={setStatus} options={[['pass', 'Pass'], ['fail', 'Fail'], ['unscored', 'No expectation'], ['error', 'Error']]} />
          <Select label="Source" value={source} onChange={setSource} options={[['live', 'Live'], ['simulated', 'Simulated']]} />
          <Select
            label="Sort"
            value={sort}
            onChange={(v) => setSort(v as Sort)}
            options={[['newest', 'Newest'], ['oldest', 'Oldest'], ['slowest', 'Slowest'], ['fastest', 'Fastest'], ['cost', 'Most expensive']]}
            noAll
          />
          <AnimatePresence>
            {pair.length === 2 && (
              <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
                <Button variant="primary" size="sm" icon={<Columns2 className="size-4" />} onClick={() => setCompare(true)}>
                  Compare 2
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="mb-3 text-xs text-ink-3">
          {rows.length.toLocaleString()} of {records.length.toLocaleString()} tests · tick two rows to compare them
        </div>

        {!loaded ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={<History className="size-5" />} title={records.length ? 'No tests match' : 'No tests yet'}>
            {records.length ? 'Change the filters or search.' : 'Run anything in the labs and it will be logged here with the full request and response.'}
          </EmptyState>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[880px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-xs text-ink-3">
                  <th className="w-10 pl-5" />
                  <th className="py-2 text-left font-medium">Time</th>
                  <th className="py-2 text-left font-medium">Test</th>
                  <th className="py-2 text-left font-medium">Answers</th>
                  <th className="py-2 text-right font-medium">Time taken</th>
                  <th className="py-2 text-right font-medium">Tokens</th>
                  <th className="py-2 text-right font-medium">Cost</th>
                  <th className="py-2 pr-5 text-right font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((r) => (
                  <Row key={r.id} r={r} open={open === r.id} isNew={Date.now() - new Date(r.createdAt).getTime() < 4000} checked={selected.includes(r.id)} onCheck={() => toggle(r.id)} onToggle={() => setOpen(open === r.id ? null : r.id)} />
                ))}
              </tbody>
            </table>
            {rows.length > limit && (
              <div className="flex justify-center pt-4">
                <Button onClick={() => setLimit((l) => l + 100)}>Show more ({rows.length - limit} left)</Button>
              </div>
            )}
          </div>
        )}
      </Card>

      <Modal open={compare && pair.length === 2} onClose={() => setCompare(false)} title="Compare two runs" subtitle="Differences are highlighted" wide>
        {pair.length === 2 && <Compare a={pair[0]} b={pair[1]} />}
      </Modal>

      <Modal
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Clear all test history?"
        subtitle="This deletes data/results.jsonl for every suite. Export first if you need the data."
        footer={
          <>
            <Button onClick={() => setConfirmClear(false)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={async () => {
                try {
                  await clear();
                  setSelected([]);
                  toast.success('History cleared');
                } catch (e) {
                  toast.error(`Could not clear history: ${(e as Error).message}`);
                } finally {
                  setConfirmClear(false);
                }
              }}
            >
              Delete {records.length} tests
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-2">The dashboard, labs and benchmark results will reset to empty.</p>
      </Modal>
    </>
  );
}

function Select({ label, value, onChange, options, noAll }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; noAll?: boolean }) {
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-ink-3">
      {label}
      <select className="field h-9 w-auto py-0 text-[13px]" value={value} onChange={(e) => onChange(e.target.value)}>
        {!noAll && <option value="all">All</option>}
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function Row({ r, open, isNew, checked, onCheck, onToggle }: { r: TestRecord; open: boolean; isNew: boolean; checked: boolean; onCheck: () => void; onToggle: () => void }) {
  const answers = Object.entries(r.response?.answers ?? {});
  return (
    <>
      <motion.tr
        initial={isNew ? { backgroundColor: 'var(--accent-soft)' } : false}
        animate={{ backgroundColor: 'rgba(0,0,0,0)' }}
        transition={{ duration: 1.6 }}
        onClick={onToggle}
        className={clsx('cursor-pointer border-b border-line transition-colors hover:bg-surface-2/60', open && 'bg-surface-2/60')}
      >
        <td className="pl-5" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={checked} onChange={onCheck} aria-label="Select for comparison" />
        </td>
        <td className="py-2 pr-3 text-xs whitespace-nowrap text-ink-3 tnum">
          <div className="flex items-center gap-1">
            <ChevronRight className={clsx('size-3.5 transition-transform', open && 'rotate-90')} />
            {clockTime(r.createdAt)}
          </div>
          <div className="pl-4.5">{new Date(r.createdAt).toLocaleDateString()}</div>
        </td>
        <td className="max-w-[320px] py-2 pr-3">
          <div className="flex items-center gap-1.5">
            <Badge className="h-5 text-[11px]">{humanize(r.suite)}</Badge>
            {r.source === 'simulated' && (
              <Badge tone="warn" className="h-5 text-[11px]">
                sim
              </Badge>
            )}
            <span className="truncate font-medium">{r.label ?? r.caseId ?? 'Run'}</span>
          </div>
          <div className="truncate text-xs text-ink-3">{stateText(r.request.state) || '(empty)'}</div>
        </td>
        <td className="max-w-[280px] py-2 pr-3 text-xs">
          {r.status === 'error' ? (
            <span className="text-bad-ink">
              {r.error?.type}: {r.error?.message}
            </span>
          ) : (
            answers.slice(0, 3).map(([k, a]) => (
              <div key={k} className="truncate">
                <span className="font-mono text-ink-3">{k}</span> {answerText(a)}
              </div>
            ))
          )}
          {answers.length > 3 && <div className="text-ink-3">+{answers.length - 3} more</div>}
        </td>
        <td className="py-2 pr-3 text-right text-xs tnum">{ms(r.latencyMs)}</td>
        <td className="py-2 pr-3 text-right text-xs text-ink-3 tnum">{r.usage ? num(r.usage.input_tokens) : '—'}</td>
        <td className="py-2 pr-3 text-right text-xs text-ink-3 tnum">{usd(r.costUsd)}</td>
        <td className="py-2 pr-5 text-right">
          <StatusPill record={r} />
        </td>
      </motion.tr>
      <AnimatePresence initial={false}>
        {open && (
          <tr>
            <td colSpan={8} className="border-b border-line bg-surface-2/40 p-0">
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="flex flex-col gap-3 p-5">
                  {r.evaluation && (
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(r.evaluation).map(([k, e]) => (
                        <Badge key={k} tone={e.pass ? 'good' : 'bad'}>
                          {k}: expected {e.expected}, got {e.actual}
                        </Badge>
                      ))}
                    </div>
                  )}
                  <Inspector record={r} defaultOpen />
                </div>
              </motion.div>
            </td>
          </tr>
        )}
      </AnimatePresence>
    </>
  );
}

function Compare({ a, b }: { a: TestRecord; b: TestRecord }) {
  const qids = [...new Set([...Object.keys(a.request.questions), ...Object.keys(b.request.questions)])];
  const meta: [string, (r: TestRecord) => string][] = [
    ['Suite', (r) => humanize(r.suite)],
    ['Label', (r) => r.label ?? '—'],
    ['Source', (r) => r.source],
    ['Model', (r) => r.model ?? r.request.model],
    ['Status', (r) => (r.status === 'error' ? `${r.error?.type}` : `HTTP ${r.httpStatus ?? 200}`)],
    ['Result', (r) => (r.pass === null ? 'No expectation' : r.pass ? 'Pass' : 'Fail')],
    ['Response time', (r) => ms(r.latencyMs)],
    ['Input tokens', (r) => (r.usage ? num(r.usage.input_tokens) : '—')],
    ['Cost', (r) => usd(r.costUsd)],
    ['Time', (r) => new Date(r.createdAt).toLocaleString()],
  ];
  const sameState = stateText(a.request.state) === stateText(b.request.state);
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 md:grid-cols-2">
        {[a, b].map((r, i) => (
          <div key={r.id} className={clsx('rounded-xl border p-3 text-[13px]', sameState ? 'border-line' : 'border-warn/50 bg-warn-soft/40')}>
            <div className="eyebrow mb-1">Input {i === 0 ? 'A' : 'B'}</div>
            <p className="line-clamp-6 whitespace-pre-wrap">{stateText(r.request.state) || '(empty)'}</p>
          </div>
        ))}
      </div>
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-xs text-ink-3">
            <th className="py-1.5 text-left font-medium" />
            <th className="py-1.5 text-left font-medium">A</th>
            <th className="py-1.5 text-left font-medium">B</th>
          </tr>
        </thead>
        <tbody>
          {meta.map(([label, f]) => {
            const va = f(a);
            const vb = f(b);
            return (
              <tr key={label} className="border-t border-line">
                <td className="py-1.5 pr-3 text-ink-3">{label}</td>
                <td className={clsx('py-1.5 pr-3', va !== vb && 'font-semibold')}>{va}</td>
                <td className={clsx('py-1.5', va !== vb && 'font-semibold')}>{vb}</td>
              </tr>
            );
          })}
          {qids.map((k) => {
            const qa = a.response?.answers[k];
            const qb = b.response?.answers[k];
            const va = answerText(qa);
            const vb = answerText(qb);
            const type = (qa ?? qb)?.type;
            return (
              <tr key={k} className={clsx('border-t border-line', va !== vb && 'bg-warn-soft/50')}>
                <td className="py-1.5 pr-3">
                  <span className="inline-flex items-center gap-1.5">
                    {type && <TypeTag type={type} />} <span className="font-mono text-xs">{k}</span>
                  </span>
                </td>
                <td className="py-1.5 pr-3 tnum">{va}</td>
                <td className="py-1.5 tnum">{vb}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
