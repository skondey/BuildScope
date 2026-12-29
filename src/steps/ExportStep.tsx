// Step 7: save a permanent revision and export it.
import { AlertTriangle, Check, FileSpreadsheet, FileText, Save } from 'lucide-react';
import { formatMoney } from '../domain/format';
import type { EstimateRevision, EstimateTotals } from '../domain/types';

interface Props { revision: EstimateRevision | null; totals: EstimateTotals; currency: string; busy: boolean; onSave: () => void; onCsv: () => void; onPdf: () => void }

export function ExportStep({ revision, totals, currency, busy, onSave, onCsv, onPdf }: Props) {
  return (
    <section className="card">
      <div className="section-heading">
        <div>
          <h2>Save and download</h2>
          <p className="muted">Saving makes a permanent copy. Later price changes never alter it, and you can save another version any time.</p>
        </div>
        <button className="button primary" onClick={onSave} disabled={!totals.complete || busy}><Save size={16} aria-hidden="true" />{busy ? 'Saving…' : 'Save this estimate'}</button>
      </div>
      {!totals.complete && (
        <div className="check-banner" role="status"><AlertTriangle size={18} aria-hidden="true" /><span>To save, every item needs a quantity you have checked and a price, or be unticked. {totals.missing.length} thing{totals.missing.length === 1 ? '' : 's'} left. Go back to Materials or Prices.</span></div>
      )}
      <div className="export-summary">
        <div className="export-total">
          <span>{revision ? `Saved estimate, version ${revision.revisionNumber}` : totals.complete ? 'Planning estimate, not saved yet' : 'Partial total, not complete'}</span>
          <strong>{formatMoney(revision?.totals.total ?? totals.total, currency)}</strong>
          <small>{revision ? `Saved ${new Date(revision.createdAt).toLocaleString()}` : 'Planning estimate only. Not a quote.'}</small>
        </div>
        <div className="export-actions">
          <button className="button secondary" onClick={onCsv} disabled={!revision}><FileSpreadsheet size={17} aria-hidden="true" />Download spreadsheet (CSV)</button>
          <button className="button secondary" onClick={onPdf} disabled={!revision}><FileText size={17} aria-hidden="true" />Download PDF report</button>
        </div>
      </div>
      <div className="export-includes">
        <h3>The downloads include</h3>
        <div className="include-grid">{['Every material with its quantity and unit', 'How each quantity was worked out', 'The price you entered and when', 'Separate subtotals and extra costs', 'What is not included', 'A reminder that this is a planning estimate'].map((item) => <span key={item}><Check size={15} aria-hidden="true" />{item}</span>)}</div>
      </div>
    </section>
  );
}
