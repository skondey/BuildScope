// Authentication service. Wraps Supabase Auth, or a clearly marked in-memory stand-in for local development.
import type { Session } from '@supabase/supabase-js';
import { AuthResult, cleanName, mapAuthError } from './authErrors';
import { config, getSupabase } from './supabase';

export interface SessionUser { id: string; name: string; email: string; demo: boolean }
export type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out'; reason?: 'expired' | 'signed-out' }
  | { status: 'signed-in'; user: SessionUser }
  | { status: 'recovery'; user: SessionUser };

export interface AuthApi {
  signIn(email: string, password: string): Promise<AuthResult>;
  signUp(name: string, email: string, password: string): Promise<AuthResult>;
  resetPassword(email: string): Promise<AuthResult>;
  updatePassword(password: string): Promise<AuthResult>;
  resendVerification(email: string): Promise<AuthResult>;
  signOut(): Promise<void>;
  /** Development only. Undefined whenever real authentication is configured. */
  startDemo?: () => void;
}

/** Development only: show the real provider error so setup problems are diagnosable. Never logs credentials. */
const report = (where: string, error: { name?: string; status?: number; code?: string; message?: string } | null) => { if (error && import.meta.env.DEV) console.error(`[auth:${where}]`, error.name, error.status, error.code, error.message); return error; };

const toUser = (session: Session): SessionUser => ({
  id: session.user.id,
  email: session.user.email ?? '',
  name: cleanName(String(session.user.user_metadata?.full_name ?? '')) || (session.user.email ?? 'Account').split('@')[0],
  demo: false,
});

/** URL parameters Supabase adds when an email link fails (expired, already used). */
export function readLinkError(location: Pick<Location, 'hash' | 'search'>): string | null {
  const params = new URLSearchParams(location.hash.replace(/^#/, '') || location.search);
  const query = new URLSearchParams(location.search);
  const code = params.get('error_code') ?? query.get('error_code');
  const error = params.get('error') ?? query.get('error');
  if (!code && !error) return null;
  return code === 'otp_expired' ? 'This link has expired or was already used. Request a new one.' : 'That link could not be verified. Request a new one.';
}

export function createSupabaseAuth(): { api: AuthApi; subscribe: (listener: (state: SessionState) => void) => () => void } {
  const supabase = getSupabase();
  let signedInOnce = false;
  let explicitSignOut = false;
  const redirect = window.location.origin;

  const subscribe = (listener: (state: SessionState) => void) => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) { signedInOnce = true; listener({ status: 'signed-in', user: toUser(data.session) }); }
      else listener({ status: 'signed-out' });
    }).catch(() => listener({ status: 'signed-out' }));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) { signedInOnce = true; listener({ status: 'recovery', user: toUser(session) }); return; }
      if (session && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'INITIAL_SESSION')) {
        signedInOnce = true; explicitSignOut = false;
        listener({ status: 'signed-in', user: toUser(session) });
        return;
      }
      if (event === 'SIGNED_OUT') {
        const expired = signedInOnce && !explicitSignOut;
        explicitSignOut = false; signedInOnce = false;
        listener({ status: 'signed-out', reason: expired ? 'expired' : 'signed-out' });
      }
    });
    return () => data.subscription.unsubscribe();
  };

  const api: AuthApi = {
    async signIn(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      return report('signIn', error) ? mapAuthError(error) : { ok: true };
    },
    async signUp(name, email, password) {
      const { error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirect, data: { full_name: cleanName(name) } } });
      // With email confirmation on, an already-registered address returns success. We never reveal it.
      return report('signUp', error) ? mapAuthError(error) : { ok: true };
    },
    async resetPassword(email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect });
      // Only transport/rate-limit problems are reported. Unknown addresses look identical to known ones.
      report('resetPassword', error);
      if (error) { const mapped = mapAuthError(error); return mapped.rateLimited || /connection/.test(mapped.message) ? mapped : { ok: true }; }
      return { ok: true };
    },
    async updatePassword(password) {
      const { error } = await supabase.auth.updateUser({ password });
      return error ? mapAuthError(error) : { ok: true };
    },
    async resendVerification(email) {
      const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: redirect } });
      return error ? mapAuthError(error) : { ok: true };
    },
    async signOut() {
      explicitSignOut = true;
      // 'global' also revokes refresh tokens on other devices.
      await supabase.auth.signOut({ scope: 'global' }).catch(() => supabase.auth.signOut({ scope: 'local' }));
    },
  };
  return { api, subscribe };
}

/** Development-only stand-in. No credential is checked or stored. Disabled in production builds. */
export function createDemoAuth(): { api: AuthApi; subscribe: (listener: (state: SessionState) => void) => () => void } {
  let notify: (state: SessionState) => void = () => undefined;
  const enter = (name: string, email: string) => notify({ status: 'signed-in', user: { id: 'demo-user', name, email, demo: true } });
  const api: AuthApi = {
    signIn: async (email) => { enter(email.split('@')[0], email); return { ok: true }; },
    signUp: async () => ({ ok: true }),
    resetPassword: async () => ({ ok: true }),
    updatePassword: async () => ({ ok: true }),
    resendVerification: async () => ({ ok: true }),
    signOut: async () => notify({ status: 'signed-out', reason: 'signed-out' }),
    startDemo: () => enter('Jamie Davis', 'demo@buildscope.example'),
  };
  return { api, subscribe: (listener) => { notify = listener; listener({ status: 'signed-out' }); return () => { notify = () => undefined; }; } };
}

export const isDemoAuth = config.mode === 'demo';
