// HTTP helpers for the edge functions: CORS, JSON responses, and bounded request parsing.
export interface CorsConfig { allowedOrigins: string[] }

/** Only origins on the allow-list get CORS headers. An unknown origin gets none, so browsers block the reply. */
export function corsHeaders(origin: string | null, cfg: CorsConfig): Record<string, string> {
  const headers: Record<string, string> = { Vary: 'Origin' };
  if (origin && cfg.allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Max-Age'] = '600';
  }
  return headers;
}

export const parseOrigins = (value: string | undefined | null): string[] =>
  (value ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter((s) => /^https?:\/\/[^\s/]+$/.test(s));

export function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra } });
}

/** Read a JSON body of at most `maxBytes`. Returns null when it is too large or not JSON. */
export async function readJson(req: Request, maxBytes: number): Promise<unknown | null> {
  const length = Number(req.headers.get('content-length') ?? '0');
  if (length > maxBytes) return null;
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try { return JSON.parse(text); } catch { return null; }
}

/** The bearer token from an Authorization header, or null. */
export function bearer(req: Request): string | null {
  const m = /^Bearer\s+([A-Za-z0-9._-]{20,4000})$/.exec(req.headers.get('authorization') ?? '');
  return m ? m[1] : null;
}

export const QUOTA = { priceSearchPerDay: 200, planReadPerDay: 15 };
export const intFromEnv = (value: string | undefined, fallback: number, min: number, max: number): number => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
