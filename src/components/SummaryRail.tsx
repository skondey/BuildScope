// Persistent estimate summary. Never shows a zero total for an estimate that has not been calculated,
// and never uses success styling while prices or quantities are unverified.
import { AlertTriangle, Info } from 'lucide-react';
import { formatMoney } from '../domain/format';
import type { EstimateTotals, Project, QuantityLine } from '../domain/types';

type Quality = 'empty' | 'incomplete' | 'provisional' | 'verified';

export function estimateQuality(quantities: QuantityLine[], totals: EstimateTotals): Quality {
  const active = quantities.filter((line) => !line.excluded);
  if (active.length === 0) return 'empty';
  if (!totals.complete) return 'incomplete';
  const provisional = active.some((line) => line.quantityOrigin === 'provisional-allowance' || line.price?.verificationStatus !== 'verified');
  return provisional ? 'provisional' : 'verified';
}

const qualityText: Record<Quality, string> = { empty: 'Not started', incomplete: 'Incomplete', provisional: 'Provisional', verified: 'Verified inputs' };
const qualityClass: Record<Quality, string> = { empty: 'neutral', incomplete: 'error', provisional: 'warning', verified: 'reviewed' };

export function SummaryRail({ project, quantities, totals }: { project: Project; quantities: QuantityLine[]; totals: EstimateTotals }) {
  const quality = estimateQuality(quantities, totals);
  const active = quantities.filter((line) => !line.excluded);
  const reviewed = active.filter((line) => line.reviewStatus === 'reviewed').length;
  const priced = active.filter((line) => line.price).length;
  const rows: Array<[string, number]> = [['Materials', totals.materials], ['Labour', totals.labor], ['Equipment', totals.equipment], ['Delivery', totals.delivery], ['Taxes', totals.taxes], ['Overhead', totals.overhead], ['Contingency', totals.contingency]];
  const money = (value: number) => formatMoney(value, project.currency);
  return (
    <aside className="summary-rail" aria-labelledby="summary-title">
      <div className="summary-head">
        <h2 id="summary-title">Estimate summary</h2>
        <span className={`badge ${qualityClass[quality]}`}>{qualityText[quality]}</span>
      </div>
      {quality === 'empty' ? (
        <p className="summary-empty"><Info size={16} aria-hidden="true" />No total yet. Answer the questions and add prices to see your estimate grow here.</p>
      ) : (
        <>
          <div className="summary-total">
            <span>{quality === 'incomplete' ? 'Partial total' : 'Working total'} ({project.currency})</span>
            <strong className="num">{priced === 0 ? 'No prices yet' : money(totals.total)}</strong>
            <small>{quality === 'incomplete' ? (priced === 0 ? 'Enter prices to see a total.' : `${priced} of ${active.length} items priced. Items without a price are left out, so this is not the full cost.`) : quality === 'provisional' ? 'Planning estimate. Prices come from you, from shop pages, or from AI estimates. Check the marked ones locally.' : 'Based on verified prices and reviewed quantities.'}</small>
          </div>
          <dl className="summary-rows">
            {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="num">{value === 0 && label !== 'Materials' ? 'Not included' : money(value)}</dd></div>)}
            <div><dt>Furnishing</dt><dd className="num">{project.includeFurnishing ? money(totals.furnishing) : 'Excluded'}</dd></div>
          </dl>
          <p className="summary-progress">{reviewed} of {active.length} items checked</p>
        </>
      )}
      {totals.missing.length > 0 && quantities.length > 0 && (
        <div className="summary-missing" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <div>
            <strong>Needs attention</strong>
            <ul>{totals.missing.slice(0, 4).map((item) => <li key={item}>{item}</li>)}</ul>
            {totals.missing.length > 4 && <span>and {totals.missing.length - 4} more</span>}
          </div>
        </div>
      )}
    </aside>
  );
}
