import type { ApiErrorInfo, JsonValue, ModelCard, SystemOneRequest, SystemOneResponse } from '../shared/types.ts';

export const BASE_URL = (process.env.TYPESAFE_BASE_URL ?? 'https://api.typesafe.ai').replace(/\/+$/, '');

export interface CallResult<T> {
  ok: boolean;
  status?: number;
  requestId?: string;
  latencyMs: number;
  totalMs: number;
  retries: number;
  json?: T;
  error?: ApiErrorInfo;
}

interface CallOptions {
  timeoutMs?: number;
  maxRetries?: number;
}

const RETRYABLE = new Set([429, 500, 502, 503, 504, 529]);

async function request<T>(
  apiKey: string,
  method: 'GET' | 'POST',
  path: string,
  body: unknown,
  { timeoutMs = 30_000, maxRetries = 3 }: CallOptions = {},
): Promise<CallResult<T>> {
  const started = performance.now();
  let retries = 0;
  for (;;) {
    const attemptStart = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': 'jev-poc/1.0',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await res.text();
      const latencyMs = performance.now() - attemptStart;
      const requestId = res.headers.get('x-typesafe-request-id') ?? undefined;
      let json: unknown;
      try {
        json = text ? JSON.parse(text) : undefined;
      } catch {
        json = undefined;
      }

      if (res.ok) {
        return { ok: true, status: res.status, requestId, latencyMs, totalMs: performance.now() - started, retries, json: json as T };
      }

      if (RETRYABLE.has(res.status) && retries < maxRetries) {
        retries++;
        await sleep(backoffMs(retries, res.headers.get('retry-after')));
        continue;
      }
      return {
        ok: false,
        status: res.status,
        requestId,
        latencyMs,
        totalMs: performance.now() - started,
        retries,
        error: normalizeError(res.status, json, text),
      };
    } catch (err) {
      const latencyMs = performance.now() - attemptStart;
      const aborted = (err as Error).name === 'AbortError';
      if (retries < maxRetries && !aborted) {
        retries++;
        await sleep(backoffMs(retries, null));
        continue;
      }
      return {
        ok: false,
        latencyMs,
        totalMs: performance.now() - started,
        retries,
        error: aborted
          ? { type: 'timeout', message: `No response within ${Math.round(timeoutMs / 1000)} s` }
          : { type: 'network_error', message: (err as Error).message || 'Network request failed' },
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

function backoffMs(attempt: number, retryAfter: string | null): number {
  const header = retryAfter ? Number(retryAfter) * 1000 : NaN;
  if (Number.isFinite(header) && header > 0) return Math.min(header, 10_000);
  return Math.min(250 * 2 ** (attempt - 1), 4000) + Math.random() * 120;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

const TYPE_BY_STATUS: Record<number, string> = {
  400: 'bad_request',
  401: 'authentication_error',
  403: 'permission_denied',
  404: 'not_found',
  422: 'validation_error',
  429: 'rate_limited',
  500: 'server_error',
  529: 'overloaded',
};

/** TypeSafe returns {"detail":{"error_type","message"}} or FastAPI-style {"detail":[{loc,msg}]}. */
export function normalizeError(status: number, json: unknown, text: string): ApiErrorInfo {
  const detail = (json as { detail?: unknown } | undefined)?.detail;
  let type = TYPE_BY_STATUS[status] ?? (status >= 500 ? 'server_error' : 'http_error');
  let message = text?.slice(0, 300) || `HTTP ${status}`;

  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const d = detail as { error_type?: string; message?: string };
    if (d.error_type) type = d.error_type;
    if (d.message) message = d.message;
  } else if (Array.isArray(detail)) {
    message = detail
      .map((d: { loc?: unknown[]; msg?: string }) => `${(d.loc ?? []).join('.')}: ${d.msg ?? 'invalid'}`)
      .join('; ');
  } else if (typeof detail === 'string') {
    message = detail;
  }
  return { type, message, status, detail: (detail as JsonValue) ?? undefined };
}

export function systemOne(apiKey: string, body: SystemOneRequest, opts?: CallOptions) {
  return request<SystemOneResponse>(apiKey, 'POST', '/v1/systemone', body, opts);
}

export function listModels(apiKey: string, opts?: CallOptions) {
  return request<{ models: ModelCard[] } | ModelCard[]>(apiKey, 'GET', '/v1/models', undefined, { maxRetries: 1, ...opts });
}
