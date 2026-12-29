// Builds QuantityLine records for the generated materials list.
import type { QuantityLine, Unit } from '../domain/types';

export const SECTION = {
  concrete: 'Foundation and concrete',
  walls: 'Walls',
  roof: 'Roof',
  floors: 'Floors and ceilings',
  openings: 'Doors and windows',
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  finishes: 'Paint and finishes',
  general: 'Fixings and general',
} as const;

export interface LineSpec {
  key: string;
  section: string;
  name: string;
  spec: string;
  qty: number;
  unit: Unit;
  waste: number;
  /** Plain description of how the quantity was worked out. */
  formula: string;
}

export interface LineContext { areaKnown: boolean; summary: string }

const COUNT_UNITS: Unit[] = ['each', 'bag'];

/** Counts round up to whole items; everything else keeps two decimals. */
export const roundQty = (qty: number, unit: Unit): number => {
  const safe = Number.isFinite(qty) && qty > 0 ? qty : 0;
  return COUNT_UNITS.includes(unit) ? Math.ceil(safe - 1e-9) : Math.round(safe * 100) / 100;
};

export function makeLine(spec: LineSpec, ctx: LineContext): QuantityLine {
  return {
    id: `m-${spec.key}`,
    materialKey: spec.key,
    section: spec.section,
    description: spec.name,
    specification: spec.spec,
    quantity: roundQty(spec.qty, spec.unit),
    unit: spec.unit,
    wastePercent: spec.waste,
    // Quantities come from the answers, never from reading a drawing. A guessed floor area makes them an allowance.
    quantityOrigin: ctx.areaKnown ? 'calculated' : 'provisional-allowance',
    formula: spec.formula,
    assumptions: `Planning estimate from your answers (${ctx.summary}). Check against your plan before buying.`,
    reviewStatus: 'review-needed',
  };
}
