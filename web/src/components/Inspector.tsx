import clsx from 'clsx';
import { ChevronDown, Code2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import type { TestRecord } from '../../../shared/types.ts';
import { CopyButton, Tabs } from './ui.tsx';

const TOKEN = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false)\b|\bnull\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;

export function JsonView({ value, className, maxHeight = 420 }: { value: unknown; className?: string; maxHeight?: number }) {
  const html = useMemo(() => {
    const json = JSON.stringify(value, null, 2) ?? 'undefined';
    const escaped = json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return escaped.replace(TOKEN, (m) => {
      let cls = 'n';
      if (m.startsWith('"')) cls = m.trimEnd().endsWith(':') ? 'k' : 's';
      else if (m === 'true' || m === 'false') cls = 'b';
      else if (m === 'null') cls = 'z';
      return `<span class="${cls}">${m}</span>`;
    });
  }, [value]);
  return (
    <pre
      className={clsx('json overflow-auto rounded-xl border border-line bg-surface-2 p-4 whitespace-pre-wrap break-words', className)}
      style={{ maxHeight }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function curlFor(record: Pick<TestRecord, 'request'>): string {
  const body = JSON.stringify(record.request, null, 2).replace(/'/g, "'\\''");
  return `curl -X POST https://api.typesafe.ai/v1/systemone \\
  -H "Authorization: Bearer $TYPESAFE_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${body}'`;
}

type Tab = 'response' | 'request' | 'curl' | 'checks';

export function Inspector({ record, defaultOpen = false, title = 'Request / response inspector' }: { record: TestRecord; defaultOpen?: boolean; title?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  const [tab, setTab] = useState<Tab>(record.status === 'error' ? 'response' : 'response');

  const responseBody = record.response ?? { error: record.error, httpStatus: record.httpStatus };
  const checks = {
    httpStatus: record.httpStatus ?? null,
    requestId: record.requestId ?? null,
    model: record.model ?? null,
    latencyMs: record.latencyMs,
    totalMsIncludingRetries: record.totalMs,
    retries: record.retries,
    usage: record.usage ?? null,
    costUsd: record.costUsd ?? null,
    formatValid: record.formatValid,
    formatIssues: record.formatIssues,
    expected: record.expected ?? null,
    thresholds: record.thresholds ?? null,
    evaluation: record.evaluation ?? null,
    pass: record.pass,
    source: record.source,
  };
  const current = tab === 'response' ? responseBody : tab === 'request' ? record.request : tab === 'checks' ? checks : null;
  const copyText = tab === 'curl' ? curlFor(record) : JSON.stringify(current, null, 2);

  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 bg-surface-2/70 px-4 py-2.5 text-left text-[13px] font-medium text-ink-2 transition-colors hover:text-ink"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2">
          <Code2 className="size-4" />
          {title}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }}>
          <ChevronDown className="size-4" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="flex flex-wrap items-end justify-between gap-2 px-4 pt-2">
              <Tabs
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: 'response', label: 'Response' },
                  { value: 'request', label: 'Request' },
                  { value: 'curl', label: 'cURL' },
                  { value: 'checks', label: 'Metadata & checks' },
                ]}
              />
              <CopyButton text={copyText} className="mb-1.5" />
            </div>
            <div className="p-4 pt-3">
              {tab === 'curl' ? (
                <pre className="json overflow-auto rounded-xl border border-line bg-surface-2 p-4 whitespace-pre-wrap break-all" style={{ maxHeight: 420 }}>
                  {curlFor(record)}
                </pre>
              ) : (
                <JsonView value={current} />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
