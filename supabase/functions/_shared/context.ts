// Request context for the edge functions (runs on Deno). Authenticates the caller and prepares the data clients.
// This file is not unit tested because it needs the Deno runtime and a live Supabase project.
import { createClient, SupabaseClient, User } from 'npm:@supabase/supabase-js@2';
import { bearer, corsHeaders, json, parseOrigins } from './http.ts';

declare const Deno: { env: { get(name: string): string | undefined } };

export interface Ctx {
  user: User;
  /** Acts as the signed-in user. Row Level Security and storage policies apply. */
  asUser: SupabaseClient;
  /** Full access. Used only for the shared price cache and the quota counters. */
  admin: SupabaseClient;
  cors: Record<string, string>;
}

const env = (name: string) => Deno.env.get(name) ?? '';

/** Preflight and authentication. Returns a Response to send immediately, or the context. */
export async function begin(req: Request): Promise<Response | Ctx> {
  const cors = corsHeaders(req.headers.get('origin'), { allowedOrigins: parseOrigins(env('ALLOWED_ORIGINS')) });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, cors);

  const token = bearer(req);
  const url = env('SUPABASE_URL'), anon = env('SUPABASE_ANON_KEY'), service = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !service) return json({ error: 'not_configured', message: 'The server is missing its Supabase settings.' }, 500, cors);
  if (!token) return json({ error: 'unauthorized', message: 'Sign in again.' }, 401, cors);

  // The anon key is also a valid JWT, so a real user must be proven here.
  const asUser = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await asUser.auth.getUser(token);
  if (error || !data.user) return json({ error: 'unauthorized', message: 'Your session has expired. Log in again.' }, 401, cors);

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  return { user: data.user, asUser, admin, cors };
}

/** Take `amount` from today's allowance. False means the daily limit would be exceeded. */
export async function takeQuota(ctx: Ctx, kind: 'price_search' | 'plan_read', amount: number, limit: number): Promise<boolean> {
  const { data, error } = await ctx.admin.rpc('consume_quota', { p_user: ctx.user.id, p_kind: kind, p_amount: amount, p_limit: limit });
  if (error) throw new Error('quota check failed');
  return data === true;
}

export const secret = (name: string): string => env(name);
