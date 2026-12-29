import { describe, expect, it } from 'vitest';
import { defaultAnswers, generateMaterials } from './engine';
import { deriveGeometry } from './geometry';
import { checkQuantities, listAssumptions } from './sanity';

const base = { ...defaultAnswers('GH'), floorAreaM2: 120 };
const qty = (a: ReturnType<typeof defaultAnswers>, key: string) => generateMaterials(a).find((l) => l.materialKey === key)?.quantity ?? 0;

describe('using the real outer size of the building', () => {
  it('takes the footprint and perimeter from the length and width when both are given', () => {
    const g = deriveGeometry({ ...base, lengthM: 15, widthM: 8 });
    expect(g.footprint).toBe(120);
    expect(g.perimeter).toBe(46);
    expect(g.length).toBe(15);
    expect(g.width).toBe(8);
  });
  it('gives a longer perimeter, so more wall, for a long thin building than for the default rectangle', () => {
    const square = deriveGeometry({ ...base, lengthM: 11, widthM: 11 });
    const thin = deriveGeometry({ ...base, lengthM: 30, widthM: 4 });
    const guess = deriveGeometry(base);
    expect(thin.perimeter).toBeGreaterThan(guess.perimeter);
    expect(square.perimeter).toBeLessThan(guess.perimeter);
    expect(qty({ ...base, lengthM: 30, widthM: 4 }, 'block-150')).toBeGreaterThan(qty({ ...base, lengthM: 11, widthM: 11 }, 'block-150'));
  });
  it('works out the floor area from the size and floors when no area is given', () => {
    const g = deriveGeometry({ ...base, floorAreaM2: null, lengthM: 10, widthM: 8, storeys: 2 });
    expect(g.area).toBe(160);
    expect(g.areaKnown).toBe(true);
  });
  it('ignores a size that is missing one side or is nonsense', () => {
    expect(deriveGeometry({ ...base, lengthM: 15, widthM: null }).footprint).toBeCloseTo(120);
    expect(deriveGeometry({ ...base, lengthM: -3, widthM: 8 }).perimeter).toBeCloseTo(deriveGeometry(base).perimeter);
    expect(deriveGeometry({ ...base, lengthM: Number.NaN, widthM: 8 }).perimeter).toBeCloseTo(deriveGeometry(base).perimeter);
  });
  it('says in the formula when the area came from the plan', () => {
    const lines = generateMaterials({ ...base, areaSource: 'plan' });
    expect(lines[0].assumptions).toMatch(/read from your plan/);
    expect(generateMaterials(base)[0].assumptions).not.toMatch(/read from your plan/);
  });
});

describe('checking quantities against usual ranges', () => {
  it('finds nothing wrong with the generated lists', () => {
    for (const a of [base, { ...defaultAnswers('US'), floorAreaM2: 200, storeys: 2 }, { ...defaultAnswers('GB'), floorAreaM2: 90 }, { ...defaultAnswers('IN'), floorAreaM2: 80 }]) {
      const g = deriveGeometry(a);
      expect(checkQuantities(generateMaterials(a), g.area, a.walls), a.country).toEqual([]);
    }
  });
  it('flags a typing mistake in plain words', () => {
    const lines = generateMaterials(base).map((l) => (l.materialKey === 'cement-50kg' ? { ...l, quantity: 3150 } : l));
    const warnings = checkQuantities(lines, 120, 'blocks');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/Cement: 26\.25 bags per m²/);
  });
  it('flags a very low number too, and ignores removed items', () => {
    const low = generateMaterials(base).map((l) => (l.materialKey === 'reinforcement-steel' ? { ...l, quantity: 20 } : l));
    expect(checkQuantities(low, 120, 'blocks').join(' ')).toMatch(/Reinforcement steel/);
    const removed = generateMaterials(base).map((l) => (l.materialKey === 'cement-50kg' ? { ...l, quantity: 3150, excluded: true } : l));
    expect(checkQuantities(removed, 120, 'blocks')).toEqual([]);
    expect(checkQuantities(generateMaterials(base), 0, 'blocks')).toEqual([]);
  });
});

describe('listing the assumptions', () => {
  it('states the main assumptions and what is not included', () => {
    const text = listAssumptions(base).join('\n');
    expect(text).toMatch(/Total floor area: 120 m²/);
    expect(text).toMatch(/simple rectangle/);
    expect(text).toMatch(/Concrete mix 1:2:4/);
    expect(text).toMatch(/Not included: land/);
  });
  it('says so when the area is a guess, and when real sizes were used', () => {
    expect(listAssumptions({ ...base, floorAreaM2: null }).join(' ')).toMatch(/not known/);
    expect(listAssumptions({ ...base, lengthM: 15, widthM: 8 }).join(' ')).toMatch(/Outer size: 15 m by 8 m/);
    expect(listAssumptions({ ...defaultAnswers('US'), floorAreaM2: 200 }).join(' ')).toMatch(/2x4 studs/);
  });
});
