// Reads and validates build-time configuration. Everything with a VITE_ prefix is bundled into
// public JavaScript, so this module refuses keys that must never reach a browser.
export type AppConfig =
  | { mode: 'supabase'; url: string; anonKey: string }
  | { mode: 'demo' }
  | { mode: 'unconfigured'; reason: string };

export interface RawEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_APP_MODE?: string;
  DEV?: boolean;
}

function jwtRole(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')));
    return typeof json.role === 'string' ? json.role : null;
  } catch { return null; }
}

/** True when the key grants administrative access and must never ship to a browser. */
export function isPrivilegedKey(key: string): boolean {
  return key.startsWith('sb_secret_') || jwtRole(key) === 'service_role';
}

export function readConfig(env: RawEnv): AppConfig {
  const url = env.VITE_SUPABASE_URL?.trim() ?? '';
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

  if (url || anonKey) {
    if (!url || !anonKey) return { mode: 'unconfigured', reason: 'Both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set.' };
    let parsed: URL;
    try { parsed = new URL(url); } catch { return { mode: 'unconfigured', reason: 'VITE_SUPABASE_URL is not a valid URL.' }; }
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) return { mode: 'unconfigured', reason: 'VITE_SUPABASE_URL must use https.' };
    if (isPrivilegedKey(anonKey)) return { mode: 'unconfigured', reason: 'VITE_SUPABASE_ANON_KEY holds a secret/service_role key. Use only the public publishable (anon) key in the browser.' };
    return { mode: 'supabase', url: parsed.origin, anonKey };
  }

  // Simulated sign-in exists only for local development, and only when explicitly requested.
  if (env.DEV && env.VITE_APP_MODE === 'demo') return { mode: 'demo' };
  return { mode: 'unconfigured', reason: 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
}
