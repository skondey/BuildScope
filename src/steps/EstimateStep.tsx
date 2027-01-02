// Step 6: extra costs on top of materials, in plain language. Every percentage says what it is a percentage of.
import { Info } from 'lucide-react';
import { enteredAmount } from '../domain/calculations';
import type { EstimateSettings } from '../domain/types';
import { Field, Note } from './common';
import { NumberInput } from './NumberInput';

interface Props { settings: EstimateSettings; furnishing: boolean; furnishingAllowance: number; currency: string; onSettings: (next: EstimateSettings) => void; onFurnishing: (patch: { include?: boolean; allowance?: number }) => void; onContinue: () => void }

const pct = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);

export function EstimateStep({ settings, furnishing, furnishingAllowance, currency, onSettings, onFurnishing, onContinue }: Props) {
  const c = settings.charges;
  const laborKnown = enteredAmount(c.laborAmount) > 0;
  const amount = (n: number | null) => (n === null ? undefined : Math.max(0, n));
  const set = (patch: Partial<typeof c>) => onSettings({ ...settings, charges: { ...c, ...patch } });
  return (
    <section className="card">
      <div className="section-heading">
        <div>
          <h2>Other costs</h2>
          <p className="muted">Materials are only part of a building cost. Add what you know and leave the rest empty. An empty cost is shown as not included, never as free.</p>
        </div>
      </div>
      <div className="cost-group">
        <h3>Labour and equipment <span className="optional-tag">Optional</span></h3>
        <p className="muted">If a builder has told you these costs, add them. If you don't know, leave them empty.</p>
        <div className="form-grid">
          <Field label={`Labour cost (${currency})`} hint="Builders' wages for the whole job."><NumberInput min="0" step="any" placeholder="Leave empty if not sure" value={c.laborAmount ?? null} onValue={(v) => set({ laborAmount: amount(v) })} /></Field>
          <Field label={`Equipment cost (${currency})`} hint="Hire of mixers, scaffolding, diggers and tools."><NumberInput min="0" step="any" placeholder="Leave empty if not sure" value={c.equipmentAmount ?? null} onValue={(v) => set({ equipmentAmount: amount(v) })} /></Field>
          <Field label="Or labour as a % of materials" hint={laborKnown ? 'Not used, because you entered a labour cost.' : 'A rough guide when you have no figure. Often 30 to 50%, but it varies a lot by country.'}><NumberInput min="0" max="100" step="any" emptyIsZero placeholder="Leave empty if not sure" disabled={laborKnown} value={c.laborPercent || null} onValue={(v) => set({ laborPercent: pct(v ?? 0) })} /></Field>
        </div>
      </div>
      <h3 className="cost-heading">Other charges</h3>
      <div className="form-grid">
        <Field label="Delivery and transport, %" hint="Of materials, labour and equipment."><NumberInput min="0" max="100" step="any" emptyIsZero value={c.deliveryPercent} onValue={(v) => set({ deliveryPercent: pct(v ?? 0) })} /></Field>
        <Field label="Tax (VAT or sales tax), %" hint="Skip if your prices already include tax."><NumberInput min="0" max="100" step="any" emptyIsZero value={c.taxPercent} onValue={(v) => set({ taxPercent: pct(v ?? 0) })} /></Field>
        <Field label="Contractor overhead and profit, %" hint="Of everything above."><NumberInput min="0" max="100" step="any" emptyIsZero value={c.overheadPercent} onValue={(v) => set({ overheadPercent: pct(v ?? 0) })} /></Field>
        <Field label="Spare money for surprises (contingency), %" hint="A budget cushion, not a measure of accuracy. 5 to 10% is common."><NumberInput min="0" max="100" step="any" emptyIsZero value={c.contingencyPercent} onValue={(v) => set({ contingencyPercent: pct(v ?? 0) })} /></Field>
      </div>
      <details className="more-details">
        <summary>How the percentages are added up</summary>
        <div className="form-grid">
          <Field label="Tax applies to"><select value={c.taxBase} onChange={(e) => set({ taxBase: e.target.value as typeof c.taxBase })}><option value="materials-labor-equipment-delivery">Materials, labour, equipment and delivery</option><option value="materials-only">Materials only</option><option value="subtotal-before-tax">Everything before tax</option></select></Field>
          <Field label="Overhead applies to"><select value={c.overheadBase} onChange={(e) => set({ overheadBase: e.target.value as typeof c.overheadBase })}><option value="pre-overhead">Everything before overhead</option><option value="materials-labor">Materials and labour only</option></select></Field>
        </div>
      </details>
      <div className="furnishing-toggle">
        <label className="switch-label"><input type="checkbox" checked={furnishing} onChange={(e) => onFurnishing({ include: e.target.checked })} /><span>Add a furnishing budget</span></label>
        <p>Beds, sofas, kitchen units and so on. Kept as a separate line so you can switch it off.</p>
        {furnishing && <Field label={`Furnishing budget (${currency})`}><NumberInput min="0" step="any" emptyIsZero value={furnishingAllowance} onValue={(v) => onFurnishing({ allowance: Math.max(0, v ?? 0) })} /></Field>}
      </div>
      <Note tone="info"><Info size={18} aria-hidden="true" /><span>Land, permits, design fees, site clearing, septic tank and external works such as fences and driveways are not included.</span></Note>
      <div className="step-cta"><button className="button primary" onClick={onContinue}>Review my estimate</button></div>
    </section>
  );
}
