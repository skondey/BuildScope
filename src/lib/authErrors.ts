// Maps provider errors to messages that are useful but never reveal whether an account exists.
export interface AuthFailure { ok: false; message: string; needsVerification?: boolean; rateLimited?: boolean; serverError?: boolean }
export type AuthResult = { ok: true } | AuthFailure;

interface ErrorLike { code?: string; status?: number; name?: string; message?: string }

export function mapAuthError(error: ErrorLike | null | undefined): AuthFailure {
  const code = error?.code ?? '';
  const status = error?.status ?? 0;
  if (code === 'email_not_confirmed') return { ok: false, needsVerification: true, message: 'Verify your email before logging in. Check your inbox, or request a new link.' };
  // One message for wrong password and unknown address, so attackers cannot enumerate accounts.
  if (code === 'invalid_credentials' || code === 'user_not_found' || status === 400 && /invalid login/i.test(error?.message ?? '')) return { ok: false, message: 'Email or password is incorrect.' };
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || code === 'over_sms_send_rate_limit' || status === 429) return { ok: false, rateLimited: true, message: 'Too many attempts. Wait a few minutes, then try again.' };
  if (code === 'weak_password') return { ok: false, message: 'That password is too easy to guess or has appeared in a data breach. Choose a longer, less common one.' };
  if (code === 'same_password') return { ok: false, message: 'Choose a password different from your current one.' };
  if (code === 'session_expired' || code === 'refresh_token_not_found' || code === 'session_not_found' || status === 401) return { ok: false, message: 'Your session has expired. Log in again.' };
  if (code === 'otp_expired' || code === 'flow_state_expired' || code === 'flow_state_not_found') return { ok: false, message: 'This link has expired or was already used. Request a new one.' };
  // The server answered with an error (for example the email service timed out). That is not a connection problem.
  if (status >= 500 && status !== 502 && status !== 503 && status !== 504) return { ok: false, serverError: true, message: 'The service had a problem completing that. Wait a minute and try again. If it keeps happening, the email delivery settings may need attention.' };
  if (status === 504 || status === 502 || status === 503) return { ok: false, serverError: true, message: 'The service did not respond in time. If you just changed the email (SMTP) settings, check the host, port and password, then try again.' };
  if (status === 0 || /fetch|network/i.test(`${error?.name ?? ''} ${error?.message ?? ''}`)) return { ok: false, message: 'Cannot reach the server. Check your connection and try again.' };
  return { ok: false, message: 'We could not complete that request. Try again in a moment.' };
}

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 72; // bcrypt input limit used by Supabase Auth

/** Returns an error message, or null when the password is acceptable. Pasting is always allowed. */
export function validatePassword(password: string, email = ''): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters. A short phrase of unrelated words works well.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} bytes.`;
  if (!password.trim()) return 'The password cannot be only spaces.';
  const local = email.split('@')[0].toLowerCase();
  if (local.length >= 4 && password.toLowerCase().includes(local)) return 'Do not include your email name in the password.';
  if (/^(.)\1+$/.test(password)) return 'Do not repeat a single character.';
  return null;
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const cleanName = (name: string) => name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);
