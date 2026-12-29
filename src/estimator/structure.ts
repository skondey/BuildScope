// Concrete, walls, roof and floors. Every coefficient is a documented planning assumption.
import { ASSUMPTIONS, EstimateAnswers, Geometry } from './geometry';
import { LineSpec, SECTION } from './line';

// Concrete mix 1:2:4 by volume. Per cubic metre of concrete: 6.3 bags of 50 kg cement, 0.44 m3 sand, 0.88 m3 stone.
export const MIX = { cementBags: 6.3, sand: 0.44, stone: 0.88 };
// Mortar and plaster per square metre of wall face.
const MORTAR = { blocks: { cement: 0.14, sand: 0.0285 }, bricks: { cement: 0.19, sand: 0.033 } };
const PLASTER = { cement: 0.115, sand: 0.016 };
// Floor screed (1:3, 30 mm): per m3 of screed.
const SCREED = { cement: 9.6, sand: 0.99, thickness: 0.03 };
const WEST_AFRICAN_BLOCK = new Set(['GH', 'NG', 'SL', 'LR', 'GM', 'TG', 'BJ', 'CI']);

export interface Volumes { found: number; ground: number; suspended: number; frame: number; roofSlab: number; total: number }

export function concreteVolumes(a: EstimateAnswers, g: Geometry): Volumes {
  const masonry = a.walls !== 'timber';
  const found = g.foundLen * g.foundWidth * 0.3;
  const ground = g.footprint * 0.1;
  const suspended = masonry ? g.footprint * (g.storeys - 1) * 0.15 : 0;
  const frame = masonry ? g.area * 0.04 : 0;
  const roofSlab = a.roof === 'slab' ? g.footprint * 0.15 : 0;
  return { found, ground, suspended, frame, roofSlab, total: found + ground + suspended + frame + roofSlab };
}

export function concreteLines(a: EstimateAnswers, g: Geometry): LineSpec[] {
  const v = concreteVolumes(a, g);
  const S = SECTION.concrete;
  const rebar = v.found * 70 + v.ground * 50 + v.suspended * 110 + v.frame * 200 + v.roofSlab * 110;
  const lines: LineSpec[] = [
    { key: 'reinforcement-steel', section: S, name: 'Reinforcement steel bars', spec: 'Ribbed steel bars, 8 to 16 mm, all sizes', qty: rebar, unit: 'kg', waste: 7, formula: 'Foundation 70, floor slab 50, upper slabs 110, columns and beams 200 kg per m3 of concrete' },
    { key: 'binding-wire', section: S, name: 'Binding wire', spec: 'Annealed tie wire for reinforcement', qty: rebar * 0.01, unit: 'kg', waste: 5, formula: '1% of the reinforcement weight' },
    { key: 'dpm-polythene', section: S, name: 'Damp-proof membrane', spec: 'Polythene sheet, 1000 gauge, under floor slab', qty: g.footprint * 1.1, unit: 'm2', waste: 10, formula: 'Ground floor area x 1.1 for overlaps' },
    { key: 'hardcore-fill', section: S, name: 'Hardcore / compacted fill', spec: 'Gravel or laterite fill under floor slab', qty: g.footprint * 0.2, unit: 'm3', waste: 10, formula: 'Ground floor area x 0.2 m deep' },
    { key: 'formwork-timber', section: S, name: 'Timber for formwork and supports', spec: 'Sawn timber planks and posts (reusable)', qty: g.area * 0.01, unit: 'm3', waste: 10, formula: 'Total floor area x 0.01 m3' },
  ];
  return a.walls === 'timber' ? lines.filter((l) => !['formwork-timber'].includes(l.key)) : lines;
}

export function masonryLines(a: EstimateAnswers, g: Geometry): LineSpec[] {
  const S = SECTION.walls;
  const sub = g.foundLen * 0.6;
  const wallArea = g.extNet + g.intNet + sub;
  const plasterArea = 2 * g.extNet + 2 * g.intNet;
  const kind = a.walls === 'bricks' ? 'bricks' : 'blocks';
  const westAfrican = WEST_AFRICAN_BLOCK.has(a.country);
  const perM2 = a.walls === 'bricks' ? 60 : westAfrican ? 9.9 : 12.5;
  const unitSpec = a.walls === 'bricks' ? 'Fired clay brick 215 x 102 x 65 mm' : westAfrican ? 'Sandcrete or concrete block 450 x 225 x 150 mm' : 'Concrete block 400 x 200 x 150 mm';
  return [
    { key: kind === 'bricks' ? 'brick' : 'block-150', section: S, name: kind === 'bricks' ? 'Bricks' : 'Blocks', spec: unitSpec, qty: wallArea * perM2, unit: 'each', waste: 5, formula: `${wallArea.toFixed(0)} m2 of wall (outer, inner and below floor level) x ${perM2} per m2` },
    { key: 'dpc-roll', section: S, name: 'Damp-proof course', spec: 'Polythene or bitumen DPC strip, 150 mm', qty: g.foundLen, unit: 'm', waste: 10, formula: 'Length of all load-bearing walls at floor level' },
  ];
}

export function timberFrameLines(g: Geometry): LineSpec[] {
  const S = SECTION.walls;
  const framed = g.extNet + g.intNet;
  const studLm = framed * 3.6;
  const sheetM2 = 2.98;
  const drywallSheets = (g.extNet + 2 * g.intNet) / sheetM2;
  return [
    { key: 'framing-stud', section: S, name: 'Framing lumber (studs and plates)', spec: '2x4 (38 x 89 mm) kiln-dried, 2.44 m (8 ft) lengths', qty: studLm / 2.44, unit: 'each', waste: 10, formula: `${framed.toFixed(0)} m2 of framed wall x 3.6 m of lumber per m2 (400 mm spacing) / 2.44 m` },
    { key: 'osb-sheet', section: S, name: 'Wall sheathing (OSB or plywood)', spec: '11 mm OSB, 1.22 x 2.44 m sheet', qty: (g.extNet / sheetM2) * 1.05, unit: 'each', waste: 10, formula: 'Outer wall area / 2.98 m2 per sheet' },
    { key: 'house-wrap', section: S, name: 'House wrap (weather barrier)', spec: 'Breathable membrane for outer walls', qty: g.extNet * 1.1, unit: 'm2', waste: 10, formula: 'Outer wall area x 1.1 for overlaps' },
    { key: 'wall-insulation', section: S, name: 'Wall insulation', spec: 'Mineral wool or fibreglass batts for 89 mm walls', qty: g.extNet, unit: 'm2', waste: 5, formula: 'Outer wall area' },
    { key: 'drywall-sheet', section: S, name: 'Drywall (plasterboard)', spec: '12.5 mm gypsum board, 1.22 x 2.44 m sheet', qty: drywallSheets, unit: 'each', waste: 10, formula: 'Inner face of outer walls plus both faces of inner walls / 2.98 m2' },
    { key: 'drywall-compound', section: S, name: 'Joint compound', spec: 'Drywall joint compound, kg', qty: drywallSheets * 1.8, unit: 'kg', waste: 5, formula: '1.8 kg per sheet' },
    { key: 'drywall-screws', section: S, name: 'Drywall screws', spec: 'Coarse-thread drywall screws', qty: drywallSheets * 0.04, unit: 'kg', waste: 5, formula: '0.04 kg per sheet' },
    { key: 'exterior-cladding', section: S, name: 'Exterior cladding (siding)', spec: 'Vinyl, fibre-cement or timber siding, outer wall area', qty: g.extNet, unit: 'm2', waste: 10, formula: 'Outer wall area' },
  ];
}

/** Cement, sand and stone are used in several places. They are added up so each appears once in the list. */
export interface Bulk { cement: number; sand: number; stone: number; notes: string[] }
export const newBulk = (): Bulk => ({ cement: 0, sand: 0, stone: 0, notes: [] });

export function concreteBulk(a: EstimateAnswers, g: Geometry, bulk: Bulk): void {
  const v = concreteVolumes(a, g);
  bulk.cement += v.total * MIX.cementBags; bulk.sand += v.total * MIX.sand; bulk.stone += v.total * MIX.stone;
  bulk.notes.push(`concrete ${v.total.toFixed(1)} m3 (foundation, floor slab${v.suspended + v.frame + v.roofSlab > 0 ? ', upper floors, columns and beams' : ''})`);
}

export function masonryBulk(a: EstimateAnswers, g: Geometry, bulk: Bulk): void {
  if (a.walls === 'timber') return;
  const kind = a.walls === 'bricks' ? 'bricks' : 'blocks';
  const wallArea = g.extNet + g.intNet + g.foundLen * 0.6;
  const plasterArea = 2 * g.extNet + 2 * g.intNet;
  bulk.cement += wallArea * MORTAR[kind].cement + plasterArea * PLASTER.cement;
  bulk.sand += wallArea * MORTAR[kind].sand + plasterArea * PLASTER.sand;
  bulk.notes.push(`mortar on ${wallArea.toFixed(0)} m2 and plaster on ${plasterArea.toFixed(0)} m2 of walls`);
}

export function screedBulk(a: EstimateAnswers, g: Geometry, bulk: Bulk): void {
  if (a.walls === 'timber' || a.floorFinish === 'wood') return;
  const v = g.area * SCREED.thickness;
  bulk.cement += v * SCREED.cement; bulk.sand += v * SCREED.sand;
  bulk.notes.push(`floor screed ${v.toFixed(1)} m3`);
}

export function bulkLines(bulk: Bulk): LineSpec[] {
  const S = SECTION.concrete;
  const parts = bulk.notes.join(', ');
  return [
    { key: 'cement-50kg', section: S, name: 'Cement', spec: 'Portland cement, 50 kg bag', qty: bulk.cement, unit: 'bag', waste: 5, formula: `Total for ${parts}` },
    { key: 'sand', section: S, name: 'Sand', spec: 'Clean building sand', qty: bulk.sand, unit: 'm3', waste: 10, formula: `Total for ${parts}` },
    { key: 'coarse-aggregate', section: S, name: 'Coarse aggregate (stone chippings)', spec: '19 mm crushed stone', qty: bulk.stone, unit: 'm3', waste: 10, formula: `Total for concrete only` },
  ];
}