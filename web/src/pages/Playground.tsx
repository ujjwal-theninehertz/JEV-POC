import clsx from 'clsx';
import {
  Braces,
  CheckCircle2,
  CircleAlert,
  CircleX,
  Clock,
  Coins,
  Cpu,
  Globe,
  Hash,
  Headset,
  ListChecks,
  Monitor,
  RotateCcw,
  Send,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  ToggleRight,
  Wand2,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import type { JsonValue, Questions, TestRecord } from '../../../shared/types.ts';
import { summarize } from '../../../shared/metrics.ts';
import { curlFor, JsonView } from '../components/Inspector.tsx';
import { AnswerCard } from '../components/results/AnswerCard.tsx';
import { ErrorPanel, Processing } from '../components/results/shared.tsx';
import { Badge, CopyButton, CountUp, Kbd, Tabs, Tooltip, TypeTag } from '../components/ui.tsx';
import { useRunner } from '../hooks.ts';
import { clockTime, ms, num, usd } from '../lib/format.ts';
import { MULTI_PRESETS } from '../lib/presets.ts';
import { useJev } from '../lib/store.ts';

interface Example {
  id: string;
  name: string;
  hint: string;
  icon: typeof Headset;
  tint: string;
  body: { state: JsonValue; questions: Questions };
}

const EXAMPLES: Example[] = [
  {
    id: 'quickstart',
    name: 'Stripe ticket',
    hint: 'TypeSafe quickstart',
    icon: Zap,
    tint: 'from-[#6d5dfc] to-[#2a78d6]',
    body: {
      state: "Hi, I've been trying to connect my Stripe account for 3 days and the integration keeps failing. I'm losing sales. Please help ASAP.",
      questions: {
        department: {
          type: 'choice',
          instructions: 'Which team should handle this',
          criteria: { billing: 'Payment or subscription issues', technical: 'Bugs or integration problems', sales: 'Pricing or account questions' },
        },
        frustration: { type: 'score', instructions: 'How frustrated the customer appears', criteria: ['Calm, just stating facts', 'Frustrated but civil', 'Very angry, strong language'] },
        is_urgent: { type: 'noul', instructions: 'The message conveys urgency or time-sensitivity' },
      },
    },
  },
  ...MULTI_PRESETS.map((p, i) => ({
    id: p.id,
    name: p.name,
    hint: p.hint,
    icon: [Headset, ShieldAlert, Sparkles][i] ?? Sparkles,
    tint: ['from-[#1baf7a] to-[#2a78d6]', 'from-[#eb6834] to-[#d03b3b]', 'from-[#eda100] to-[#eb6834]'][i] ?? 'from-[#6d5dfc] to-[#2a78d6]',
    body: { state: p.state, questions: p.questions },
  })),
];

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

type Parsed = { ok: true; state: JsonValue; questions: Questions; model?: string } | { ok: false; error: string };

function parseBody(text: string): Parsed {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: (e as Error).message.replace(/^JSON\.parse: /, '') };
  }
  const b = v as { state?: JsonValue; questions?: Questions; model?: string };
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { ok: false, error: 'The body must be a JSON object.' };
  if (b.state === undefined) return { ok: false, error: 'Add a "state" field: the text Jev should judge.' };
  if (typeof b.state === 'string' && !b.state.trim()) return { ok: false, error: '"state" is empty.' };
  if (!b.questions || typeof b.questions !== 'object' || !Object.keys(b.questions).length) return { ok: false, error: 'Add at least one entry under "questions".' };
  for (const [k, q] of Object.entries(b.questions)) {
    if (!q || !['choice', 'noul', 'score'].includes((q as { type?: string }).type ?? '')) return { ok: false, error: `questions.${k}: type must be choice, noul or score.` };
  }
  return { ok: true, state: b.state, questions: b.questions, model: typeof b.model === 'string' ? b.model : undefined };
}

export function PlaygroundPage() {
  const status = useJev((s) => s.status);
  const records = useJev((s) => s.records);
  const [exampleId, setExampleId] = useState<string | null>('quickstart');
  const [body, setBody] = useState(() => pretty(EXAMPLES[0].body));
  const [reqTab, setReqTab] = useState<'body' | 'curl'>('body');
  const [resTab, setResTab] = useState<'answers' | 'json' | 'details'>('answers');
  const { exec, loading, record, setRecord } = useRunner();
  const gutter = useRef<HTMLDivElement>(null);

  const parsed = useMemo(() => parseBody(body), [body]);
  const history = useMemo(() => records.filter((r) => r.suite === 'setup'), [records]);
  const stats = useMemo(() => summarize(history), [history]);
  const live = status?.mode === 'live';
  const lines = body.split('\n').length;
  const model = (parsed.ok && parsed.model) || status?.defaultModel || 'jev-latest';

  const counts = parsed.ok
    ? Object.values(parsed.questions).reduce<Record<string, number>>((a, q) => ((a[q.type] = (a[q.type] ?? 0) + 1), a), {})
    : {};

  const send = () => {
    if (!parsed.ok || loading) return;
    setResTab('answers');
    const ex = EXAMPLES.find((e) => e.id === exampleId);
    exec({ suite: 'setup', label: ex ? `Playground · ${ex.name}` : 'Playground · custom request', state: parsed.state, questions: parsed.questions, model: parsed.model });
  };

  const load = (r: TestRecord) => {
    setRecord(r);
    setBody(pretty({ state: r.request.state, questions: r.request.questions }));
    setExampleId(null);
  };

  return (
    <>
      {/* ---------- Hero ---------- */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="mesh relative mb-6 overflow-hidden rounded-3xl p-6 text-white shadow-pop sm:p-8"
      >
        <div className="mesh-grid pointer-events-none absolute inset-0" />
        <div className="relative grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-end">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium backdrop-blur">
                <span className={clsx('size-1.5 rounded-full', live ? 'bg-[#4cd06a]' : 'bg-[#fab219]')} />
                {live ? 'Live · Jev API' : 'Simulator'}
              </span>
              <span className="rounded-full bg-white/12 px-3 py-1 font-mono text-xs backdrop-blur">POST /v1/systemone</span>
            </div>
            <h1 className="text-[32px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">Request playground</h1>
            <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-white/75">
              Write a request, send it to Jev, and see every typed answer, the raw JSON, timing, tokens and cost. Pick an example below or edit the body yourself.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <HeroStat icon={<Send className="size-4" />} label="Requests sent" value={<CountUp value={stats.total} />} />
            <HeroStat icon={<Clock className="size-4" />} label="Avg response" value={stats.latency.avg ? <CountUp value={stats.latency.avg} format={(v) => `${Math.round(v)} ms`} /> : '—'} />
            <HeroStat icon={<CheckCircle2 className="size-4" />} label="Success rate" value={stats.total ? <CountUp value={(stats.success / stats.total) * 100} format={(v) => `${v.toFixed(0)}%`} /> : '—'} />
            <HeroStat icon={<Coins className="size-4" />} label="Total cost" value={usd(stats.costUsd)} />
          </div>
        </div>
      </motion.section>

      {/* ---------- Examples ---------- */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {EXAMPLES.map((ex, i) => {
          const Icon = ex.icon;
          const active = ex.id === exampleId;
          const types = Object.values(ex.body.questions).map((q) => q.type);
          return (
            <motion.button
              key={ex.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 + i * 0.05 }}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                setExampleId(ex.id);
                setBody(pretty(ex.body));
              }}
              className={clsx(
                'card group relative overflow-hidden p-4 text-left transition-shadow hover:shadow-card',
                active && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
              )}
            >
              <div className={clsx('absolute inset-x-0 top-0 h-1 bg-gradient-to-r', ex.tint)} />
              <div className="flex items-start gap-3">
                <span className={clsx('flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-soft', ex.tint)}>
                  <Icon className="size-4.5" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold">{ex.name}</div>
                  <div className="truncate text-xs text-ink-3">{ex.hint}</div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1">
                {types.map((t, j) => (
                  <span key={j} className={clsx('h-1.5 w-5 rounded-full', t === 'choice' ? 'bg-choice' : t === 'noul' ? 'bg-noul' : 'bg-score')} />
                ))}
                <span className="ml-1 text-[11px] text-ink-3">{types.length} questions</span>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* ---------- Pipeline ---------- */}
      <Pipeline loading={loading} record={record} questionCount={parsed.ok ? Object.keys(parsed.questions).length : 0} live={live} />

      {/* ---------- Request / response ---------- */}
      <div className="flex flex-col gap-6">
        {/* Request */}
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="code-dark flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-white/5 shadow-pop">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex gap-1.5">
                <span className="size-2.5 rounded-full bg-[#ff5f57]" />
                <span className="size-2.5 rounded-full bg-[#febc2e]" />
                <span className="size-2.5 rounded-full bg-[#28c840]" />
              </span>
              <span className="rounded-md bg-[#1baf7a]/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#7ee2b8]">POST</span>
              <span className="font-mono text-xs text-white/60">/v1/systemone</span>
            </div>
            <div className="flex rounded-lg bg-white/6 p-0.5">
              {(['body', 'curl'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setReqTab(t)}
                  className={clsx('relative h-7 rounded-md px-3 text-xs font-medium transition-colors', reqTab === t ? 'text-white' : 'text-white/50 hover:text-white/80')}
                >
                  {reqTab === t && <motion.span layoutId="req-tab" className="absolute inset-0 rounded-md bg-white/12" />}
                  <span className="relative flex items-center gap-1.5">
                    {t === 'body' ? <Braces className="size-3.5" /> : <Terminal className="size-3.5" />}
                    {t === 'body' ? 'Body' : 'cURL'}
                  </span>
                </button>
              ))}
            </div>
          </header>

          <AnimatePresence mode="wait" initial={false}>
            {reqTab === 'body' ? (
              <motion.div key="body" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex h-[320px] sm:h-[420px]">
                <div ref={gutter} className="w-11 shrink-0 overflow-hidden border-r border-white/6 py-4 text-right font-mono text-[12px] leading-[1.65] text-white/25 select-none">
                  {Array.from({ length: lines }, (_, i) => (
                    <div key={i} className="pr-3">
                      {i + 1}
                    </div>
                  ))}
                </div>
                <textarea
                  value={body}
                  spellCheck={false}
                  aria-label="Request body JSON"
                  aria-invalid={!parsed.ok}
                  onChange={(e) => {
                    setBody(e.target.value);
                    setExampleId(null);
                  }}
                  onScroll={(e) => gutter.current && (gutter.current.scrollTop = e.currentTarget.scrollTop)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      send();
                    }
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const { selectionStart: a, selectionEnd: b } = el;
                      setBody(body.slice(0, a) + '  ' + body.slice(b));
                      requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
                    }
                  }}
                  className="h-full min-w-0 flex-1 resize-none bg-transparent px-4 py-4 font-mono text-[12.5px] leading-[1.65] whitespace-pre text-[#dfe3f5] outline-none"
                />
              </motion.div>
            ) : (
              <motion.div key="curl" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative h-[320px] overflow-auto p-4 sm:h-[420px]">
                <div className="absolute top-3 right-3">
                  <CopyButton text={parsed.ok ? curlFor({ request: { state: parsed.state, questions: parsed.questions, model } }) : ''} label="Copy cURL" className="border-white/10 bg-white/8 text-white/80 hover:text-white" />
                </div>
                <pre className="font-mono text-[12px] leading-[1.7] break-all whitespace-pre-wrap text-[#dfe3f5]">
                  {parsed.ok ? curlFor({ request: { state: parsed.state, questions: parsed.questions, model } }) : '# Fix the JSON body to generate a cURL command.'}
                </pre>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Parsed summary + actions */}
          <div className="border-t border-white/8 px-4 py-3">
            <AnimatePresence mode="wait" initial={false}>
              {parsed.ok ? (
                <motion.div key="ok" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-[#7ee2b8]">
                    <CheckCircle2 className="size-3.5" /> Valid request
                  </span>
                  <span className="text-white/30">·</span>
                  <span className="text-white/60">{model}</span>
                  {(['choice', 'noul', 'score'] as const).map(
                    (t) =>
                      counts[t] && (
                        <span key={t} className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2 py-0.5 text-white/80">
                          <span className={clsx('size-1.5 rounded-full', t === 'choice' ? 'bg-choice' : t === 'noul' ? 'bg-noul' : 'bg-score')} />
                          {counts[t]} {t === 'choice' ? 'Choice' : t === 'noul' ? 'Noul' : 'Score'}
                        </span>
                      ),
                  )}
                </motion.div>
              ) : (
                <motion.div key="err" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-start gap-1.5 text-xs text-[#ff9a9a]">
                  <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {parsed.error}
                </motion.div>
              )}
            </AnimatePresence>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <motion.button
                whileHover={parsed.ok && !loading ? { scale: 1.02 } : undefined}
                whileTap={parsed.ok && !loading ? { scale: 0.97 } : undefined}
                onClick={send}
                disabled={!parsed.ok || loading}
                className="relative inline-flex h-12 flex-1 items-center justify-center gap-2 overflow-hidden rounded-xl bg-[linear-gradient(135deg,var(--btn-a),var(--btn-b))] px-5 text-[15px] font-semibold text-white shadow-[0_10px_30px_-10px_var(--btn-a)] transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading && <span className="beam opacity-60" />}
                <motion.span animate={loading ? { x: [0, 4, 0] } : { x: 0 }} transition={{ repeat: loading ? Infinity : 0, duration: 0.8 }} className="relative">
                  <Send className="size-4" />
                </motion.span>
                <span className="relative">{loading ? 'Sending…' : 'Send request'}</span>
              </motion.button>
              <ToolButton
                icon={<Wand2 className="size-3.5" />}
                label="Format"
                disabled={!parsed.ok}
                onClick={() => {
                  try {
                    setBody(pretty(JSON.parse(body)));
                  } catch {
                    // invalid JSON: nothing to format
                  }
                }}
              />
              <ToolButton
                icon={<RotateCcw className="size-3.5" />}
                label="Reset"
                onClick={() => {
                  const ex = EXAMPLES.find((e) => e.id === (exampleId ?? 'quickstart')) ?? EXAMPLES[0];
                  setBody(pretty(ex.body));
                  setExampleId(ex.id);
                }}
              />
              <span className="ml-auto hidden items-center gap-1 text-[11px] text-white/40 sm:inline-flex">
                <Kbd>⌘</Kbd>
                <Kbd>↵</Kbd> send
              </span>
            </div>
          </div>
        </motion.section>

        {/* Response */}
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="card flex w-full min-w-0 flex-col overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
            <div className="flex items-center gap-2.5">
              <span className="text-[15px] font-semibold">Response</span>
              <AnimatePresence mode="wait">
                {record && !loading && (
                  <motion.span key={record.id} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                    {record.status === 'success' ? (
                      <Badge tone="good" icon={<CheckCircle2 className="size-3.5" />}>
                        {record.httpStatus ?? 200} OK
                      </Badge>
                    ) : (
                      <Badge tone="bad" icon={<CircleX className="size-3.5" />}>
                        {record.httpStatus ? `HTTP ${record.httpStatus}` : 'Error'}
                      </Badge>
                    )}
                  </motion.span>
                )}
              </AnimatePresence>
              {record?.source === 'simulated' && !loading && <Badge tone="warn">simulated</Badge>}
            </div>
            {record && !loading && (
              <Tabs
                value={resTab}
                onChange={setResTab}
                tabs={[
                  { value: 'answers', label: 'Answers' },
                  { value: 'json', label: 'JSON' },
                  { value: 'details', label: 'Details' },
                ]}
              />
            )}
          </header>

          {record && !loading && <MetricsStrip record={record} />}

          <div className="min-h-[300px] flex-1 p-5">
            <AnimatePresence mode="wait">
              {loading ? (
                <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Processing questions={parsed.ok ? Object.keys(parsed.questions).length : 1} label="Jev is evaluating your request" />
                </motion.div>
              ) : !record ? (
                <EmptyResponse key="empty" />
              ) : record.status === 'error' ? (
                <motion.div key={`${record.id}-err`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-4">
                  <ErrorPanel record={record} />
                  <div className="code-dark rounded-xl p-1">
                    <JsonView value={{ httpStatus: record.httpStatus, error: record.error, requestId: record.requestId }} maxHeight={260} />
                  </div>
                </motion.div>
              ) : resTab === 'answers' ? (
                <motion.div
                  key={`${record.id}-answers`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  // One row: a column per answer, scrolling sideways when the screen is narrow.
                  className="-mx-5 grid snap-x gap-4 overflow-x-auto px-5 pb-2"
                  style={{ gridTemplateColumns: `repeat(${Object.keys(record.response?.answers ?? {}).length || 1}, minmax(255px, 1fr))` }}
                >
                  {Object.entries(record.response?.answers ?? {}).map(([qid, a], i) => (
                    <div key={qid} className="min-w-0 snap-start">
                      <AnswerCard qid={qid} answer={a} record={record} index={i} />
                    </div>
                  ))}
                </motion.div>
              ) : resTab === 'json' ? (
                <motion.div key={`${record.id}-json`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="code-dark relative rounded-xl p-1">
                  <div className="absolute top-3 right-3 z-10">
                    <CopyButton text={pretty(record.response)} className="border-white/10 bg-white/8 text-white/80 hover:text-white" />
                  </div>
                  <JsonView value={record.response} maxHeight={560} />
                </motion.div>
              ) : (
                <motion.div key={`${record.id}-details`} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <Details record={record} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.section>
      </div>

      {/* ---------- Recent requests ---------- */}
      {history.length > 0 && <RecentStrip history={history} activeId={record?.id} onPick={load} />}
    </>
  );
}

function HeroStat({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/8 p-3.5 backdrop-blur-md">
      <div className="flex items-center gap-1.5 text-xs text-white/60">
        {icon}
        {label}
      </div>
      <div className="mt-1.5 text-[22px] font-semibold tracking-[-0.02em] tnum">{value}</div>
    </div>
  );
}

function ToolButton({ icon, label, onClick, disabled }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/6 px-3 text-xs font-medium text-white/80 transition-colors hover:bg-white/12 hover:text-white disabled:opacity-40"
    >
      {icon}
      {label}
    </button>
  );
}

/** You → proxy → TypeSafe → Jev, with a pulse that travels while the request is in flight. */
function Pipeline({ loading, record, questionCount, live }: { loading: boolean; record: TestRecord | null; questionCount: number; live: boolean }) {
  const failed = !loading && record?.status === 'error';
  const done = !loading && record?.status === 'success';
  const nodes = [
    { icon: Monitor, title: 'Your request', sub: `${questionCount} question${questionCount === 1 ? '' : 's'}` },
    { icon: Server, title: 'Local proxy', sub: 'adds the API key' },
    { icon: Globe, title: live ? 'api.typesafe.ai' : 'Simulator', sub: live ? 'POST /v1/systemone' : 'local heuristic' },
    { icon: Cpu, title: record?.model ?? 'Jev 1.13', sub: 'typed answers' },
  ];
  return (
    <div className="card mb-6 overflow-hidden px-4 py-4 sm:px-6">
      <div className="flex items-center gap-2 sm:gap-3">
        {nodes.map((n, i) => {
          const Icon = n.icon;
          const isLast = i === nodes.length - 1;
          const bad = failed && isLast;
          return (
            <div key={n.title} className={clsx('flex min-w-0 items-center gap-2 sm:gap-3', !isLast && 'flex-1')}>
              <motion.div
                animate={loading ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                transition={{ repeat: loading ? Infinity : 0, duration: 1.1, delay: i * 0.2 }}
                className="flex min-w-0 items-center gap-2.5"
              >
                <span
                  className={clsx(
                    'relative flex size-10 shrink-0 items-center justify-center rounded-xl border transition-colors',
                    bad ? 'border-bad/40 bg-bad-soft text-bad-ink' : done ? 'border-good/30 bg-good-soft text-good-ink' : loading ? 'border-accent/40 bg-accent-soft text-accent-ink' : 'border-line bg-surface-2 text-ink-2',
                  )}
                >
                  <Icon className="size-4.5" />
                  {done && (
                    <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.08 }} className="absolute -right-1 -bottom-1 rounded-full bg-surface">
                      <CheckCircle2 className="size-3.5 text-good" />
                    </motion.span>
                  )}
                </span>
                <span className="hidden min-w-0 md:block">
                  <span className="block truncate text-[13px] font-semibold">{n.title}</span>
                  <span className="block truncate text-[11px] text-ink-3">{n.sub}</span>
                </span>
              </motion.div>
              {!isLast && (
                <div className="relative h-1 min-w-6 flex-1 overflow-hidden rounded-full bg-surface-3">
                  {loading && <span className="beam" style={{ animationDelay: `${i * 0.25}s` }} />}
                  {done && <motion.span className="absolute inset-y-0 left-0 rounded-full bg-good" initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ delay: i * 0.1, duration: 0.4 }} />}
                  {failed && <span className="absolute inset-0 rounded-full bg-bad/50" />}
                </div>
              )}
            </div>
          );
        })}
        <AnimatePresence>
          {record && !loading && (
            <motion.div initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="ml-1 hidden shrink-0 sm:block">
              <Badge tone={failed ? 'bad' : 'accent'} icon={<Clock className="size-3.5" />}>
                {ms(record.latencyMs)}
              </Badge>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function MetricsStrip({ record }: { record: TestRecord }) {
  const items = [
    { icon: Clock, label: 'Response time', value: ms(record.latencyMs), color: 'text-accent-ink' },
    { icon: Hash, label: 'Tokens in / out', value: record.usage ? `${num(record.usage.input_tokens)} / ${num(record.usage.output_tokens)}` : '—', color: 'text-choice' },
    { icon: Coins, label: 'Cost', value: usd(record.costUsd), color: 'text-noul' },
    { icon: Cpu, label: 'Model', value: record.model ?? record.request.model, color: 'text-score' },
  ];
  return (
    <div className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-4">
      {items.map((it, i) => {
        const Icon = it.icon;
        return (
          <motion.div key={it.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="bg-surface px-4 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
              <Icon className={clsx('size-3.5', it.color)} />
              {it.label}
            </div>
            <div className="mt-0.5 truncate text-[14px] font-semibold tnum">{it.value}</div>
          </motion.div>
        );
      })}
    </div>
  );
}

function Details({ record }: { record: TestRecord }) {
  const asked = Object.keys(record.request.questions);
  const got = Object.keys(record.response?.answers ?? {});
  const checks = [
    { ok: asked.every((k) => got.includes(k)), label: `All ${asked.length} answers returned, keyed by question id` },
    { ok: asked.every((k) => record.response?.answers[k]?.type === record.request.questions[k].type), label: 'Each answer has the type that was asked' },
    { ok: record.formatValid, label: record.formatValid ? 'Probabilities sum to 1 and values are in range' : record.formatIssues.join('; ') },
    { ok: Boolean(record.usage), label: 'Token usage reported' },
  ];
  const inTok = record.usage?.input_tokens ?? 0;
  const outTok = record.usage?.output_tokens ?? 0;
  const rows: [string, ReactNode][] = [
    ['Request ID', record.requestId ? <span className="inline-flex items-center gap-2 font-mono text-xs">{record.requestId}<CopyButton text={record.requestId} label="Copy" /></span> : '—'],
    ['HTTP status', record.httpStatus ?? '—'],
    ['Model requested → answered', `${record.request.model} → ${record.model ?? '—'}`],
    ['Response time', `${ms(record.latencyMs)}${record.retries ? ` (${record.retries} retries, ${ms(record.totalMs)} total)` : ''}`],
    ['Cost', `${usd(record.costUsd)} · input tokens × $0.042 per million`],
    ['Sent at', new Date(record.createdAt).toLocaleString()],
  ];
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-2 sm:grid-cols-2">
        {checks.map((c, i) => (
          <motion.div
            key={c.label}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.06 }}
            className={clsx('flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[13px]', c.ok ? 'border-good/25 bg-good-soft' : 'border-bad/30 bg-bad-soft')}
          >
            {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-good-ink" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-bad-ink" />}
            <span>{c.label}</span>
          </motion.div>
        ))}
      </div>
      <div>
        <div className="eyebrow mb-2">Tokens</div>
        <div className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-surface-2">
          <motion.div className="h-full bg-choice" initial={{ width: 0 }} animate={{ width: `${(inTok / Math.max(1, inTok + outTok)) * 100}%` }} transition={{ type: 'spring', stiffness: 90, damping: 18 }} />
          <motion.div className="h-full bg-ink-3/40" initial={{ width: 0 }} animate={{ width: `${(outTok / Math.max(1, inTok + outTok)) * 100}%` }} transition={{ type: 'spring', stiffness: 90, damping: 18, delay: 0.1 }} />
        </div>
        <div className="mt-2 flex gap-4 text-xs text-ink-2">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm bg-choice" /> Input {num(inTok)} (billed)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm bg-ink-3/40" /> Output {num(outTok)} (free)
          </span>
        </div>
      </div>
      <dl className="divide-y divide-line rounded-xl border border-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]">
            <dt className="text-ink-3">{k}</dt>
            <dd className="text-right font-medium tnum">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function EmptyResponse() {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex h-full min-h-[280px] flex-col items-center justify-center py-6 text-center">
      <div className="relative mb-6 flex size-28 items-center justify-center">
        <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle,var(--accent-soft),transparent_70%)]" />
        <div className="float-y relative flex size-14 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,var(--btn-a),var(--btn-b))] text-white shadow-pop">
          <Send className="size-6" />
        </div>
        {[
          { c: 'bg-choice', icon: ListChecks, d: '0s' },
          { c: 'bg-noul', icon: ToggleRight, d: '-2.6s' },
          { c: 'bg-score', icon: SlidersHorizontal, d: '-5.2s' },
        ].map(({ c, icon: I, d }) => (
          <span key={c} className={clsx('absolute flex size-7 items-center justify-center rounded-lg text-white shadow-soft', c)} style={{ animation: `orbit 8s linear infinite`, animationDelay: d }}>
            <I className="size-3.5" />
          </span>
        ))}
      </div>
      <h3 className="text-[16px] font-semibold">Send a request to see Jev's answer</h3>
      <p className="mt-1.5 max-w-sm text-[13px] text-ink-3">Every Choice, Noul and Score answer appears here as a card, with the raw JSON, timing, token usage and cost.</p>
      <div className="mt-4 flex items-center gap-2">
        <TypeTag type="choice" />
        <TypeTag type="noul" />
        <TypeTag type="score" />
      </div>
    </motion.div>
  );
}

function RecentStrip({ history, activeId, onPick }: { history: TestRecord[]; activeId?: string; onPick: (r: TestRecord) => void }) {
  const recent = history.slice(-12).reverse();
  const lat = history.filter((r) => r.status === 'success').slice(-30).map((r) => r.latencyMs);
  const max = Math.max(1, ...lat);
  const min = Math.min(...lat, max);
  const pts = lat.map((v, i) => `${(i / Math.max(1, lat.length - 1)) * 100},${28 - ((v - min) / Math.max(1, max - min)) * 24}`).join(' ');
  return (
    <section className="card mt-6 p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold">Recent requests</h3>
          <p className="text-[13px] text-ink-3">Click one to reload its request and response</p>
        </div>
        {lat.length > 1 && (
          <Tooltip content={`Response time of the last ${lat.length} requests: ${Math.round(min)}–${Math.round(max)} ms`}>
            <div className="flex items-center gap-3">
              <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-40" aria-hidden>
                <defs>
                  <linearGradient id="spark" x1="0" x2="1">
                    <stop offset="0" stopColor="var(--choice)" />
                    <stop offset="1" stopColor="var(--accent-2)" />
                  </linearGradient>
                </defs>
                <polyline points={pts} fill="none" stroke="url(#spark)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
              <span className="text-xs text-ink-3 tnum">{Math.round(lat[lat.length - 1])} ms latest</span>
            </div>
          </Tooltip>
        )}
      </div>
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
        <AnimatePresence initial={false}>
          {recent.map((r) => {
            const first = Object.entries(r.response?.answers ?? {})[0];
            return (
              <motion.button
                key={r.id}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                whileHover={{ y: -2 }}
                onClick={() => onPick(r)}
                className={clsx(
                  'relative w-52 shrink-0 overflow-hidden rounded-xl border bg-surface-2/60 p-3 text-left transition-colors hover:border-line-strong',
                  activeId === r.id ? 'border-accent ring-1 ring-accent' : 'border-line',
                )}
              >
                <span className={clsx('absolute inset-y-0 left-0 w-1', r.status === 'success' ? 'bg-good' : 'bg-bad')} />
                <div className="flex items-center justify-between gap-2 pl-1.5 text-[11px] text-ink-3 tnum">
                  <span>{clockTime(r.createdAt)}</span>
                  <span>{ms(r.latencyMs)}</span>
                </div>
                <div className="mt-1 truncate pl-1.5 text-[13px] font-medium">{(r.label ?? 'Request').replace(/^Playground · /, '')}</div>
                <div className="truncate pl-1.5 text-xs text-ink-3">
                  {r.status === 'error'
                    ? r.error?.type
                    : first
                      ? `${first[0]}: ${first[1].type === 'choice' ? first[1].choice : first[1].type === 'noul' ? `${Math.round(first[1].noul * 100)}% yes` : first[1].score.toFixed(2)}`
                      : '—'}
                </div>
              </motion.button>
            );
          })}
        </AnimatePresence>
      </div>
    </section>
  );
}
