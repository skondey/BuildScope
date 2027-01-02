// Account entry: log in, sign up, verify, recover and set a new password.
// All credential handling is delegated to the AuthApi (Supabase Auth in production).
import { FormEvent, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Info, MailCheck, ShieldCheck } from 'lucide-react';
import type { AuthApi } from '../lib/auth';
import { AuthResult, EMAIL_PATTERN, PASSWORD_MIN, validatePassword } from '../lib/authErrors';
import { PasswordField, TextField } from './AuthFields';
import { Landscape } from './Landscape';
import { Logo } from './Logo';

type View = 'login' | 'signup' | 'forgot' | 'forgot-done' | 'verify' | 'reset' | 'reset-done';
type Errors = Partial<Record<'name' | 'email' | 'password' | 'confirm', string>>;

interface Props { auth: AuthApi; recovery?: boolean; notice?: string; demo?: boolean; initialView?: 'login' | 'signup'; onHome?: () => void; onRecoveryDone?: () => void }

export function AuthScreen({ auth, recovery = false, notice, demo = false, initialView = 'login', onHome, onRecoveryDone }: Props) {
  const [view, setView] = useState<View>(recovery ? 'reset' : initialView);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [view]);
  useEffect(() => { if (recovery) setView('reset'); }, [recovery]);

  const go = (next: View) => { setErrors({}); setFormError(''); setInfo(''); setNeedsVerification(false); setPassword(''); setConfirm(''); setView(next); };
  const run = async (task: () => Promise<AuthResult>, onOk: () => void) => {
    setBusy(true); setFormError('');
    try {
      const result = await task();
      if (result.ok) onOk(); else { setFormError(result.message); setNeedsVerification(Boolean(result.needsVerification)); }
    } catch { setFormError('Cannot reach the server. Check your connection and try again.'); } finally { setBusy(false); }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: Errors = {};
    if (view === 'signup' && !name.trim()) found.name = 'Enter your name.';
    if (view !== 'reset' && !EMAIL_PATTERN.test(email.trim())) found.email = 'Enter a valid email address, for example name@company.com.';
    if (view === 'login' && !password) found.password = 'Enter your password.';
    if (view === 'signup' || view === 'reset') { const problem = validatePassword(password, email); if (problem) found.password = problem; }
    if (view === 'reset' && !found.password && password !== confirm) found.confirm = 'The two passwords do not match.';
    setErrors(found);
    if (Object.keys(found).length) return;
    if (view === 'login') void run(() => auth.signIn(email, password), () => setPassword(''));
    else if (view === 'signup') void run(() => auth.signUp(name, email, password), () => go('verify'));
    else if (view === 'forgot') void run(() => auth.resetPassword(email), () => go('forgot-done'));
    else if (view === 'reset') void run(() => auth.updatePassword(password), () => { setPassword(''); setConfirm(''); setView('reset-done'); });
  };

  const resend = () => void run(() => auth.resendVerification(email), () => setInfo('If that address can receive mail, a new verification link is on its way.'));
  const errorList = Object.entries(errors) as Array<[keyof Errors, string]>;
  const submitLabel = { login: 'Log in', signup: 'Create account', forgot: 'Send recovery link', reset: 'Set new password' } as const;

  return (
    <div className="auth-shell">
      <aside className="auth-intro" aria-label="About BuildScope">
        <Landscape view="tall" className="auth-scene" />
        <Logo size={44} />
        <div className="auth-intro-copy">
          <h2>Know what your build needs before you start.</h2>
          <ul>
            <li><ShieldCheck size={18} aria-hidden="true" />Private projects, saved as you work</li>
            <li><ShieldCheck size={18} aria-hidden="true" />A full materials list from a few simple questions</li>
            <li><ShieldCheck size={18} aria-hidden="true" />Every price shows where it came from</li>
          </ul>
        </div>
        <p className="auth-intro-foot">Planning support only. Professional review is required.</p>
      </aside>

      <main className="auth-main" id="main">
        <div className="auth-card">
          <div className="auth-mobile-logo"><Logo size={40} /></div>
          {onHome && <a className="link-button with-icon auth-home" href="/" onClick={(e) => { e.preventDefault(); onHome(); }}><ArrowLeft size={16} aria-hidden="true" />Back to home</a>}
          {notice && view === 'login' && <p className="auth-notice" role="status"><Info size={16} aria-hidden="true" /><span>{notice}</span></p>}

          {view === 'login' && <><h1 ref={heading} tabIndex={-1}>Welcome back</h1><p className="muted auth-sub">Your next build starts where you left off.</p></>}
          {view === 'signup' && <><h1 ref={heading} tabIndex={-1}>Create your account</h1><p className="muted auth-sub">Start a private workspace for your estimates.</p></>}
          {view === 'forgot' && <><h1 ref={heading} tabIndex={-1}>Reset your password</h1><p className="muted auth-sub">Enter your email and we will send recovery instructions.</p></>}
          {view === 'reset' && <><h1 ref={heading} tabIndex={-1}>Choose a new password</h1><p className="muted auth-sub">You are signed in through a recovery link. Set a new password to continue.</p></>}
          {(view === 'login' || view === 'signup' || view === 'forgot' || view === 'reset') && (
            <form onSubmit={submit} noValidate className="auth-form" aria-busy={busy}>
              {(errorList.length > 0 || formError) && (
                <div className="error-summary" role="alert">
                  <AlertTriangle size={18} aria-hidden="true" />
                  <div>
                    <strong>{formError || 'Check the highlighted fields'}</strong>
                    {errorList.length > 0 && <ul>{errorList.map(([field, message]) => <li key={field}><a href={`#${field}`}>{message}</a></li>)}</ul>}
                    {needsVerification && <button type="button" className="link-button" onClick={resend} disabled={busy}>Resend verification email</button>}
                  </div>
                </div>
              )}
              {info && <p className="auth-notice" role="status"><Info size={16} aria-hidden="true" /><span>{info}</span></p>}
              {view === 'signup' && <TextField id="name" label="Full name" value={name} onChange={setName} error={errors.name} autoComplete="name" maxLength={80} disabled={busy} />}
              {view !== 'reset' && <TextField id="email" label="Email address" type="email" value={email} onChange={setEmail} error={errors.email} autoComplete="email" disabled={busy} />}
              {view !== 'forgot' && <PasswordField id="password" label={view === 'reset' ? 'New password' : 'Password'} value={password} onChange={setPassword} error={errors.password} autoComplete={view === 'login' ? 'current-password' : 'new-password'} hint={view === 'login' ? undefined : `At least ${PASSWORD_MIN} characters. Pasting is allowed.`} disabled={busy} />}
              {view === 'reset' && <PasswordField id="confirm" label="Confirm new password" value={confirm} onChange={setConfirm} error={errors.confirm} autoComplete="new-password" disabled={busy} />}
              {view === 'login' && <button type="button" className="link-button" onClick={() => go('forgot')}>Forgot password?</button>}
              <button type="submit" className="button primary auth-submit" disabled={busy}>{busy ? 'Please wait…' : submitLabel[view]}</button>
              {view === 'login' && auth.startDemo && <>
                <div className="auth-divider"><span>or</span></div>
                <button type="button" className="button secondary auth-submit" onClick={auth.startDemo}>Explore demo workspace</button>
              </>}
              {demo && <p className="auth-demo-note"><Info size={16} aria-hidden="true" /><span>Local development mode: sign-in is simulated, nothing is checked or stored.</span></p>}
              {view !== 'reset' && <p className="auth-switch">{view === 'login' ? <>New to BuildScope? <button type="button" className="link-button" onClick={() => go('signup')}>Create an account</button></> : <button type="button" className="link-button with-icon" onClick={() => go('login')}><ArrowLeft size={16} aria-hidden="true" />Back to log in</button>}</p>}
            </form>
          )}
          {view === 'forgot-done' && <div className="auth-form">
            <MailCheck size={32} className="auth-icon" aria-hidden="true" />
            <h1 ref={heading} tabIndex={-1}>Check your email</h1>
            {demo ? <p className="auth-demo-note"><Info size={16} aria-hidden="true" /><span>Local development mode: no email was sent. Connect Supabase to send real recovery emails.</span></p> : <p>If an account exists for that address, recovery instructions are on their way. The link works once and expires soon. This message is the same for every address.</p>}
            <button type="button" className="button primary auth-submit" onClick={() => go('login')}>Back to log in</button>
          </div>}
          {view === 'verify' && <div className="auth-form">
            <MailCheck size={32} className="auth-icon" aria-hidden="true" />
            <h1 ref={heading} tabIndex={-1}>Verify your email</h1>
            {demo ? <p className="auth-demo-note"><Info size={16} aria-hidden="true" /><span>Local development mode: no account was created and no email was sent to <strong>{email}</strong>. Connect Supabase to send real verification emails. For now, go back and use Explore demo workspace.</span></p> : <p>If <strong>{email}</strong> can receive mail, a verification link is on its way. Open it to activate your account, then log in. Your account stays locked until then.</p>}
            {!demo && <p className="muted small">Nothing after a few minutes? Check that the address is right, then look in your spam or junk folder. If it is there, mark it as “not spam” so the next one reaches your inbox.</p>}
            {formError && <p className="field-error" role="alert">{formError}</p>}
            {info && <p className="auth-notice" role="status"><Info size={16} aria-hidden="true" /><span>{info}</span></p>}
            {!demo && <button type="button" className="button secondary auth-submit" onClick={resend} disabled={busy}>{busy ? 'Please wait…' : 'Resend verification email'}</button>}
            <button type="button" className="link-button" onClick={() => go('signup')}>Change email address</button>
            <button type="button" className="link-button" onClick={() => go('login')}>Back to log in</button>
          </div>}
          {view === 'reset-done' && <div className="auth-form">
            <ShieldCheck size={32} className="auth-icon" aria-hidden="true" />
            <h1 ref={heading} tabIndex={-1}>Password updated</h1>
            <p>Your password was changed. Other devices have been signed out where possible.</p>
            <button type="button" className="button primary auth-submit" onClick={() => onRecoveryDone?.()}>Continue to BuildScope</button>
          </div>}
        </div>
      </main>
    </div>
  );
}
