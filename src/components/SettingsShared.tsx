// Small building blocks shared by the account settings panels: a labelled field, a save-status line and a dirty-state guard.
import { useEffect, useState } from 'react';
export function Field({ id, label, value, onChange, type = 'text', autoComplete, maxLength, hint, optional, error, inputMode, disabled }: {
  id: string; label: string; value: string; onChange: (value: string) => void; type?: string; autoComplete?: string; maxLength?: number;
  hint?: string; optional?: boolean; error?: string; inputMode?: 'text' | 'tel' | 'email' | 'numeric'; disabled?: boolean;
}) {
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}{optional && <span className="optional"> (optional)</span>}</label>
      <input id={id} name={id} type={type} value={value} maxLength={maxLength} inputMode={inputMode} disabled={disabled} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={describedBy} />
      {hint && <span id={`${id}-hint`} className="field-hint">{hint}</span>}
      {error && <span id={`${id}-error`} className="field-error">{error}</span>}
    </div>
  );
}
export type SaveStatus = { state: 'idle' } | { state: 'saving' } | { state: 'saved'; at: number } | { state: 'error'; message: string };
/** Shows Saving… and Saved only for what the server actually acknowledged. Failed saves keep the typed values. */
export function useSaveStatus() {
  const [status, setStatus] = useState<SaveStatus>({ state: 'idle' });
  const run = async (task: () => Promise<void>) => {
    if (status.state === 'saving') return false;
    setStatus({ state: 'saving' });
    try { await task(); setStatus({ state: 'saved', at: Date.now() }); return true; }
    catch (e) { setStatus({ state: 'error', message: (e as Error).message }); return false; }
  };
  return { status, run, reset: () => setStatus({ state: 'idle' }) };
}
export function SaveLine({ status }: { status: SaveStatus }) {
  return (
    <p className={`save-line ${status.state}`} role={status.state === 'error' ? 'alert' : 'status'} aria-live="polite">
      {status.state === 'saving' && 'Saving…'}
      {status.state === 'saved' && 'Saved'}
      {status.state === 'error' && status.message}
    </p>
  );
}
/** Warns before the tab is closed or reloaded with unsaved edits. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}
export const PHONE_PATTERN = /^\+?[\d\s().-]{3,40}$/;
