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

function lineMaterialCost(line: QuantityLine): number {
  if (line.quantity === null || !line.price) return 0;
  const required = quantityWithWaste(line.quantity, line.wastePercent);
  const pack = line.price.packSize > 0 ? Math.ceil(required / line.price.packSize) * line.price.packSize : required;
  return roundMoney(pack * line.price.rate);
}

export function calculateTotals(quantities: QuantityLine[], settings: EstimateSettings, furnishing: number): EstimateTotals {
  const missing = (quantities.length === 0 ? ['No reviewed quantity lines'] : []).concat(quantities.flatMap((line) => {
    const errors = [] as string[];
    if (validateQuantity(line.quantity, line.description)) errors.push(`${line.description}: quantity`);
    if (!line.price) errors.push(`${line.description}: required price`);
    if (line.reviewStatus === 'unresolved') errors.push(`${line.description}: unresolved review`);
    return errors;
  }));
  const materials = roundMoney(quantities.reduce((sum, line) => sum + lineMaterialCost(line), 0));
  const labor = roundMoney(quantities.reduce((sum, line) => sum + (line.quantity === null ? 0 : line.quantity * (line.laborRate ?? 0)), 0));
  const equipment = roundMoney(quantities.reduce((sum, line) => sum + (line.quantity === null ? 0 : line.quantity * (line.equipmentRate ?? 0)), 0));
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
  return { ...revision, totals: calculateTotals(revision.quantities, revision.settings, furnishing) };
}
