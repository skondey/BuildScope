import { describe, expect, it } from 'vitest';
import { isPrivilegedKey, readConfig } from './env';

const jwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.y`;

describe('readConfig', () => {
  it('accepts an https URL with a public key', () => {
    expect(readConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co/', VITE_SUPABASE_ANON_KEY: jwt('anon') })).toEqual({ mode: 'supabase', url: 'https://abc.supabase.co', anonKey: jwt('anon') });
    expect(readConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_ANON_KEY: 'sb_publishable_abc' }).mode).toBe('supabase');
  });
  it('allows plain http only for localhost', () => {
    expect(readConfig({ VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_ANON_KEY: jwt('anon') }).mode).toBe('supabase');
    expect(readConfig({ VITE_SUPABASE_URL: 'http://abc.supabase.co', VITE_SUPABASE_ANON_KEY: jwt('anon') }).mode).toBe('unconfigured');
  });
  it('refuses service_role and secret keys', () => {
    expect(isPrivilegedKey(jwt('service_role'))).toBe(true);
    expect(isPrivilegedKey('sb_secret_abc')).toBe(true);
    expect(isPrivilegedKey(jwt('anon'))).toBe(false);
    const result = readConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_ANON_KEY: jwt('service_role') });
    expect(result.mode).toBe('unconfigured');
  });
  it('requires both values and a parseable URL', () => {
    expect(readConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co' }).mode).toBe('unconfigured');
    expect(readConfig({ VITE_SUPABASE_URL: 'not a url', VITE_SUPABASE_ANON_KEY: 'k' }).mode).toBe('unconfigured');
  });
  it('never enables simulated sign-in outside development', () => {
    expect(readConfig({ DEV: false, VITE_APP_MODE: 'demo' }).mode).toBe('unconfigured');
    expect(readConfig({ DEV: true }).mode).toBe('unconfigured');
    expect(readConfig({ DEV: true, VITE_APP_MODE: 'demo' }).mode).toBe('demo');
  });
  it('does not fall back to demo when Supabase values are present but invalid', () => {
    expect(readConfig({ DEV: true, VITE_APP_MODE: 'demo', VITE_SUPABASE_URL: 'https://abc.supabase.co' }).mode).toBe('unconfigured');
  });
});
