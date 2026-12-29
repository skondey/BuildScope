// Generates the full materials list with quantities from a handful of plain-language answers.
// Pure and deterministic. It never reads a drawing; plan reading (phase 3) only pre-fills the answers.
import type { QuantityLine } from '../domain/types';
import { getCountry } from './countries';
import { finishLines, generalLines } from './finishes';
import { deriveGeometry, EstimateAnswers } from './geometry';
import { makeLine } from './line';
import { floorLines, roofLines } from './roofFloors';
import { electricalLines, openingLines, plumbingLines } from './services';
import { bulkLines, concreteBulk, concreteLines, masonryBulk, masonryLines, newBulk, screedBulk, timberFrameLines } from './structure';

/** Places where the mains water supply is normally reliable, so a storage tank is not assumed. */
const RELIABLE_WATER = new Set(['US', 'CA', 'AU', 'NZ', 'JP', 'KR', 'SG', 'HK', 'AE', 'QA', 'IL']);

export function needsWaterTank(country: string): boolean {
  const c = getCountry(country);
  if (!c) return true;
  return c.region !== 'Europe' && !RELIABLE_WATER.has(country);
}

export function defaultAnswers(country: string): EstimateAnswers {
  const c = getCountry(country);
  return {
    country, use: 'house', floorAreaM2: null, storeys: 1, bedrooms: 3, bathrooms: 2,
    walls: c?.walls ?? 'blocks', roof: c?.roof ?? 'metal', floorFinish: c?.walls === 'timber' ? 'wood' : 'tiles', ceiling: true,
    windows: null, doors: null, quality: 'standard',
  };
}

export function generateMaterials(a: EstimateAnswers): QuantityLine[] {
  const g = deriveGeometry(a);
  const summary = `${g.area.toFixed(0)} m2 over ${g.storeys} floor${g.storeys === 1 ? '' : 's'}, ${g.bedrooms} bedroom${g.bedrooms === 1 ? '' : 's'}, ${g.bathrooms} bathroom${g.bathrooms === 1 ? '' : 's'}${g.areaKnown ? (a.areaSource === 'plan' ? ', floor area read from your plan' : '') : ', floor area estimated from bedrooms'}`;
  const ctx = { areaKnown: g.areaKnown, summary };

  const bulk = newBulk();
  concreteBulk(a, g, bulk);
  masonryBulk(a, g, bulk);
  screedBulk(a, g, bulk);

  const specs = [
    ...bulkLines(bulk),
    ...concreteLines(a, g),
    ...(a.walls === 'timber' ? timberFrameLines(g) : masonryLines(a, g)),
    ...roofLines(a, g),
    ...floorLines(a, g),
    ...openingLines(a, g),
    ...plumbingLines(a, g, needsWaterTank(a.country)),
    ...electricalLines(a, g),
    ...finishLines(a, g),
    ...generalLines(a, g),
  ];
  return specs.map((s) => makeLine(s, ctx)).filter((line) => (line.quantity ?? 0) > 0);
}

/** Whether the saved lines still match what the answers would generate today (used to warn before regenerating). */
export const materialKeys = (lines: QuantityLine[]): string[] => lines.map((l) => l.materialKey ?? l.id);
