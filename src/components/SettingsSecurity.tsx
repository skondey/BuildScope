// Security and data panels: email change, password change, other-device sign-out, data export and account deletion.
// Every sensitive action asks for the current password. The server (Supabase Auth and the database) decides what is allowed.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Download, Info, MailCheck } from 'lucide-react';
import { AccountService, accountMessage, DeviceSession } from '../lib/account';
import { describeDevice, timeAgo } from '../lib/devices';
import type { SessionUser } from '../lib/auth';
import { EMAIL_PATTERN, PASSWORD_MIN, validatePassword } from '../lib/authErrors';
import { PasswordField } from './AuthFields';
import { ConfirmDialog } from './ConfirmDialog';
import { Field, SaveLine, useSaveStatus } from './SettingsShared';
export function SecurityPanel({ account, user }: { account: AccountService; user: SessionUser }) {
  return (
    <div className="settings-stack">
      <EmailForm account={account} user={user} />
      <PasswordForm account={account} user={user} />
      <DevicesForm account={account} />
    </div>
  );
}
function EmailForm({ account, user }: { account: AccountService; user: SessionUser }) {
  const [next, setNext] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [pending, setPending] = useState('');
  const { status, run } = useSaveStatus();
  useEffect(() => { let alive = true; account.pendingEmail().then((p) => { if (alive) setPending(p); }).catch(() => undefined); return () => { alive = false; }; }, [account]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    if (!EMAIL_PATTERN.test(next.trim())) found.email = 'Enter a valid email address.';
    else if (next.trim().toLowerCase() === user.email.toLowerCase()) found.email = 'That is already your email address.';
    if (!password) found.password = 'Enter your current password.';
    setErrors(found);
    if (Object.keys(found).length) return;
    const ok = await run(async () => { const result = await account.requestEmailChange(next, password); if (!result.ok) throw new Error(result.message); });
    if (ok) { setPending(next.trim()); setNext(''); setPassword(''); }
  };
  return (
    <form onSubmit={submit} noValidate className="settings-form">
      <h3>Email address</h3>
      <p className="muted">Your current address is <strong>{user.email}</strong>. It stays in use until you confirm the new one.</p>
      {pending && <p className="auth-notice" role="status"><MailCheck size={16} aria-hidden="true" /><span>Waiting for confirmation of <strong>{pending}</strong>. Open the link we sent there. Until you do, you still sign in with {user.email}.</span></p>}
      <Field id="new-email" label="New email address" type="email" inputMode="email" autoComplete="email" value={next} onChange={setNext} error={errors.email} />
      <PasswordField id="email-password" label="Current password" value={password} onChange={setPassword} error={errors.password} autoComplete="current-password" />
      <div className="form-footer"><SaveLine status={status.state === 'saved' ? { state: 'idle' } : status} /><button type="submit" className="button secondary" disabled={status.state === 'saving'}>{status.state === 'saving' ? 'Sending…' : 'Send confirmation link'}</button></div>
    </form>
  );
}
function PasswordForm({ account, user }: { account: AccountService; user: SessionUser }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [done, setDone] = useState(false);
  const { status, run } = useSaveStatus();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setDone(false);
    const found: typeof errors = {};
    if (!current) found.current = 'Enter your current password.';
    const problem = validatePassword(next, user.email);
    if (problem) found.next = problem; else if (next === current) found.next = 'Choose a password different from your current one.';
    if (!found.next && next !== confirm) found.confirm = 'The two passwords do not match.';
    setErrors(found);
    if (Object.keys(found).length) return;
    const ok = await run(async () => { const result = await account.changePassword(current, next); if (!result.ok) throw new Error(result.message); });
    if (ok) { setCurrent(''); setNext(''); setConfirm(''); setDone(true); }
  };
  return (
    <form onSubmit={submit} noValidate className="settings-form">
      <h3>Password</h3>
      <PasswordField id="current-password" label="Current password" value={current} onChange={setCurrent} error={errors.current} autoComplete="current-password" />
      <PasswordField id="new-password" label="New password" value={next} onChange={setNext} error={errors.next} autoComplete="new-password" hint={`At least ${PASSWORD_MIN} characters. Pasting and password managers are fine.`} />
      <PasswordField id="confirm-password" label="Confirm new password" value={confirm} onChange={setConfirm} error={errors.confirm} autoComplete="new-password" />
      {done && <p className="auth-notice" role="status"><Info size={16} aria-hidden="true" /><span>Your password was changed. Other devices were signed out where possible.</span></p>}
      <div className="form-footer"><SaveLine status={status.state === 'saved' ? { state: 'idle' } : status} /><button type="submit" className="button secondary" disabled={status.state === 'saving'}>{status.state === 'saving' ? 'Updating…' : 'Update password'}</button></div>
    </form>
  );
}
function DevicesForm({ account }: { account: AccountService }) {
  const [devices, setDevices] = useState<DeviceSession[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const { status, run } = useSaveStatus();
  const load = useCallback(async () => {
    setLoadError('');
    try { setDevices(await account.listSessions()); } catch (e) { setLoadError(accountMessage(e)); }
  }, [account]);
  useEffect(() => { void load(); }, [load]);
  const endOne = async (device: DeviceSession) => {
    setMessage('');
    const ok = await run(async () => { const r = await account.revokeSession(device.id); if (!r.ok) throw new Error(r.message); });
    if (ok) { setMessage(`${describeDevice(device.userAgent)} was signed out.`); await load(); }
  };
  const endOthers = async () => {
    setMessage('');
    const ok = await run(async () => { const r = await account.signOutOtherDevices(); if (!r.ok) throw new Error(r.message); });
    if (ok) { setMessage('Other devices were signed out.'); await load(); }
  };
  const others = (devices ?? []).filter((d) => !d.current);
  return (
    <div className="settings-form">
      <h3>Devices where you are signed in</h3>
      <p className="muted">Signing a device out stops it from renewing its session right away. A page it already has open can keep working for up to an hour.</p>
      {loadError && <div className="error-summary" role="alert"><div><strong>{loadError}</strong><div><button type="button" className="link-button" onClick={() => void load()}>Try again</button></div></div></div>}
      {!loadError && devices === null && <p className="muted" role="status">Loading devices…</p>}
      {devices && devices.length > 0 && (
        <ul className="device-list">{devices.map((d) => (
          <li key={d.id}>
            <div><strong>{describeDevice(d.userAgent)}</strong>{d.current && <span className="badge reviewed">This device</span>}
              <span className="muted small">Active {timeAgo(d.lastActiveAt)} · signed in {timeAgo(d.startedAt)}</span></div>
            {!d.current && <button type="button" className="button secondary" onClick={() => void endOne(d)} disabled={status.state === 'saving'} aria-label={`Sign out ${describeDevice(d.userAgent)}, active ${timeAgo(d.lastActiveAt)}`}>Sign out</button>}
          </li>
        ))}</ul>
      )}
      {message && <p className="auth-notice" role="status"><Info size={16} aria-hidden="true" /><span>{message}</span></p>}
      <div className="form-footer"><SaveLine status={status.state === 'saved' ? { state: 'idle' } : status} /><button type="button" className="button secondary" onClick={() => void endOthers()} disabled={status.state === 'saving' || others.length === 0}>Sign out all other devices</button></div>
    </div>
  );
}export function DataPanel({ account, onSignOut }: { account: AccountService; onSignOut: () => void }) {
  const exporting = useSaveStatus();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const download = () => void exporting.run(async () => {
    const data = await account.exportData();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = `buildscope-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const remove = async () => {
    setBusy(true); setError('');
    const result = await account.deleteAccount(password).catch(() => ({ ok: false as const, message: 'Cannot reach the server. Nothing was deleted. Try again.' }));
    setBusy(false);
    if (result.ok) onSignOut(); else setError(result.message);
  };
  return (
    <div className="settings-stack">
      <div className="settings-form">
        <h3>Download your data</h3>
        <p className="muted">A JSON file with your profile, projects, saved estimate revisions, your own price list and drawing file names. It contains no password or session token. The drawing files themselves are not included.</p>
        <div className="form-footer"><SaveLine status={exporting.status.state === 'saved' ? { state: 'idle' } : exporting.status} /><button type="button" className="button secondary" onClick={download} disabled={exporting.status.state === 'saving'}><Download size={16} aria-hidden="true" />{exporting.status.state === 'saving' ? 'Preparing…' : 'Download my data'}</button></div>
      </div>
      <div className="settings-form danger-zone">
        <h3>Delete your account</h3>
        <p className="muted">This permanently deletes your account, profile and picture, every project, saved estimate revision, price list and uploaded drawing. It cannot be undone. Copies in the hosting provider’s backups are removed when those backups expire. If you are the only admin, you must make someone else an admin first.</p>
        <div className="form-footer"><span /><button type="button" className="button danger" onClick={() => { setPassword(''); setError(''); setConfirming(true); }}>Delete my account…</button></div>
      </div>
      {confirming && (
        <ConfirmDialog title="Delete your account?" confirmLabel="Delete everything" busy={busy} error={error} onConfirm={() => void remove()} onCancel={() => setConfirming(false)}>
          <p>Your account and everything in it will be deleted now. This cannot be undone. Enter your password to confirm it is you.</p>
          <PasswordField id="delete-password" label="Current password" value={password} onChange={setPassword} autoComplete="current-password" disabled={busy} />
        </ConfirmDialog>
      )}
    </div>
  );
}
