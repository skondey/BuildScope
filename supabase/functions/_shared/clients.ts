// Thin clients for Brave Search and the Anthropic Messages API. `fetch` is injected so they can be tested.
// Secrets are passed in by the caller and never logged or returned.
import { parseBraveHits, SearchHit } from './priceSearch.ts';

export type Fetch = typeof fetch;
export class UpstreamError extends Error {
  constructor(message: string, readonly status: number, readonly retryable = false) { super(message); this.name = 'UpstreamError'; }
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Countries the Brave Web Search API accepts for its country option. Any other country makes it answer HTTP 422, so those are searched worldwide and named in the query instead. */
export const BRAVE_COUNTRIES = new Set(['AR','AU','AT','BE','BR','CA','CL','DK','FI','FR','DE','GR','HK','IN','ID','IT','JP','KR','MY','MX','NL','NZ','NO','CN','PL','PT','PH','RU','SA','ZA','ES','SE','CH','TW','TR','GB','US']);
export const braveCountry = (code: string): string => (BRAVE_COUNTRIES.has(code) ? code : 'ALL');

/** One Brave web search. Retries once after a rate-limit reply, because the free plan allows about one query a second. */
export async function braveSearch(query: string, country: string, key: string, doFetch: Fetch = fetch, wait: (ms: number) => Promise<void> = sleep): Promise<SearchHit[]> {
  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', query);
  url.searchParams.set('count', '8');
  url.searchParams.set('country', braveCountry(country));
  url.searchParams.set('text_decorations', 'false');
  url.searchParams.set('safesearch', 'moderate');
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await doFetch(url, { headers: { Accept: 'application/json', 'X-Subscription-Token': key }, signal: AbortSignal.timeout(12_000) });
    if (res.status === 429 && attempt === 0) { await wait(1500); continue; }
    if (res.status === 401 || res.status === 403) throw new UpstreamError('Search service rejected the key', 502);
    if (res.status === 429) throw new UpstreamError('Search service is busy', 429, true);
    if (!res.ok) throw new UpstreamError(`Search service error ${res.status}`, 502, res.status >= 500);
    return parseBraveHits(await res.json().catch(() => null));
  }
  return [];
}

export const ANTHROPIC_VERSION = '2026-10-21';

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'document'; source: { type: 'base64'; media_type: 'application/pdf'; data: string } }
  | { type: 'image'; source: { type: 'base64'; media_type: 'image/png' | 'image/jpeg'; data: string } };

/** One Claude call that returns the reply text. No temperature or sampling settings are sent (the current API rejects them). */
export async function claude(opts: { key: string; model: string; system: string; content: string | ContentBlock[]; maxTokens: number; timeoutMs?: number; thinkingOff?: boolean }, doFetch: Fetch = fetch): Promise<string> {
  const res = await doFetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': opts.key, 'anthropic-version': ANTHROPIC_VERSION },
    body: JSON.stringify({ model: opts.model, max_tokens: opts.maxTokens, system: opts.system, messages: [{ role: 'user', content: opts.content }], ...(opts.thinkingOff ? { thinking: { type: 'disabled' } } : {}) }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
  });
  if (res.status === 401 || res.status === 403) throw new UpstreamError('AI service rejected the key', 502);
  if (res.status === 429 || res.status === 529) throw new UpstreamError('AI service is busy', 429, true);
  if (!res.ok) throw new UpstreamError(`AI service error ${res.status}`, 502, res.status >= 500);
  const body = (await res.json().catch(() => null)) as { content?: Array<{ type?: string; text?: string }>; stop_reason?: string } | null;
  const text = (body?.content ?? []).filter((b) => b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
  if (!text) throw new UpstreamError(body?.stop_reason === 'max_tokens' ? 'AI service ran out of room before answering' : 'AI service returned no text', 502);
  return text;
}

/** Base64 of bytes without building one giant string argument (safe for files of several megabytes). */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}
