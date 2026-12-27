import { describe, expect, it } from 'vitest';
import { cleanName, mapAuthError, validatePassword } from './authErrors';

describe('mapAuthError', () => {
  it('gives wrong password and unknown account the same message', () => {
    const wrongPassword = mapAuthError({ code: 'invalid_credentials', status: 400 });
    const unknownUser = mapAuthError({ code: 'user_not_found', status: 400 });
    expect(wrongPassword.message).toBe(unknownUser.message);
    expect(wrongPassword.message).not.toMatch(/exist|registered|no account/i);
  });
  it('flags unverified accounts and rate limits', () => {
    expect(mapAuthError({ code: 'email_not_confirmed' }).needsVerification).toBe(true);
    expect(mapAuthError({ status: 429 }).rateLimited).toBe(true);
    expect(mapAuthError({ code: 'over_email_send_rate_limit' }).rateLimited).toBe(true);
  });
  it('explains expired links and network failures', () => {
    expect(mapAuthError({ code: 'otp_expired' }).message).toMatch(/expired or was already used/);
    expect(mapAuthError({ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }).message).toMatch(/connection/);
  });
  it('does not call a server-side failure a connection problem', () => {
    const timeout = mapAuthError({ name: 'AuthRetryableFetchError', status: 504, message: 'gateway timeout' });
    expect(timeout.serverError).toBe(true);
    expect(timeout.message).not.toMatch(/connection/i);
    expect(timeout.message).toMatch(/SMTP|email/i);
    expect(mapAuthError({ name: 'AuthApiError', status: 500, code: 'unexpected_failure' }).serverError).toBe(true);
    expect(mapAuthError({ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }).message).toMatch(/connection/i);
  });
  it('never echoes raw provider text', () => {
    expect(mapAuthError({ code: 'unexpected', status: 500, message: 'SELECT secret FROM users' }).message).not.toMatch(/SELECT/);
  });
});

describe('validatePassword', () => {
  it('rejects short, oversized, blank, repeated and email-derived passwords', () => {
    expect(validatePassword('short1!')).toMatch(/at least 12/);
    expect(validatePassword('a'.repeat(73))).toMatch(/at most 72/);
    expect(validatePassword('            ')).toMatch(/spaces|repeat/);
    expect(validatePassword('aaaaaaaaaaaaaa')).toMatch(/repeat/);
    expect(validatePassword('jamie.davis-2025-x', 'jamie.davis@example.com')).toMatch(/email/);
  });
  it('accepts a long passphrase with spaces', () => {
    expect(validatePassword('correct horse battery staple')).toBeNull();
  });
});

describe('cleanName', () => {
  it('strips control characters and caps length', () => {
    expect(cleanName('  Jamie\u0000 Davis\n ')).toBe('Jamie Davis');
    expect(cleanName('x'.repeat(200))).toHaveLength(80);
  });
});
