// Deterministic quantity and estimate calculations. Provider output never performs arithmetic.
import { addMoney, percentOf, roundMoney } from './money';
import type { EstimateRevision, EstimateSettings, EstimateTotals, QuantityLine } from './types';

export function validateQuantity(value: number | null, label = 'Quantity'): string | null {
  if (value === null || !Number.isFinite(value)) return `${label} is required`;
  if (value < 0) return `${label} cannot be negative`;
  if (value > 1_000_000_000) return `${label} exceeds the safe input limit`;
  return null;
}

export function quantityWithWaste(quantity: number, wastePercent: number): number {
  if (!Number.isFinite(quantity) || quantity < 0) throw new Error('Quantity must be a non-negative finite number');
  if (!Number.isFinite(wastePercent) || wastePercent < 0 || wastePercent > 100) throw new Error('Waste must be between 0 and 100%');
  return quantity * (1 + wastePercent / 100);
}

export function openingDeduction(grossArea: number, openings: number[]): number {
  if (grossArea < 0 || openings.some((opening) => opening < 0)) throw new Error('Areas cannot be negative');
  const deduction = openings.reduce((sum, opening) => sum + opening, 0);
  return Math.max(0, grossArea - deduction);
}

/** The line's price, only if it is in the project's currency. A price in another currency is treated as missing. */
function usablePrice(line: QuantityLine, currency?: string) {
  return line.price && (!currency || line.price.currency === currency) ? line.price : undefined;
}

function lineMaterialCost(line: QuantityLine, currency?: string): number {
  const price = usablePrice(line, currency);
  if (line.quantity === null || !price) return 0;
  const required = quantityWithWaste(line.quantity, line.wastePercent);
  const pack = price.packSize > 0 ? Math.ceil(required / price.packSize) * price.packSize : required;
  return roundMoney(pack * price.rate);
}

/** An optional amount the user typed. Empty, zero or invalid (drafts are untrusted JSON) means "not included". */
export const enteredAmount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(value, 1_000_000_000_000) : 0);

export function calculateTotals(allQuantities: QuantityLine[], settings: EstimateSettings, furnishing: number, currency?: string): EstimateTotals {
  // Items the user removed stay in the list but never count towards the estimate.
  const quantities = allQuantities.filter((line) => !line.excluded);
  const missing = (quantities.length === 0 ? ['No reviewed quantity lines'] : []).concat(quantities.flatMap((line) => {
    const errors = [] as string[];
    if (validateQuantity(line.quantity, line.description)) errors.push(`${line.description}: quantity`);
    if (!line.price) errors.push(`${line.description}: required price`);
    else if (!usablePrice(line, currency)) errors.push(`${line.description}: price is in ${line.price.currency}, not ${currency}`);
    if (line.reviewStatus !== 'reviewed') errors.push(`${line.description}: review required`);
    return errors;
  }));
  const materials = roundMoney(quantities.reduce((sum, line) => sum + lineMaterialCost(line, currency), 0));
  const lineLabor = roundMoney(quantities.reduce((sum, line) => sum + (line.quantity === null ? 0 : line.quantity * (line.laborRate ?? 0)), 0));
  // Optional labour: the amount the user knows, or else a percentage of materials. Never both, so labour is not counted twice.
  const labor = addMoney(lineLabor, enteredAmount(settings.charges.laborAmount) || percentOf(materials, settings.charges.laborPercent ?? 0));
  const lineEquipment = roundMoney(quantities.reduce((sum, line) => sum + (line.quantity === null ? 0 : line.quantity * (line.equipmentRate ?? 0)), 0));
  const equipment = addMoney(lineEquipment, enteredAmount(settings.charges.equipmentAmount));
  const base = addMoney(materials, labor, equipment);
  const delivery = percentOf(base, settings.charges.deliveryPercent);
  const taxBase = settings.charges.taxBase === 'materials-only' ? materials : settings.charges.taxBase === 'subtotal-before-tax' ? addMoney(base, delivery) : addMoney(materials, labor, equipment, delivery);
  const taxes = percentOf(taxBase, settings.charges.taxPercent);
  const overheadBase = settings.charges.overheadBase === 'materials-labor' ? addMoney(materials, labor) : addMoney(base, delivery, taxes, furnishing);
  const overhead = percentOf(overheadBase, settings.charges.overheadPercent);
  const contingencyBase = settings.charges.contingencyBase === 'materials-labor-equipment' ? base : addMoney(base, delivery, taxes, overhead, furnishing);
  const contingency = percentOf(contingencyBase, settings.charges.contingencyPercent);
  const total = addMoney(materials, labor, equipment, furnishing, delivery, taxes, overhead, contingency);
  return { materials, labor, equipment, furnishing: roundMoney(furnishing), delivery, taxes, overhead, contingency, total, complete: missing.length === 0, missing };
}

export function calculateRevision(revision: Omit<EstimateRevision, 'totals'>): EstimateRevision {
  const furnishing = revision.project.includeFurnishing ? revision.project.furnishingAllowance : 0;
  return { ...revision, totals: calculateTotals(revision.quantities, revision.settings, furnishing, revision.project.currency) };
}
