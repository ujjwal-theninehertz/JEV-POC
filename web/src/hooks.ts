import { useCallback, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { BatchRequest, BatchStatus, RunInput, TestRecord } from '../../shared/types.ts';
import { api } from './lib/api.ts';
import { ms } from './lib/format.ts';
import { useJev } from './lib/store.ts';

const sleep = (t: number) => new Promise((r) => setTimeout(r, t));

/** Single request with loading state, duplicate-submit guard and toasts. */
export function useRunner() {
  const run = useJev((s) => s.run);
  const [loading, setLoading] = useState(false);
  const [record, setRecord] = useState<TestRecord | null>(null);
  const inflight = useRef(false);

  const exec = useCallback(
    async (input: RunInput, { quiet = false } = {}) => {
      if (inflight.current) return null;
      inflight.current = true;
      setLoading(true);
      const t0 = performance.now();
      try {
        const r = await run(input);
        // Keep the loading state on screen long enough to read, even for very fast answers.
        const wait = 420 - (performance.now() - t0);
        if (wait > 0) await sleep(wait);
        setRecord(r);
        if (!quiet) notify(r);
        return r;
      } catch (e) {
        toast.error((e as Error).message);
        return null;
      } finally {
        inflight.current = false;
        setLoading(false);
      }
    },
    [run],
  );

  return { exec, loading, record, setRecord };
}

export function notify(r: TestRecord) {
  if (r.status === 'error') {
    toast.error(`Request failed · ${r.error?.type ?? 'error'}`, { description: r.error?.message });
    return;
  }
  const base = `Jev answered in ${ms(r.latencyMs)}`;
  if (r.pass === true) toast.success(`${base} · Pass`);
  else if (r.pass === false) toast.warning(`${base} · Fail`, { description: 'The answer did not match the expected result.' });
  else toast.success(base);
}

/** Starts a server-side batch and follows its progress through the live event stream. */
export function useBatch(suite?: string) {
  const startBatch = useJev((s) => s.startBatch);
  const batches = useJev((s) => s.batches);
  const records = useJev((s) => s.records);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const batch: BatchStatus | null = batchId ? (batches[batchId] ?? null) : null;
  const running = starting || batch?.status === 'running';
  const batchRecords = useMemo(() => (batchId ? records.filter((r) => r.batchId === batchId) : []), [records, batchId]);

  const start = useCallback(
    async (req: BatchRequest) => {
      if (starting || running) return null;
      setStarting(true);
      try {
        const b = await startBatch(req);
        setBatchId(b.id);
        toast.message(`Started: ${b.name}`, { description: `${b.total} request${b.total === 1 ? '' : 's'} · concurrency ${b.concurrency}` });
        return b;
      } catch (e) {
        toast.error((e as Error).message);
        return null;
      } finally {
        setStarting(false);
      }
    },
    [startBatch, starting, running],
  );

  const cancel = useCallback(async () => {
    if (!batchId) return;
    await api.cancelBatch(batchId).catch(() => {});
    toast.message('Cancelling: requests already in flight will finish');
  }, [batchId]);

  const pastBatches = useMemo(
    () =>
      Object.values(batches)
        .filter((b) => !suite || b.suite === suite)
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    [batches, suite],
  );

  return { start, cancel, batch, batchId, setBatchId, running, starting, batchRecords, pastBatches };
}
