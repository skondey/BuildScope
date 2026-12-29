// Step 2: an architectural plan is optional. Files are stored privately.
import type { ChangeEvent } from 'react';
import { FileText, Info, Upload } from 'lucide-react';
import type { DrawingDocument } from '../domain/types';
import { Note } from './common';

interface Props { documents: DrawingDocument[]; busy: boolean; onFiles: (event: ChangeEvent<HTMLInputElement>) => void; onRemove: (doc: DrawingDocument) => void; onSkip: () => void }

export function PlanStep({ documents, busy, onFiles, onRemove, onSkip }: Props) {
  return (
    <section className="card">
      <div className="section-heading">
        <div>
          <h2>Do you have an architectural plan?</h2>
          <p className="muted">Optional. Upload it and answer a few questions, or skip this and we will estimate from your answers alone.</p>
        </div>
      </div>
      <label className="upload-drop">
        <Upload size={30} aria-hidden="true" />
        <strong>{busy ? 'Uploading…' : 'Drop your plan here or choose a file'}</strong>
        <span>PDF, PNG or JPEG, up to 25 MB each. Kept private to your account.</span>
        <input type="file" accept="application/pdf,image/png,image/jpeg" multiple onChange={onFiles} disabled={busy} aria-label="Choose plan files" />
      </label>
      {documents.length > 0 && (
        <div className="document-list">
          <h3>Your plans</h3>
          {documents.map((d) => (
            <div className="document-row" key={d.id}>
              <FileText size={19} aria-hidden="true" />
              <div><strong>{d.name}</strong><span>{(d.sizeBytes / 1024).toFixed(0)} KB · {d.pageCount ? `${d.pageCount} pages` : 'uploaded'}</span></div>
              <button className="button secondary small-button" onClick={() => onRemove(d)} aria-label={`Remove ${d.name}`} disabled={busy}>Remove</button>
            </div>
          ))}
        </div>
      )}
      <div className="sample-option">
        <div><strong>No plan yet?</strong><p>That is fine. Carry on and answer a few simple questions about the building.</p></div>
        <button className="button secondary" onClick={onSkip}>I don't have a plan</button>
      </div>
      <Note tone="info"><Info size={18} aria-hidden="true" /><span>On the next page you can ask the app to read your plan. It suggests answers from the numbers written on the drawing, and you choose which to use. The estimate stays a planning estimate until you confirm the sizes.</span></Note>
    </section>
  );
}
