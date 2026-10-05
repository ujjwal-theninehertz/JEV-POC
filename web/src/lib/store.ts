import { create } from 'zustand';
import type { BatchRequest, BatchStatus, RunInput, ServerEvent, ServerStatus, TestRecord } from '../../../shared/types.ts';
import { api } from './api.ts';

interface JevState {
  status: ServerStatus | null;
  connected: boolean;
  loaded: boolean;
  records: TestRecord[];
  batches: Record<string, BatchStatus>;
  init: () => void;
  run: (input: RunInput) => Promise<TestRecord>;
  startBatch: (req: BatchRequest) => Promise<BatchStatus>;
  refreshStatus: () => Promise<void>;
  clear: (suite?: string) => Promise<void>;
}

let source: EventSource | null = null;

export const useJev = create<JevState>((set, get) => ({
  status: null,
  connected: false,
  loaded: false,
  records: [],
  batches: {},

  init: () => {
    if (source) return;
    get().refreshStatus();
    // Open the stream first, then take a snapshot on every (re)connect, so nothing that
    // finishes in between is missed.
    connect();
  },

  run: async (input) => {
    const record = await api.run(input);
    addRecord(record);
    return record;
  },

  startBatch: async (req) => {
    const batch = await api.batch(req);
    // The stream may already have delivered a newer status for this batch; keep it.
    set((s) => ({ batches: { ...s.batches, [batch.id]: s.batches[batch.id] ?? batch } }));
    return batch;
  },

  refreshStatus: async () => {
    try {
      set({ status: await api.status() });
    } catch {
      set({ status: null });
    }
  },

  clear: async (suite) => {
    await api.clear(suite);
    set((s) => ({ records: suite ? s.records.filter((r) => r.suite !== suite) : [] }));
  },
}));

function addRecord(record: TestRecord) {
  useJev.setState((s) => {
    if (s.records.some((r) => r.id === record.id)) return s;
    return { records: [...s.records, record] };
  });
}

function snapshot() {
  // The server's list is authoritative (it may have been cleared or restarted); only keep
  // local records newer than the request, which can race ahead of the snapshot.
  const since = new Date(Date.now() - 5000).toISOString();
  api
    .results()
    .then((records) =>
      useJev.setState((s) => {
        const ids = new Set(records.map((r) => r.id));
        return { records: [...records, ...s.records.filter((r) => !ids.has(r.id) && r.createdAt >= since)], loaded: true };
      }),
    )
    .catch(() => useJev.setState({ loaded: true }));
  api
    .batches()
    .then((list) =>
      useJev.setState((s) => {
        const merged = { ...s.batches };
        for (const b of list) if (!merged[b.id] || b.done >= merged[b.id].done) merged[b.id] = b;
        return { batches: merged };
      }),
    )
    .catch(() => {});
}

function connect() {
  source = new EventSource('/api/events');
  source.onopen = () => {
    useJev.setState({ connected: true });
    snapshot();
  };
  source.onerror = () => useJev.setState({ connected: false, loaded: true });
  source.onmessage = (msg) => {
    let ev: ServerEvent;
    try {
      ev = JSON.parse(msg.data);
    } catch {
      return;
    }
    if (ev.type === 'record') addRecord(ev.record);
    else if (ev.type === 'batch') useJev.setState((s) => ({ batches: { ...s.batches, [ev.batch.id]: ev.batch } }));
    else if (ev.type === 'status') useJev.setState({ status: ev.status });
    else if (ev.type === 'cleared')
      useJev.setState((s) => ({ records: ev.suite ? s.records.filter((r) => r.suite !== ev.suite) : [] }));
  };
}
