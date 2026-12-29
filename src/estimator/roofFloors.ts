// Roof, floors and ceilings.
import { EstimateAnswers, Geometry } from './geometry';
import { LineSpec, SECTION } from './line';

const SHEET_M2 = 2.98; // 1.22 x 2.44 m board

export function roofLines(a: EstimateAnswers, g: Geometry): LineSpec[] {
  const S = SECTION.roof;
  const area = g.roofArea;
  const lines: LineSpec[] = [];
  if (a.roof !== 'slab') {
    lines.push({ key: 'roof-timber', section: S, name: 'Roof timber (trusses, rafters, purlins)', spec: 'Treated sawn timber, 50 x 100 mm and 50 x 150 mm', qty: area * 0.025, unit: 'm3', waste: 10, formula: `${area.toFixed(0)} m2 of roof x 0.025 m3 per m2` });
  }
  if (a.roof === 'metal') {
    lines.push(
      { key: 'roofing-sheet-metal', section: S, name: 'Roofing sheets', spec: 'Corrugated or long-span metal sheet, 0.4 mm, 1.7 m2 covered per sheet', qty: area / 1.7, unit: 'each', waste: 8, formula: `${area.toFixed(0)} m2 of roof / 1.7 m2 per sheet` },
      { key: 'ridge-cap', section: S, name: 'Ridge caps', spec: 'Metal ridge cap, 2.4 m', qty: g.ridgeLen / 2.1, unit: 'each', waste: 5, formula: 'Ridge length / 2.1 m cover per piece' },
      { key: 'roofing-nails', section: S, name: 'Roofing nails or screws', spec: 'Galvanised roofing screws with washers', qty: area * 0.04, unit: 'kg', waste: 5, formula: '0.04 kg per m2 of roof' },
    );
  } else if (a.roof === 'tiles') {
    lines.push(
      { key: 'roof-tile', section: S, name: 'Roof tiles', spec: 'Concrete or clay interlocking roof tile, about 10 per m2', qty: area * 10, unit: 'each', waste: 8, formula: `${area.toFixed(0)} m2 of roof x 10 tiles per m2` },
      { key: 'ridge-tile', section: S, name: 'Ridge tiles', spec: 'Matching ridge tile, 0.4 m', qty: g.ridgeLen / 0.4, unit: 'each', waste: 5, formula: 'Ridge length / 0.4 m' },
      { key: 'roof-batten', section: S, name: 'Tile battens', spec: 'Treated softwood batten 25 x 50 mm', qty: area * 3, unit: 'm', waste: 10, formula: '3 m of batten per m2 of roof' },
      { key: 'roof-underlay', section: S, name: 'Roof underlay', spec: 'Breathable roofing underlay', qty: area * 1.1, unit: 'm2', waste: 10, formula: 'Roof area x 1.1 for overlaps' },
      { key: 'roofing-nails', section: S, name: 'Roofing nails', spec: 'Galvanised clout nails', qty: area * 0.03, unit: 'kg', waste: 5, formula: '0.03 kg per m2 of roof' },
    );
  } else if (a.roof === 'shingles') {
    lines.push(
      { key: 'roof-deck-osb', section: S, name: 'Roof deck boards', spec: '12 mm OSB or plywood, 1.22 x 2.44 m sheet', qty: area / SHEET_M2, unit: 'each', waste: 10, formula: 'Roof area / 2.98 m2 per sheet' },
      { key: 'roof-underlay', section: S, name: 'Roof underlayment', spec: 'Synthetic or felt underlayment', qty: area * 1.1, unit: 'm2', waste: 10, formula: 'Roof area x 1.1 for overlaps' },
      { key: 'shingle-bundle', section: S, name: 'Asphalt shingles', spec: 'Architectural asphalt shingle, 3 bundles cover 9.3 m2', qty: (area / 9.29) * 3, unit: 'each', waste: 8, formula: 'Roof area / 9.29 m2 per "square" x 3 bundles' },
      { key: 'drip-edge', section: S, name: 'Drip edge and flashing', spec: 'Galvanised drip edge, 3 m lengths', qty: g.perimeter / 3, unit: 'each', waste: 10, formula: 'Roof edge length / 3 m' },
      { key: 'roofing-nails', section: S, name: 'Roofing nails', spec: 'Galvanised roofing nails 32 mm', qty: area * 0.03, unit: 'kg', waste: 5, formula: '0.03 kg per m2 of roof' },
    );
  } else {
    lines.push({ key: 'roof-waterproofing', section: S, name: 'Roof waterproofing', spec: 'Bitumen membrane or liquid waterproofing for flat roof', qty: area * 1.1, unit: 'm2', waste: 10, formula: 'Roof area x 1.1 (the concrete roof slab is included in the cement, sand, stone and steel above)' });
  }
  if (a.roof !== 'slab') {
    lines.push(
      { key: 'gutter', section: S, name: 'Gutters', spec: 'PVC or aluminium gutter', qty: g.perimeter * 0.8, unit: 'm', waste: 5, formula: '80% of the building perimeter' },
      { key: 'downpipe', section: S, name: 'Downpipes', spec: 'PVC or aluminium downpipe', qty: 4 * g.storeys * 3, unit: 'm', waste: 5, formula: '4 downpipes x 3 m per floor' },
    );
  }
  return lines;
}

export function floorLines(a: EstimateAnswers, g: Geometry): LineSpec[] {
  const S = SECTION.floors;
  const lines: LineSpec[] = [];
  const upper = Math.max(0, g.area - g.footprint);
  const wetFloor = g.bathrooms * 5;
  const wetWalls = g.bathrooms * 12 + 6;
  const tileArea = a.floorFinish === 'tiles' ? g.area * 0.9 : wetFloor;
  const allTile = tileArea + wetWalls;
  if (a.walls === 'timber' && upper > 0) {
    lines.push(
      { key: 'floor-joist', section: S, name: 'Floor joists', spec: '2x10 (38 x 235 mm) lumber, 4.88 m (16 ft) lengths', qty: (upper * 3.0) / 4.88, unit: 'each', waste: 10, formula: `${upper.toFixed(0)} m2 of upper floor x 3 m of joist per m2 / 4.88 m` },
      { key: 'subfloor-osb', section: S, name: 'Subfloor boards', spec: '18 mm OSB or plywood tongue-and-groove, 1.22 x 2.44 m', qty: upper / 2.98, unit: 'each', waste: 10, formula: 'Upper floor area / 2.98 m2 per sheet' },
    );
  }
  if (a.floorFinish === 'tiles' || g.bathrooms > 0) {
    lines.push(
      { key: 'floor-tile', section: S, name: 'Floor tiles', spec: 'Ceramic or porcelain floor tile', qty: tileArea, unit: 'm2', waste: 10, formula: a.floorFinish === 'tiles' ? 'About 90% of the total floor area' : 'Bathroom floors only, 5 m2 each' },
      { key: 'wall-tile', section: S, name: 'Wall tiles (bathrooms and kitchen)', spec: 'Ceramic wall tile', qty: wetWalls, unit: 'm2', waste: 10, formula: '12 m2 per bathroom plus 6 m2 behind the kitchen sink' },
      { key: 'tile-adhesive', section: S, name: 'Tile adhesive', spec: 'Cement-based tile adhesive, 25 kg bag', qty: (allTile * 5) / 25, unit: 'bag', waste: 5, formula: `${allTile.toFixed(0)} m2 of tiles x 5 kg per m2 / 25 kg` },
      { key: 'tile-grout', section: S, name: 'Tile grout', spec: 'Cement or epoxy grout', qty: allTile * 0.4, unit: 'kg', waste: 5, formula: '0.4 kg per m2 of tiles' },
    );
  }
  if (a.floorFinish === 'wood') {
    lines.push(
      { key: 'wood-flooring', section: S, name: 'Wood flooring', spec: 'Hardwood, engineered wood or laminate flooring', qty: g.area * 0.9 - wetFloor, unit: 'm2', waste: 10, formula: 'About 90% of the total floor area, less bathroom floors' },
      { key: 'flooring-underlay', section: S, name: 'Flooring underlay', spec: 'Foam or felt underlay', qty: g.area * 0.9 - wetFloor, unit: 'm2', waste: 10, formula: 'Same area as the wood flooring' },
    );
  }
  if (a.ceiling) {
    lines.push(
      { key: 'ceiling-board', section: S, name: 'Ceiling boards', spec: a.walls === 'timber' ? 'Counted with the drywall' : 'Gypsum board or PVC ceiling panels', qty: a.walls === 'timber' ? 0 : g.area, unit: 'm2', waste: 10, formula: a.walls === 'timber' ? 'Included in drywall' : 'Total floor area (one ceiling per floor)' },
      { key: 'ceiling-furring', section: S, name: 'Ceiling battens or furring channel', spec: 'Timber battens or metal furring channel', qty: a.walls === 'timber' ? 0 : g.area * 2.5, unit: 'm', waste: 10, formula: '2.5 m per m2 of ceiling' },
    );
  }
  return lines.filter((l) => l.qty > 0 || ['ceiling-board', 'ceiling-furring'].includes(l.key) === false);
}
