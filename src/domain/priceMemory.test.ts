import { describe, expect, it } from 'vitest';
import { defaultAnswers, generateMaterials } from '../estimator/engine';
import { parseCsvRows, parsePriceCsv } from './parsing';
import { applyRememberedPrices, buildPriceSheetCsv, findRememberedPrice, makeUserPrice } from './priceMemory';
import { calculateTotals } from './calculations';
import type { EstimateSettings, Project } from './types';

const project = { country: 'GH', region: 'Greater Accra', currency: 'GHS' } as Pick<Project, 'country' | 'region' | 'currency'>;
const lines = () => generateMaterials({ ...defaultAnswers('GH'), floorAreaM2: 120 });
const settings: EstimateSettings = { estimateDate: '2025-01-01', calculationVersion: '1', charges: { deliveryPercent: 0, taxPercent: 0, taxBase: 'materials-only', overheadPercent: 0, overheadBase: 'pre-overhead', contingencyPercent: 0, contingencyBase: 'pre-contingency' } };

describe('remembering prices', () => {
  it('turns a typed price into a user supplied record for that country and material', () => {
    const cement = lines().find((l) => l.materialKey === 'cement-50kg')!;
    const price = makeUserPrice(cement, 98.456, project);
    expect(price).toMatchObject({ id: 'user-GH-cement-50kg', materialKey: 'cement-50kg', country: 'GH', currency: 'GHS', rate: 98.46, purchaseUnit: 'bag', verificationStatus: 'user-imported' });
    expect(() => makeUserPrice(cement, -1, project)).toThrow();
    expect(() => makeUserPrice(cement, Number.NaN, project)).toThrow();
  });
  it('applies remembered prices to a new project in the same country and nowhere else', () => {
    const base = lines();
    const cement = base.find((l) => l.materialKey === 'cement-50kg')!;
    const memory = [makeUserPrice(cement, 95, project)];
    const same = applyRememberedPrices(base, memory, { country: 'GH', currency: 'GHS' });
    expect(same.applied).toBe(1);
    expect(same.lines.find((l) => l.materialKey === 'cement-50kg')?.price?.rate).toBe(95);
    expect(same.lines.filter((l) => l.price)).toHaveLength(1);
    expect(applyRememberedPrices(base, memory, { country: 'NG', currency: 'NGN' }).applied).toBe(0);
    expect(applyRememberedPrices(base, memory, { country: 'GH', currency: 'USD' }).applied).toBe(0);
  });
  it('does not overwrite a price already chosen on a line', () => {
    const base = lines();
    const cement = base.find((l) => l.materialKey === 'cement-50kg')!;
    const chosen = { ...cement, price: makeUserPrice(cement, 120, project) };
    const out = applyRememberedPrices([chosen], [makeUserPrice(cement, 95, project)], { country: 'GH', currency: 'GHS' });
    expect(out.lines[0].price?.rate).toBe(120);
    expect(findRememberedPrice({ ...cement, unit: 'kg' }, [makeUserPrice(cement, 95, project)], { country: 'GH', currency: 'GHS' })).toBeUndefined();
  });
  it('leaves unpriced items flagged, never as zero cost', () => {
    const result = calculateTotals(lines().map((l) => ({ ...l, reviewStatus: 'reviewed' as const })), settings, 0);
    expect(result.complete).toBe(false);
    expect(result.total).toBe(0);
    expect(result.missing.some((m) => /Cement: required price/.test(m))).toBe(true);
  });
});

describe('price sheet and CSV import', () => {
  it('exports a sheet with every material and a blank price, and importing it unchanged adds nothing', () => {
    const csv = buildPriceSheetCsv(lines(), project);
    const rows = parseCsvRows(csv);
    expect(rows.length).toBe(lines().length + 1);
    expect(rows[0]).toContain('materialKey');
    const result = parsePriceCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.records).toHaveLength(0);
    expect(result.skippedBlank).toBe(lines().length);
  });
  it('imports only the rows that have a price, and links them to the material', () => {
    const csv = buildPriceSheetCsv(lines(), project).split('\r\n').map((row) => (row.includes('"cement-50kg"') ? row.replace('"","Supplier quote"', '"92.5","Supplier quote"') : row)).join('\r\n');
    const result = parsePriceCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({ id: 'user-GH-cement-50kg', rate: 92.5, materialKey: 'cement-50kg', country: 'GH', currency: 'GHS' });
  });
  it('reads quoted fields that contain commas, quotes and line breaks', () => {
    expect(parseCsvRows('a,"b, c","say ""hi""","x\ny"\r\n1,2,3,4')).toEqual([['a', 'b, c', 'say "hi"', 'x\ny'], ['1', '2', '3', '4']]);
  });
  it('does not let a description run a spreadsheet formula', () => {
    const csv = buildPriceSheetCsv([{ ...lines()[0], description: '=HYPERLINK("http://evil")' }], project);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
  });
  it('accepts any three-letter currency and rejects bad rows with a clear message', () => {
    const header = 'description,specification,grade,purchaseUnit,country,region,currency,rate,sourceReference,effectiveDate,taxIncluded,deliveryIncluded,verificationStatus,minOrder,packSize';
    const good = parsePriceCsv(`${header}\nCement,50kg,,bag,JP,,JPY,900,quote,2025-01-01,false,false,user-imported,1,1`);
    expect(good.records[0].currency).toBe('JPY');
    const bad = parsePriceCsv(`${header}\nCement,50kg,,bag,JP,,YEN!,-5,quote,01/01/2025,false,false,made-up,1,1`);
    expect(bad.records).toHaveLength(0);
    expect(bad.errors[0]).toMatch(/currency.*rate.*effectiveDate.*verificationStatus/);
  });
});
