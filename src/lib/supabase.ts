// Supabase browser client. Only the public (anon/publishable) key is ever used here.
// Authorization is enforced by Row Level Security in the database, not by this client.
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppConfig, readConfig } from './env';

export const config: AppConfig = readConfig(import.meta.env);

/**
 * Where auth data lives.
 * - Session tokens go to sessionStorage: they end with the tab/browser session and never reach localStorage.
 * - The PKCE code verifier goes to localStorage. It is a one-time secret that is useless without the
 *   emailed code, and it must survive the email link opening in a new tab. Without this, password
 *   recovery and email confirmation links would break.
 */
export const authStorage = {
  getItem: (key: string) => { try { return (key.endsWith('-code-verifier') ? localStorage : sessionStorage).getItem(key); } catch { return null; } },
  setItem: (key: string, value: string) => { try { (key.endsWith('-code-verifier') ? localStorage : sessionStorage).setItem(key, value); } catch { /* storage unavailable */ } },
  removeItem: (key: string) => { try { localStorage.removeItem(key); sessionStorage.removeItem(key); } catch { /* storage unavailable */ } },
};

let client: SupabaseClient | null = null;
export function getSupabase(): SupabaseClient {
  if (config.mode !== 'supabase') throw new Error('Supabase is not configured');
  client ??= createClient(config.url, config.anonKey, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage, storageKey: 'buildscope-auth' },
  });
  return client;
}
