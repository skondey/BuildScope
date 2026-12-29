// Client for the two edge functions: online price search and plan reading.
// Errors are turned into plain messages. Results are re-validated here as well as on the server.
import type { PlanReading } from '../../supabase/functions/_shared/planReading.ts';
import { validatePlanReading } from '../../supabase/functions/_shared/planReading.ts';
import type { SearchItem, WebPriceResult } from '../domain/webPrices';
import { getSupabase } from './supabase';

export type AiErrorCode = 'quota' | 'busy' | 'not_configured' | 'unauthorized' | 'too_large' | 'not_found' | 'bad_file' | 'network' | 'server';
export class AiError extends Error {
  constructor(message: string, readonly code: AiErrorCode, readonly partial: WebPriceResult[] = []) { super(message); this.name = 'AiError'; }
}

export interface AiService {
  /** False in local demo mode, where there is no server to run the searches. */
  enabled: boolean;
  searchPrices(req: { country: string; currency: string; items: SearchItem[] }): Promise<WebPriceResult[]>;
  readPlan(documentId: string): Promise<PlanReading>;
}

const FRIENDLY: Record<AiErrorCode, string> = {
  quota: 'You reached today\'s limit for this feature. Try again tomorrow, or enter the information yourself.',
  busy: 'The service is busy. Wait a minute and try again.',
  not_configured: 'This feature is not set up yet. You can still enter everything yourself.',
  unauthorized: 'Your session has expired. Log in again.',
  too_large: 'That file is too large to read automatically.',
  not_found: 'We could not find that file.',
  bad_file: 'That file could not be read. Use a PDF, PNG or JPEG.',
  network: 'Cannot reach the server. Check your connection and try again.',
  server: 'Something went wrong. Try again in a moment.',
};

const CODES: Record<string, AiErrorCode> = { quota: 'quota', busy: 'busy', not_configured: 'not_configured', unauthorized: 'unauthorized', too_large: 'too_large', not_found: 'not_found', bad_file: 'bad_file', upstream: 'server', server: 'server', bad_request: 'server' };

/** Map an HTTP status and the function's JSON body to an error. Server text is shown only for known codes. */
export function toAiError(status: number, payload: unknown): AiError {
  const body = (payload ?? {}) as { error?: unknown; message?: unknown; partial?: unknown };
  const known = typeof body.error === 'string' ? CODES[body.error] : undefined;
  let code: AiErrorCode;
  if (known) code = known;
  else if (status === 404) code = 'not_configured';      // the function has not been deployed
  else if (status === 401) code = 'unauthorized';
  else if (status === 429) code = 'busy';
  else if (status === 0) code = 'network';
  else code = 'server';
  const message = known && typeof body.message === 'string' && body.message.length < 300 ? body.message : FRIENDLY[code];
  const partial = Array.isArray(body.partial) ? (body.partial as WebPriceResult[]) : [];
  return new AiError(message, code, partial);
}

async function call<T>(name: string, body: Record<string, unknown>): Promise<T> {
  let result;
  try { result = await getSupabase().functions.invoke(name, { body }); } catch { throw toAiError(0, null); }
  if (!result.error) return result.data as T;
  const ctx = (result.error as { context?: unknown }).context;
  if (typeof Response !== 'undefined' && ctx instanceof Response) throw toAiError(ctx.status, await ctx.json().catch(() => null));
  throw toAiError(0, null);
}

export function createSupabaseAi(): AiService {
  return {
    enabled: true,
    async searchPrices(req) {
      const data = await call<{ results?: WebPriceResult[] }>('search-prices', req);
      return Array.isArray(data?.results) ? data.results : [];
    },
    async readPlan(documentId) {
      const data = await call<{ reading?: unknown }>('read-plan', { documentId });
      return validatePlanReading(data?.reading);
    },
  };
}

export function createDemoAi(): AiService {
  const off = () => { throw new AiError('Online features are off in local demo mode. They need your Supabase project and keys.', 'not_configured'); };
  return { enabled: false, searchPrices: async () => off(), readPlan: async () => off() };
}
