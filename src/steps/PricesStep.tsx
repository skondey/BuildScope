// Step 5: a price for every item. Type it in, or upload a price sheet. Entered prices are remembered.
import { AlertTriangle, Download, Info, Plus } from 'lucide-react';
import { formatMoney, priceStatusLabels } from '../domain/format';
import type { QuantityLine } from '../domain/types';
import { isHttpUrl } from '../domain/webPrices';
import { Note, unitLabel } from './common';
import { PriceSearchPanel, SearchState } from './PriceSearchPanel';
import { NumberInput } from './NumberInput';

interface Props { lines: QuantityLine[]; currency: string; countryName: string; search: SearchState; searchEnabled: boolean; onPrice: (id: string, rate: number | null) => void; onImport: () => void; onDownload: () => void; onSearch: () => void; onCancelSearch: () => void }

export function PricesStep({ lines, currency, countryName, search, searchEnabled, onPrice, onImport, onDownload, onSearch, onCancelSearch }: Props) {
  const active = lines.filter((l) => !l.excluded);
  const missing = active.filter((l) => !l.price).length;
  const sections = Array.from(new Set(active.map((l) => l.section)));
  return (
    <section className="card wide-card">
      <div className="section-heading">
        <div>
          <h2>Prices for {countryName || 'your country'}</h2>
          <p className="muted">Enter what each item costs where you are, in {currency}. We remember your prices, so next time they are filled in for you.</p>
        </div>
        <div className="inline-actions">
          <button className="button secondary" onClick={onDownload}><Download size={16} aria-hidden="true" />Download price sheet</button>
          <button className="button secondary" onClick={onImport}><Plus size={16} aria-hidden="true" />Upload filled sheet</button>
        </div>
      </div>
      <PriceSearchPanel enabled={searchEnabled} missing={missing} state={search} countryName={countryName} onStart={onSearch} onCancel={onCancelSearch} />
      <Note tone="info"><Info size={18} aria-hidden="true" /><span>Tip: download the price sheet, fill in the price column in Excel or Google Sheets, and upload it back. It is faster than typing each one. A price should be for one unit, as shown beside the box.</span></Note>
      <div className={`check-banner ${missing === 0 ? 'ok' : ''}`} role="status">
        {missing === 0 ? <Info size={18} aria-hidden="true" /> : <AlertTriangle size={18} aria-hidden="true" />}
        <span>{missing === 0 ? 'Every item has a price.' : `${missing} of ${active.length} items have no price yet. Items without a price are not counted in the total.`}</span>
      </div>
      {sections.map((section) => (
        <div className="material-section" key={section}>
          <h3>{section}</h3>
          <div className="price-table-wrap">
            <table className="materials-table">
              <caption className="sr-only">{section}</caption>
              <thead><tr><th scope="col">Material</th><th scope="col" className="num">Needed</th><th scope="col">Price per unit ({currency})</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {active.filter((l) => l.section === section).map((l) => (
                  <tr key={l.id}>
                    <td data-label="Material"><strong>{l.description}</strong><span>{l.specification}</span></td>
                    <td className="num" data-label="Needed">{l.quantity ?? 0} {unitLabel(l.unit, l.quantity ?? 0)}</td>
                    <td data-label="Price per unit">
                      <div className="qty-cell">
                        <NumberInput min="0" step="any" value={l.price?.rate ?? null} placeholder="Enter price" aria-label={`Price of one ${unitLabel(l.unit, 1)} of ${l.description} in ${currency}`}
                          onValue={(v) => onPrice(l.id, v === null || v < 0 ? null : v)} />
                        <span>per {unitLabel(l.unit, 1)}</span>
                      </div>
                      {l.price && <span className="waste-note">{formatMoney(l.price.rate, l.price.currency)}</span>}
                    </td>
                    <td data-label="Status">
                      <span className={`badge ${l.price ? 'warning' : 'error'}`}>{l.price ? (l.price.basis === 'estimate' ? 'AI estimate, not verified' : priceStatusLabels[l.price.verificationStatus] ?? 'Entered by you') : 'No price yet'}</span>
                      {l.price?.verificationStatus === 'provisional' && l.price.basis === 'estimate' && (
                        <details className="source-details estimate">
                          <summary>AI estimate, check locally</summary>
                          <p>Typical range {formatMoney(l.price.rateLow ?? l.price.rate, l.price.currency)} to {formatMoney(l.price.rateHigh ?? l.price.rate, l.price.currency)} per {unitLabel(l.unit, 1)}. We use the middle.</p>
                          <p className="small">No shop price was found, so this is an estimate from general knowledge of prices in {countryName || 'your country'}, adjusted to the real prices found. Replace it with a quote from a local supplier.</p>
                        </details>
                      )}
                      {l.price?.verificationStatus === 'provisional' && l.price.basis !== 'estimate' && (
                        <details className="source-details">
                          <summary>{l.price.confidence === 'medium' ? 'Source (2 or more shops agree)' : 'Source (one shop, check it)'}</summary>
                          <p>{isHttpUrl(l.price.sourceUrl) ? <a href={l.price.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">{l.price.sourceReference}</a> : l.price.sourceReference}, {l.price.effectiveDate}</p>
                          {l.price.rateLow !== undefined && l.price.rateHigh !== undefined && <p className="small">The page gives a range of {formatMoney(l.price.rateLow, l.price.currency)} to {formatMoney(l.price.rateHigh, l.price.currency)}. We use the middle.</p>}
                          {l.price.evidence && <blockquote>"{l.price.evidence}"</blockquote>}
                          <p className="small">Type your own price in the box to replace it.</p>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </section>
  );
}
