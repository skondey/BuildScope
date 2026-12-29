// Price CSV import dialog. Traps focus and restores it to the opening control.
import { ChangeEvent, useEffect, useRef } from 'react';
import { AlertTriangle, Upload, X } from 'lucide-react';

interface Props { errors: string[]; onImport: (event: ChangeEvent<HTMLInputElement>) => void; onClose: () => void }

export function ImportDialog({ errors, onImport, onClose }: Props) {
  const dialog = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => { const opener = document.activeElement as HTMLElement | null; close.current?.focus(); return () => opener?.focus?.(); }, []);
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') { onClose(); return; }
    if (event.key !== 'Tab' || !dialog.current) return;
    const items = Array.from(dialog.current.querySelectorAll<HTMLElement>('button, a[href], input'));
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  return (
    <div className="modal-backdrop" role="presentation" onKeyDown={onKeyDown}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title" ref={dialog}>
        <div className="modal-header">
          <div><p className="eyebrow">Price list</p><h2 id="import-title">Upload your price sheet</h2></div>
          <button ref={close} className="icon-button" onClick={onClose} aria-label="Close import dialog"><X aria-hidden="true" /></button>
        </div>
        <p className="muted">Upload the sheet you downloaded from the Prices page, with the price column filled in. Rows with no price are skipped. Rows with a problem are listed here and not imported, and your existing prices stay as they are. Prices from your own sheet are marked as entered by you.</p>
        <label className="upload-drop compact"><Upload size={22} aria-hidden="true" /><strong>Choose your price sheet (CSV)</strong><span>Up to 2 MB. Checked before anything is saved.</span><input type="file" accept=".csv,text/csv" onChange={onImport} /></label>
        {errors.length > 0 && <div className="error-list" role="alert">{errors.slice(0, 20).map((error) => <div key={error}><AlertTriangle size={15} aria-hidden="true" />{error}</div>)}{errors.length > 20 && <div>and {errors.length - 20} more.</div>}</div>}
      </section>
    </div>
  );
}
