// Cross-checks against typical ranges, and a plain list of the assumptions behind the quantities.
// The ranges are broad on purpose. They catch typing mistakes and wrong answers, not small differences.
import type { QuantityLine } from '../domain/types';
import { WallType } from './countries';
import { ASSUMPTIONS, deriveGeometry, EstimateAnswers } from './geometry';
import { MIX } from './structure';

interface Range { key: string; label: string; unit: string; masonry?: [number, number]; timber?: [number, number] }

/** Typical amounts per square metre of total floor area for ordinary houses. */
const RANGES: Range[] = [
  { key: 'cement-50kg', label: 'Cement', unit: 'bags', masonry: [1.5, 4.5], timber: [0.3, 1.8] },
  { key: 'reinforcement-steel', label: 'Reinforcement steel', unit: 'kg', masonry: [8, 45], timber: [0.5, 14] },
  { key: 'sand', label: 'Sand', unit: 'm³', masonry: [0.12, 0.45], timber: [0.01, 0.15] },
  { key: 'block-150', label: 'Blocks', unit: 'blocks', masonry: [15, 45] },
  { key: 'brick', label: 'Bricks', unit: 'bricks', masonry: [40, 130] },
  { key: 'framing-stud', label: 'Framing studs', unit: 'studs', timber: [1.5, 6.5] },
  { key: 'drywall-sheet', label: 'Drywall sheets', unit: 'sheets', timber: [0.7, 2.2] },
  { key: 'paint-interior', label: 'Interior paint', unit: 'litres', masonry: [0.4, 2.2], timber: [0.4, 2.2] },
  { key: 'cable-2-5', label: 'Socket cable', unit: 'm', masonry: [0.4, 3.5], timber: [0.4, 3.5] },
];

/** Plain-language warnings for any quantity far outside the usual range for the floor area. */
export function checkQuantities(lines: QuantityLine[], area: number, walls: WallType): string[] {
  if (!(area > 0)) return [];
  const kind = walls === 'timber' ? 'timber' : 'masonry';
  const warnings: string[] = [];
  for (const r of RANGES) {
    const range = r[kind];
    const line = lines.find((l) => l.materialKey === r.key && !l.excluded);
    if (!range || !line || line.quantity === null) continue;
    const per = line.quantity / area;
    if (per < range[0] * 0.6 || per > range[1] * 1.6) {
      warnings.push(`${r.label}: ${Math.round(per * 100) / 100} ${r.unit} per m² of floor, but ordinary houses use about ${range[0]} to ${range[1]}. Check the number and the answers behind it.`);
    }
  }
  return warnings;
}

/** The assumptions behind the numbers, in plain words, for the "What we assumed" panel. */
export function listAssumptions(a: EstimateAnswers): string[] {
  const g = deriveGeometry(a);
  const timber = a.walls === 'timber';
  const out = [
    g.areaKnown ? `Total floor area: ${g.area.toFixed(0)} m² over ${g.storeys} floor${g.storeys === 1 ? '' : 's'}${a.areaSource === 'plan' ? ' (read from your plan, confirmed by you).' : '.'}` : `Total floor area is not known, so ${g.area.toFixed(0)} m² was estimated from ${g.bedrooms} bedroom${g.bedrooms === 1 ? '' : 's'}. Enter the real area for a better list.`,
    a.lengthM && a.widthM ? `Outer size: ${Math.max(a.lengthM, a.widthM)} m by ${Math.min(a.lengthM, a.widthM)} m, as you gave it.` : `The building is treated as a simple rectangle ${ASSUMPTIONS.aspect} times as long as it is wide. Enter its real length and width under "More details" to use the true outline.`,
    `Wall height ${(timber ? ASSUMPTIONS.wallHeightTimber : ASSUMPTIONS.wallHeightMasonry)} m per floor. Inner walls about ${ASSUMPTIONS.internalWallPerM2[a.use]} m long for every m² of floor.`,
    `Windows about ${ASSUMPTIONS.windowM2} m² and doors about ${ASSUMPTIONS.doorM2} m² each are taken off the walls.`,
    `Roof ${a.roof === 'slab' ? 'is a flat concrete slab' : `slopes add ${Math.round((ASSUMPTIONS.roofSlope[a.roof] - 1) * 100)}% to the roof area, plus a small overhang`}.`,
  ];
  if (!timber) out.push(`Concrete mix 1:2:4: ${MIX.cementBags} bags of 50 kg cement, ${MIX.sand} m³ sand and ${MIX.stone} m³ stone for every m³. Foundation strips 0.3 m deep and ${(0.6).toFixed(1)} m or more wide on firm ground. Weak or wet ground needs a bigger foundation designed by an engineer.`);
  else out.push('Timber walls use 2x4 studs at 400 mm spacing. The foundation is a concrete slab on firm ground.');
  out.push('Spare percentages for cutting and breakage are shown on each item and added when pricing.', 'Not included: land, site clearing, septic tank, fences, driveways, landscaping, furniture, fees and permits.');
  return out;
}
