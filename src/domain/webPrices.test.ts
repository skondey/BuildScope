import { describe, expect, it } from 'vitest';
import { defaultAnswers, generateMaterials } from '../estimator/engine';
import { makeUserPrice } from './priceMemory';
import { applyWebPrices, chunk, isHttpUrl, itemsToSearch, WebPriceResult } from './webPrices';

const project = { country: 'GH', region: '', currency: 'GHS' };
const lines = () => generateMaterials({ ...defaultAnswers('GH'), floorAreaM2: 120 });
const found = (key: string, rate: number, url = 'https://shop.example.com/cement'): WebPriceResult => ({ key, status: 'found', rate, confidence: 'medium', sources: [{ url, host: 'shop.example.com', title: 'Shop', price: rate, unit: 'bag', evidence: 'GHS 98.50 per bag' }] });

describe('choosing what to search for', () => {
  it('lists only priced-less, searchable, included items once each', () => {
    const base = lines();
    const cement = base.find((l) => l.materialKey === 'cement-50kg')!;
    const priced = base.map((l) => (l.materialKey === 'cement-50kg' ? { ...l, price: makeUserPrice(cement, 95, project) } : l.materialKey === 'sand' ? { ...l, excluded: true } : l));
    const keys = itemsToSearch(priced).map((i) => i.key);
    expect(keys).not.toContain('cement-50kg');
    expect(keys).not.toContain('sand');
    expect(keys).toContain('coarse-aggregate');
    expect(new Set(keys).size).toBe(keys.length);
    expect(itemsToSearch([{ ...cement, unit: 'allowance' }, { ...cement, materialKey: 'x', unit: 'hr' }])).toEqual([]);
  });
  it('splits a long list into batches', () => {
    expect(chunk([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
    expect(chunk([], 3)).toEqual([]);
  });
});

describe('AI reference estimates', () => {
  const est = (key: string, low: number, high: number): WebPriceResult => ({ key, status: 'found', basis: 'estimate', rate: (low + high) / 2, low, high, confidence: 'low', sources: [] });
  it('become a clearly marked estimate with their range and no source link', () => {
    const { lines: out, applied } = applyWebPrices(lines(), [est('reinforcement-steel', 14, 18)], project);
    expect(applied).toBe(1);
    const steel = out.find((l) => l.materialKey === 'reinforcement-steel')!;
    expect(steel.price).toMatchObject({ basis: 'estimate', rate: 16, rateLow: 14, rateHigh: 18, verificationStatus: 'provisional', confidence: 'low', sourceReference: 'AI estimate for the country' });
    expect(steel.price?.sourceUrl).toBeUndefined();
    expect(steel.price?.evidence).toMatch(/check with a local supplier/);
  });
  it('are refused when the range is missing, backwards or too wide', () => {
    for (const bad of [{ low: undefined, high: undefined }, { low: 18, high: 14 }, { low: 10, high: 40 }, { low: 0, high: 3 }]) {
      expect(applyWebPrices(lines(), [{ ...est('sand', 1, 2), ...bad } as WebPriceResult], project).applied, JSON.stringify(bad)).toBe(0);
    }
  });
  it('never replace a price the user entered or a real shop price', () => {
    const base = lines();
    const sand = base.find((l) => l.materialKey === 'sand')!;
    const withShop = base.map((l) => (l === sand ? { ...l, price: makeUserPrice(sand, 250, project) } : l));
    expect(applyWebPrices(withShop, [est('sand', 100, 150)], project).applied).toBe(0);
  });
  it('keep the range on a shop price that gave one', () => {
    const r: WebPriceResult = { key: 'cement-50kg', status: 'found', basis: 'web', rate: 110, confidence: 'medium', sources: [{ url: 'https://a.example.com/c', host: 'a.example.com', title: 'A', price: 110, low: 90, high: 130, unit: 'bag', evidence: 'GHS 90 to GHS 130 per bag' }] };
    const cement = applyWebPrices(lines(), [r], project).lines.find((l) => l.materialKey === 'cement-50kg')!;
    expect(cement.price).toMatchObject({ basis: 'web', rateLow: 90, rateHigh: 130, rate: 110 });
  });
});

describe('applying web prices', () => {
  it('adds a clearly labelled provisional price with its source', () => {
    const { lines: out, applied } = applyWebPrices(lines(), [found('cement-50kg', 98.5)], project);
    expect(applied).toBe(1);
    const cement = out.find((l) => l.materialKey === 'cement-50kg')!;
    expect(cement.price).toMatchObject({ rate: 98.5, verificationStatus: 'provisional', sourceUrl: 'https://shop.example.com/cement', currency: 'GHS', country: 'GH', confidence: 'medium', purchaseUnit: 'bag' });
    expect(cement.price?.evidence).toBe('GHS 98.50 per bag');
  });
  it('never replaces a price the user entered', () => {
    const base = lines();
    const cement = base.find((l) => l.materialKey === 'cement-50kg')!;
    const withUser = base.map((l) => (l === cement ? { ...l, price: makeUserPrice(cement, 95, project) } : l));
    const { lines: out, applied } = applyWebPrices(withUser, [found('cement-50kg', 200)], project);
    expect(applied).toBe(0);
    expect(out.find((l) => l.materialKey === 'cement-50kg')?.price?.rate).toBe(95);
  });
  it('skips "not found", missing, zero and unsafe-link results', () => {
    const results: WebPriceResult[] = [
      { key: 'sand', status: 'not_found', sources: [] },
      found('coarse-aggregate', 0),
      found('reinforcement-steel', 5, 'javascript:alert(1)'),
      { key: 'binding-wire', status: 'found', rate: 4, sources: [] },
    ];
    expect(applyWebPrices(lines(), results, project).applied).toBe(0);
  });
  it('does not touch removed items', () => {
    const base = lines().map((l) => (l.materialKey === 'cement-50kg' ? { ...l, excluded: true } : l));
    expect(applyWebPrices(base, [found('cement-50kg', 98.5)], project).applied).toBe(0);
  });
  it('accepts only http and https links', () => {
    expect(isHttpUrl('https://a.example.com/x')).toBe(true);
    expect(isHttpUrl('http://a.example.com')).toBe(true);
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://a.com', '/relative', '', null, 42]) expect(isHttpUrl(bad)).toBe(false);
  });
});
