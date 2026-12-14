import type {
  BatchRequest,
  BatchStatus,
  Dataset,
  JsonValue,
  Questions,
  RunInput,
  ServerStatus,
  Source,
  TestRecord,
} from '../../../shared/types.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the local API proxy. Is `npm run dev` running?');
  }
  const text = await res.text();
  const json = text ? safeJson(text) : undefined;
  if (!res.ok) {
    const msg = (json as { error?: string } | undefined)?.error ?? `Request failed (HTTP ${res.status})`;
    throw new ApiError(res.status, msg);
  }
  return json as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export const api = {
  status: () => call<ServerStatus>('/api/status'),
  settings: (body: { mode?: Source; defaultModel?: string }) =>
    call<ServerStatus>('/api/settings', { method: 'POST', body: JSON.stringify(body) }),
  run: (input: RunInput) => call<TestRecord>('/api/run', { method: 'POST', body: JSON.stringify(input) }),
  batch: (req: BatchRequest) => call<BatchStatus>('/api/batch', { method: 'POST', body: JSON.stringify(req) }),
  cancelBatch: (id: string) => call<{ ok: boolean }>(`/api/batch/${id}/cancel`, { method: 'POST' }),
  batches: () => call<BatchStatus[]>('/api/batches'),
  results: () => call<TestRecord[]>('/api/results'),
  clear: (suite?: string) => call<{ ok: boolean }>(`/api/results${suite ? `?suite=${suite}` : ''}`, { method: 'DELETE' }),
  dataset: () => call<Dataset>('/api/dataset'),
  compare: (body: { state: JsonValue; questions: Questions; label?: string }) =>
    call<{ jev: TestRecord; llm: TestRecord }>('/api/compare', { method: 'POST', body: JSON.stringify(body) }),
};
