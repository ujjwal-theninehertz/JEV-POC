// Minimal OpenAI Chat Completions client: just enough to run the Jev-vs-LLM comparison.
// Mirrors server/typesafe.ts (same retry/backoff shape), but speaks OpenAI's request/error format.

import type { ApiErrorInfo } from '../shared/types.ts';
import type { CallResult } from './typesafe.ts';

export const OPENAI_BASE_URL = (process.env.OPENAI_BASE_URL ?? 'https://api.openai.com').replace(/\/+$/, '');

const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  response_format?: { type: 'json_object' };
}

export interface ChatCompletionResponse {
  model: string;
  choices: { message: { content: string | null }; finish_reason: string }[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    completion_tokens_details?: { reasoning_tokens?: number };
  };
}

export async function chatComplete(apiKey: string, body: ChatCompletionRequest, { timeoutMs = 45_000, maxRetries = 3 } = {}): Promise<CallResult<ChatCompletionResponse>> {
  const started = performance.now();
  let retries = 0;
  for (;;) {
    const attemptStart = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${OPENAI_BASE_URL}/v1/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'User-Agent': 'jev-poc/1.0' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await res.text();
      const latencyMs = performance.now() - attemptStart;
      const requestId = res.headers.get('x-request-id') ?? undefined;
      let json: unknown;
      try {
        json = text ? JSON.parse(text) : undefined;
      } catch {
        json = undefined;
      }
      if (res.ok) {
        return { ok: true, status: res.status, requestId, latencyMs, totalMs: performance.now() - started, retries, json: json as ChatCompletionResponse };
      }
      if (RETRYABLE.has(res.status) && retries < maxRetries) {
        retries++;
        await sleep(backoffMs(retries, res.headers.get('retry-after')));
        continue;
      }
      return { ok: false, status: res.status, requestId, latencyMs, totalMs: performance.now() - started, retries, error: normalizeError(res.status, json, text) };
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
        error: aborted ? { type: 'timeout', message: `No response within ${Math.round(timeoutMs / 1000)} s` } : { type: 'network_error', message: (err as Error).message || 'Network request failed' },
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

/** OpenAI returns {"error":{"message","type","code"}} on failure. */
function normalizeError(status: number, json: unknown, text: string): ApiErrorInfo {
  const err = (json as { error?: { message?: string; type?: string; code?: string } } | undefined)?.error;
  return {
    type: err?.code ?? err?.type ?? (status === 401 ? 'authentication_error' : status === 429 ? 'rate_limited' : status >= 500 ? 'server_error' : 'http_error'),
    message: err?.message ?? text?.slice(0, 300) ?? `HTTP ${status}`,
    status,
  };
}
