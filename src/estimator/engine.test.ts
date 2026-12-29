import { describe, expect, it } from 'vitest';
import { ALL_COUNTRIES, countriesByRegion, getCountry } from './countries';
import { defaultAnswers, generateMaterials, needsWaterTank } from './engine';
import { deriveGeometry } from './geometry';

const byKey = (lines: ReturnType<typeof generateMaterials>) => new Map(lines.map((l) => [l.materialKey, l]));
const ghana = (over = {}) => ({ ...defaultAnswers('GH'), floorAreaM2: 120, ...over });
const usa = (over = {}) => ({ ...defaultAnswers('US'), floorAreaM2: 200, storeys: 2, ...over });

describe('countries', () => {
  it('covers every world region including islands and territories', () => {
    expect(ALL_COUNTRIES.length).toBeGreaterThan(230);
    expect(new Set(ALL_COUNTRIES.map((c) => c.code)).size).toBe(ALL_COUNTRIES.length);
    expect(countriesByRegion().every((g) => g.countries.length > 5)).toBe(true);
    for (const code of ['GH', 'NG', 'US', 'GB', 'IN', 'JP', 'BR', 'AU', 'FJ', 'JM', 'MU', 'MV', 'PR', 'IS']) expect(getCountry(code)).toBeTruthy();
  });
  it('gives every country a name and a valid currency code', () => {
    for (const c of ALL_COUNTRIES) {
      expect(c.name.length).toBeGreaterThan(1);
      expect(c.name).not.toBe(c.code);
      expect(c.currency).toMatch(/^[A-Z]{3}$/);
    }
  });
  it('suggests sensible building styles and currencies', () => {
    expect(getCountry('GH')).toMatchObject({ currency: 'GHS', walls: 'blocks', roof: 'metal', units: 'metric' });
    expect(getCountry('US')).toMatchObject({ currency: 'USD', walls: 'timber', roof: 'shingles', units: 'imperial' });
    expect(getCountry('GB')).toMatchObject({ currency: 'GBP', walls: 'bricks', roof: 'tiles' });
    expect(getCountry('IN')).toMatchObject({ currency: 'INR', walls: 'bricks', roof: 'slab' });
    expect(getCountry('FR')?.currency).toBe('EUR');
    expect(getCountry('SN')?.currency).toBe('XOF');
  });
  it('assumes a water tank only where supply is often interrupted', () => {
    expect(needsWaterTank('GH')).toBe(true);
    expect(needsWaterTank('US')).toBe(false);
    expect(needsWaterTank('DE')).toBe(false);
  });
});

describe('materials for a block house in Ghana', () => {
  const lines = generateMaterials(ghana());
  const k = byKey(lines);
  it('lists every basic material', () => {
    for (const key of ['cement-50kg', 'sand', 'coarse-aggregate', 'reinforcement-steel', 'binding-wire', 'block-150', 'roofing-sheet-metal', 'roof-timber', 'roofing-nails', 'nails', 'supply-pipe', 'soil-pipe-110', 'cable-1-5', 'cable-2-5', 'light-bulb', 'light-fitting', 'door-internal', 'door-external', 'window', 'paint-interior', 'floor-tile', 'water-tank']) {
      expect(k.has(key), key).toBe(true);
    }
  });
  it('uses the West African block size and no timber-frame materials', () => {
    expect(k.get('block-150')?.specification).toMatch(/450 x 225/);
    expect(k.has('framing-stud')).toBe(false);
    expect(k.has('drywall-sheet')).toBe(false);
  });
  it('gives plausible quantities for a 120 m2 house', () => {
    const cementPerM2 = (k.get('cement-50kg')?.quantity ?? 0) / 120;
    expect(cementPerM2).toBeGreaterThan(2);
    expect(cementPerM2).toBeLessThan(3.8);
    const blocksPerM2 = (k.get('block-150')?.quantity ?? 0) / 120;
    expect(blocksPerM2).toBeGreaterThan(20);
    expect(blocksPerM2).toBeLessThan(40);
    const steelPerM2 = (k.get('reinforcement-steel')?.quantity ?? 0) / 120;
    expect(steelPerM2).toBeGreaterThan(10);
    expect(steelPerM2).toBeLessThan(35);
  });
});

describe('materials for a timber-frame house in the USA', () => {
  const lines = generateMaterials(usa());
  const k = byKey(lines);
  it('lists framing, drywall, sheathing, shingles and nails instead of blocks', () => {
    for (const key of ['framing-stud', 'drywall-sheet', 'osb-sheet', 'shingle-bundle', 'roof-deck-osb', 'nails', 'wall-insulation', 'floor-joist', 'subfloor-osb', 'light-bulb', 'cable-2-5', 'supply-pipe']) expect(k.has(key), key).toBe(true);
    expect(k.has('block-150')).toBe(false);
    expect(k.has('water-tank')).toBe(false);
    expect(k.has('floor-tile')).toBe(true);
  });
  it('gives plausible quantities for a 200 m2 two-storey house', () => {
    expect(k.get('framing-stud')?.quantity).toBeGreaterThan(400);
    expect(k.get('framing-stud')?.quantity).toBeLessThan(1100);
    expect(k.get('drywall-sheet')?.quantity).toBeGreaterThan(180);
    expect(k.get('drywall-sheet')?.quantity).toBeLessThan(380);
  });
});

describe('rules that apply to every list', () => {
  const cases = [ghana(), usa(), { ...defaultAnswers('GB'), floorAreaM2: 90 }, { ...defaultAnswers('IN'), floorAreaM2: 80 }, { ...defaultAnswers('AE'), floorAreaM2: 300, storeys: 2 }, { ...defaultAnswers('FJ'), floorAreaM2: null, bedrooms: 2 }];
  it('has unique ids and keys, a formula and a positive finite quantity for every line', () => {
    for (const a of cases) {
      const lines = generateMaterials(a);
      expect(lines.length).toBeGreaterThan(25);
      expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
      expect(new Set(lines.map((l) => l.materialKey)).size).toBe(lines.length);
      for (const l of lines) {
        expect(Number.isFinite(l.quantity) && (l.quantity as number) > 0, `${a.country} ${l.id}`).toBe(true);
        expect(l.formula.length).toBeGreaterThan(3);
        expect(l.assumptions).toMatch(/Planning estimate/);
        expect(l.reviewStatus).toBe('review-needed');
        expect(l.price).toBeUndefined();
      }
    }
  });
  it('marks a guessed floor area as an allowance and a given one as calculated', () => {
    expect(generateMaterials({ ...ghana(), floorAreaM2: null }).every((l) => l.quantityOrigin === 'provisional-allowance')).toBe(true);
    expect(generateMaterials(ghana()).every((l) => l.quantityOrigin === 'calculated')).toBe(true);
  });
  it('estimates a floor area from bedrooms when the user is not sure', () => {
    expect(deriveGeometry({ ...ghana(), floorAreaM2: null, bedrooms: 3 }).area).toBe(115);
    expect(deriveGeometry({ ...ghana(), floorAreaM2: null, bedrooms: 0 }).area).toBe(40);
  });
  it('scales up with a bigger or taller building', () => {
    const cement = (a: Parameters<typeof generateMaterials>[0]) => byKey(generateMaterials(a)).get('cement-50kg')?.quantity ?? 0;
    expect(cement(ghana({ floorAreaM2: 240 }))).toBeGreaterThan(cement(ghana({ floorAreaM2: 120 })));
    expect(cement(ghana({ storeys: 2 }))).toBeGreaterThan(cement(ghana({ storeys: 1 })));
  });
  it('follows the answers: roof type, ceiling, door and window counts', () => {
    const tiles = byKey(generateMaterials(ghana({ roof: 'tiles' })));
    expect(tiles.has('roof-tile')).toBe(true);
    expect(tiles.has('roofing-sheet-metal')).toBe(false);
    const slab = byKey(generateMaterials(ghana({ roof: 'slab' })));
    expect(slab.has('roof-waterproofing')).toBe(true);
    expect(slab.has('roof-timber')).toBe(false);
    expect(byKey(generateMaterials(ghana({ ceiling: false }))).has('ceiling-board')).toBe(false);
    const custom = byKey(generateMaterials(ghana({ windows: 9, doors: 7 })));
    expect(custom.get('window')?.quantity).toBe(9);
    expect((custom.get('door-external')?.quantity ?? 0) + (custom.get('door-internal')?.quantity ?? 0)).toBe(7);
  });
  it('switches floor finish materials', () => {
    expect(byKey(generateMaterials(ghana({ floorFinish: 'wood' }))).has('wood-flooring')).toBe(true);
    expect(byKey(generateMaterials(ghana({ floorFinish: 'concrete' }))).has('wood-flooring')).toBe(false);
  });
  it('never throws or produces bad numbers for odd input', () => {
    const odd = generateMaterials({ ...ghana(), floorAreaM2: Number.NaN, storeys: -3, bedrooms: Number.POSITIVE_INFINITY, bathrooms: -1, windows: Number.NaN, doors: -5 });
    expect(odd.length).toBeGreaterThan(10);
    expect(odd.every((l) => Number.isFinite(l.quantity ?? 0) && (l.quantity ?? 0) >= 0)).toBe(true);
    const huge = generateMaterials({ ...ghana(), floorAreaM2: 1e12, storeys: 99 });
    expect(huge.every((l) => Number.isFinite(l.quantity ?? 0))).toBe(true);
  });
});
