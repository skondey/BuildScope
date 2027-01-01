// Modal confirmation. Traps focus, closes on Escape, and returns focus to the control that opened it.
import { useEffect, useRef } from 'react';

interface Props { title: string; children: React.ReactNode; confirmLabel: string; tone?: 'danger' | 'primary'; busy?: boolean; error?: string; onConfirm: () => void; onCancel: () => void }

export function ConfirmDialog({ title, children, confirmLabel, tone = 'danger', busy = false, error, onConfirm, onCancel }: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    return () => opener?.focus?.();
  }, []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && !busy) { event.stopPropagation(); onCancel(); return; }
    if (event.key !== 'Tab' || !dialog.current) return;
    const items = Array.from(dialog.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'));
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  return (
    <div className="modal-backdrop" role="presentation" onKeyDown={onKeyDown}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body" ref={dialog}>
        <h2 id="confirm-title">{title}</h2>
        <div id="confirm-body" className="modal-body">{children}</div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button ref={cancel} className="button secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className={`button ${tone}`} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
