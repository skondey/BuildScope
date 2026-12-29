// Step 4: the full materials list with quantities. Everything can be edited or removed.
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { QuantityLine } from '../domain/types';
import { Note, unitLabel } from './common';
import { NumberInput } from './NumberInput';

interface Props { lines: QuantityLine[]; warnings: string[]; assumptions: string[]; onChange: (id: string, patch: Partial<QuantityLine>) => void; onConfirmAll: () => void; onRegenerate: () => void }

export function MaterialsStep({ lines, warnings, assumptions, onChange, onConfirmAll, onRegenerate }: Props) {
  const active = lines.filter((l) => !l.excluded);
  const unchecked = active.filter((l) => l.reviewStatus !== 'reviewed').length;
  const sections = Array.from(new Set(lines.map((l) => l.section)));
  return (
    <section className="card wide-card">
      <div className="section-heading">
        <div>
          <h2>Your materials list</h2>
          <p className="muted">Everything we think you need, with quantities worked out from your answers. Change a number, or untick anything you don't need.</p>
        </div>
        <button className="button secondary" onClick={onRegenerate}>Change my answers</button>
      </div>

      {lines.length === 0 ? (
        <div className="empty-state"><p>No materials yet. Answer the questions first.</p></div>
      ) : (
        <>
          {warnings.length > 0 && <div className="check-banner" role="alert"><AlertTriangle size={18} aria-hidden="true" /><div><strong>Please check these numbers</strong><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div></div>}
          <details className="more-details"><summary>What we assumed</summary><ul className="assumption-list">{assumptions.map((a) => <li key={a}>{a}</li>)}</ul></details>
          <div className={`check-banner ${unchecked === 0 ? 'ok' : ''}`} role="status">
            {unchecked === 0 ? <CheckCircle2 size={18} aria-hidden="true" /> : <AlertTriangle size={18} aria-hidden="true" />}
            <span>{unchecked === 0 ? `All ${active.length} items confirmed.` : `${unchecked} of ${active.length} items still to confirm. Look through the list, then confirm.`}</span>
            {unchecked > 0 && <button className="button primary" onClick={onConfirmAll}>I have checked the list</button>}
          </div>
          {sections.map((section) => (
            <div className="material-section" key={section}>
              <h3>{section}</h3>
              <div className="price-table-wrap">
                <table className="materials-table">
                  <caption className="sr-only">{section}</caption>
                  <thead><tr><th scope="col">Use</th><th scope="col">Material</th><th scope="col" className="num">Quantity</th><th scope="col">How we worked it out</th></tr></thead>
                  <tbody>
                    {lines.filter((l) => l.section === section).map((l) => (
                      <tr key={l.id} className={l.excluded ? 'row-off' : ''}>
                        <td data-label="Include"><input type="checkbox" checked={!l.excluded} onChange={(e) => onChange(l.id, { excluded: !e.target.checked })} aria-label={`Include ${l.description}`} className="include-box" /></td>
                        <td data-label="Material"><strong>{l.description}</strong><span>{l.specification}</span></td>
                        <td className="num" data-label="Quantity">
                          <div className="qty-cell">
                            <NumberInput min="0" step="any" value={l.quantity} disabled={l.excluded} aria-label={`Quantity of ${l.description} in ${unitLabel(l.unit)}`} onValue={(v) => onChange(l.id, { quantity: v === null ? null : Math.max(0, v), quantityOrigin: 'user-entered', reviewStatus: 'review-needed' })} />
                            <span>{unitLabel(l.unit, l.quantity ?? 0)}</span>
                          </div>
                          {l.wastePercent > 0 && <span className="waste-note">+{l.wastePercent}% spare</span>}
                        </td>
                        <td className="formula-cell" data-label="How we worked it out">{l.formula}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <Note><AlertTriangle size={17} aria-hidden="true" /><span>These are planning quantities worked out from your answers, not measurements from a drawing. Spare percentages cover cutting and breakage and are added when we price the list.</span></Note>
        </>
      )}
    </section>
  );
}
