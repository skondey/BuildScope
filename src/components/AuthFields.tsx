// Accessible form fields shared by the account screens.
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface BaseProps { id: string; label: string; value: string; onChange: (value: string) => void; error?: string; autoComplete: string; hint?: string; disabled?: boolean }

export function TextField({ id, label, type = 'text', value, onChange, error, autoComplete, disabled, maxLength }: BaseProps & { type?: string; maxLength?: number }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <input id={id} name={id} type={type} value={value} maxLength={maxLength} disabled={disabled} onChange={(event) => onChange(event.target.value)} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} />
      {error && <span id={`${id}-error`} className="field-error">{error}</span>}
    </div>
  );
}

export function PasswordField({ id, label, value, onChange, error, autoComplete, hint, disabled }: BaseProps) {
  const [shown, setShown] = useState(false);
  const describedBy = [error ? `${id}-error` : '', hint ? `${id}-hint` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="password-wrap">
        <input id={id} name={id} type={shown ? 'text' : 'password'} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} autoComplete={autoComplete} aria-invalid={Boolean(error)} aria-describedby={describedBy} />
        <button type="button" className="password-toggle" onClick={() => setShown((current) => !current)} aria-pressed={shown} aria-label={shown ? 'Hide password' : 'Show password'}>{shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button>
      </div>
      {hint && !error && <span id={`${id}-hint`} className="field-hint">{hint}</span>}
      {error && <span id={`${id}-error`} className="field-error">{error}</span>}
    </div>
  );
}
