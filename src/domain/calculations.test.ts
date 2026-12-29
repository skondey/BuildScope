// Unit tests for quantity arithmetic, pack rounding, and charge bases.
import { describe, expect, it } from 'vitest';
import { calculateTotals, openingDeduction, quantityWithWaste } from './calculations';
import { addMoney } from './money';
import type { EstimateSettings, QuantityLine } from './types';
const settings: EstimateSettings = { estimateDate: '2025-01-01', calculationVersion: '1.0.0', charges: { deliveryPercent: 0, taxPercent: 10, taxBase: 'materials-only', overheadPercent: 5, overheadBase: 'materials-labor', contingencyPercent: 10, contingencyBase: 'pre-contingency' } };
const line = (price?: number): QuantityLine => ({ id: 'x', section: 'test', description: 'Synthetic item', specification: 'test', quantity: 10, unit: 'each', wastePercent: 10, quantityOrigin: 'user-entered', formula: 'input', assumptions: 'synthetic fixture', reviewStatus: 'reviewed', price: price === undefined ? undefined : { id: 'p', description: 'x', specification: 'x', grade: 'x', purchaseUnit: 'each', country: 'GH', region: 'GA', currency: 'GHS', rate: price, sourceReference: 'TEST', effectiveDate: '2025-01-01', retrievedAt: '2025-01-01', taxIncluded: false, deliveryIncluded: false, verificationStatus: 'user-imported', minOrder: 1, packSize: 1 } });
describe('quantity and estimate calculations', () => {
  it('applies waste without double application', () => expect(quantityWithWaste(10, 10)).toBe(11));
  it('matches the acceptance material fixture', () => expect(calculateTotals([line(25)], { ...settings, charges: { ...settings.charges, taxPercent: 0, overheadPercent: 0, contingencyPercent: 0 } }, 0).materials).toBe(275));
  it('rounds purchase packs up', () => expect(calculateTotals([{ ...line(25), quantity: 1.1, wastePercent: 0, price: { ...line(25).price!, packSize: 1 } }], { ...settings, charges: { ...settings.charges, taxPercent: 0, overheadPercent: 0, contingencyPercent: 0 } }, 0).materials).toBe(50));
  it('deducts openings but never below zero', () => expect(openingDeduction(100, [12, 8])).toBe(80));
  it('keeps decimal money deterministic', () => expect(addMoney(0.1, 0.2)).toBe(0.3));
  it('marks missing prices incomplete instead of zero verified cost', () => { const result = calculateTotals([line()], settings, 0); expect(result.complete).toBe(false); expect(result.missing).toContain('Synthetic item: required price'); expect(result.materials).toBe(0); });
  const flat = { ...settings, charges: { ...settings.charges, taxPercent: 0, overheadPercent: 0, contingencyPercent: 0 } };
  it('leaves excluded items out of the total and out of the missing list', () => {
    const removed = { ...line(), id: 'y', description: 'Removed item', excluded: true };
    const result = calculateTotals([line(25), removed], flat, 0);
    expect(result.total).toBe(275);
    expect(result.complete).toBe(true);
    expect(result.missing.join(' ')).not.toContain('Removed item');
  });
  it('adds a labour allowance as a percentage of materials', () => {
    const withLabor = calculateTotals([line(25)], { ...flat, charges: { ...flat.charges, laborPercent: 40 } }, 0);
    expect(withLabor.materials).toBe(275);
    expect(withLabor.labor).toBe(110);
    expect(withLabor.total).toBe(385);
    expect(calculateTotals([line(25)], flat, 0).labor).toBe(0);
  });
  it('adds furnishing exactly and recalculates percentage bases', () => { const result = calculateTotals([line(25)], { ...settings, charges: { ...settings.charges, taxPercent: 0, overheadPercent: 0, contingencyPercent: 0 } }, 500); expect(result.furnishing).toBe(500); expect(result.total).toBe(775); });
});
