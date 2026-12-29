import { describe, expect, it } from 'vitest';
import { defaultAnswers, generateMaterials } from '../estimator/engine';
import { calculateRevision, calculateTotals } from './calculations';
import { applyRememberedPrices, dropMismatchedPrices, makeUserPrice, priceFitsProject } from './priceMemory';
import { applyWebPrices, WebPriceResult } from './webPrices';
import type { EstimateSettings, Project, QuantityLine } from './types';

const GH = { country: 'GH', region: '', currency: 'GHS' };
const KE = { country: 'KE', region: '', currency: 'KES' };
const settings: EstimateSettings = { estimateDate: '2026-01-01', calculationVersion: '2', charges: { deliveryPercent: 0, taxPercent: 0, taxBase: 'materials-only', overheadPercent: 0, overheadBase: 'pre-overhead', contingencyPercent: 0, contingencyBase: 'pre-contingency' } };
const reviewed = (lines: QuantityLine[]) => lines.map((l) => ({ ...l, reviewStatus: 'reviewed' as const }));
const est = (key: string, low: number, high: number): WebPriceResult => ({ key, status: 'found', basis: 'estimate', rate: (low + high) / 2, low, high, confidence: 'low', sources: [] });

/** A Ghana project with every item priced (cedis). */
function pricedGhana() {
  const base = generateMaterials({ ...defaultAnswers('GH'), floorAreaM2: 120 });
  return base.map((l, i) => ({ ...l, price: makeUserPrice(l, 10 + i, GH) }));
}

describe('a price only fits the country and currency it was made for', () => {
  const cement = pricedGhana().find((l) => l.materialKey === 'cement-50kg')!;
  it('fits the same place and nowhere else', () => {
    expect(priceFitsProject(cement.price, GH)).toBe(true);
    expect(priceFitsProject(cement.price, KE)).toBe(false);
    expect(priceFitsProject(cement.price, { country: 'NG', currency: 'GHS' })).toBe(false);
    expect(priceFitsProject(cement.price, { country: 'GH', currency: 'USD' })).toBe(false);
    expect(priceFitsProject(undefined, GH)).toBe(false);
  });
  it('treats a price with no country as fitting any country using the same currency', () => {
    expect(priceFitsProject({ ...cement.price!, country: '' }, { country: 'KE', currency: 'GHS' })).toBe(true);
    expect(priceFitsProject({ ...cement.price!, country: '' }, KE)).toBe(false);
  });
});

describe('switching country', () => {
  it('removes every price from the old country and leaves quantities alone', () => {
    const lines = pricedGhana();
    const out = dropMismatchedPrices(lines, KE);
    expect(out.removed).toBe(lines.length);
    expect(out.lines.every((l) => !l.price && !l.priceId)).toBe(true);
    expect(out.lines.map((l) => l.quantity)).toEqual(lines.map((l) => l.quantity));
  });
  it('removes nothing when the country has not changed', () => {
    const lines = pricedGhana();
    const out = dropMismatchedPrices(lines, GH);
    expect(out.removed).toBe(0);
    expect(out.lines).toBe(lines);
  });
  it('keeps only the prices that fit when some lines were priced in the new place', () => {
    const lines = pricedGhana();
    const kenya = makeUserPrice(lines[0], 500, KE);
    const mixed = [{ ...lines[0], price: kenya }, ...lines.slice(1)];
    const out = dropMismatchedPrices(mixed, KE);
    expect(out.removed).toBe(lines.length - 1);
    expect(out.lines[0].price?.currency).toBe('KES');
  });
  it('fills in saved prices for the new country, not the old one', () => {
    const lines = pricedGhana();
    const cement = lines.find((l) => l.materialKey === 'cement-50kg')!;
    const memory = [cement.price!, makeUserPrice(cement, 750, KE)];
    const cleared = dropMismatchedPrices(lines, KE).lines;
    const filled = applyRememberedPrices(cleared, memory, KE);
    expect(filled.applied).toBe(1);
    expect(filled.lines.find((l) => l.materialKey === 'cement-50kg')?.price).toMatchObject({ currency: 'KES', rate: 750, country: 'KE' });
  });
  it('lets the search treat the old country\'s items as unpriced, so estimates are for the new country', () => {
    const cleared = dropMismatchedPrices(pricedGhana(), KE).lines;
    const { lines, applied } = applyWebPrices(cleared, [est('sand', 3000, 5000)], KE);
    expect(applied).toBe(1);
    expect(lines.find((l) => l.materialKey === 'sand')?.price).toMatchObject({ currency: 'KES', country: 'KE', basis: 'estimate', id: 'estimate-KE-sand' });
  });
  it('would have wrongly kept the old prices before the fix: applying new-country prices skips priced lines', () => {
    const stale = pricedGhana();
    expect(applyWebPrices(stale, [est('sand', 3000, 5000)], KE).applied).toBe(0);
  });
});

describe('totals never mix currencies', () => {
  it('counts a price in another currency as missing, never as cost', () => {
    const lines = reviewed(pricedGhana());
    const asKenya = calculateTotals(lines, settings, 0, 'KES');
    expect(asKenya.materials).toBe(0);
    expect(asKenya.total).toBe(0);
    expect(asKenya.complete).toBe(false);
    expect(asKenya.missing[0]).toMatch(/price is in GHS, not KES/);
    expect(calculateTotals(lines, settings, 0, 'GHS').materials).toBeGreaterThan(0);
    expect(calculateTotals(lines, settings, 0, 'GHS').complete).toBe(true);
  });
  it('applies the same rule when a whole revision is calculated', () => {
    const project = { id: 'p', name: 'x', country: 'KE', currency: 'KES' } as Project;
    const { totals } = calculateRevision({ id: 'r', projectId: 'p', revisionNumber: 1, createdAt: '2026-01-01', project, documents: [], quantities: reviewed(pricedGhana()), prices: [], settings });
    expect(totals.total).toBe(0);
    expect(totals.complete).toBe(false);
  });
  it('still totals normally when no currency is given', () => {
    expect(calculateTotals(reviewed(pricedGhana()), settings, 0).materials).toBeGreaterThan(0);
  });
});
