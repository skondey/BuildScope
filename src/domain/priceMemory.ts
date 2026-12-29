// Prices the user has entered are remembered per country and material, so the next project in the same
// country starts with them. Nothing here invents a price: a line with no remembered price stays "missing".
import { csvCell } from './parsing';
import type { PriceRecord, Project, QuantityLine } from './types';

const today = () => new Date().toISOString().slice(0, 10);

export const priceId = (country: string, materialKey: string) => `user-${country}-${materialKey}`;

/** A price the user typed in for one material, in the project's currency, per unit of the line. */
export function makeUserPrice(line: QuantityLine, rate: number, project: Pick<Project, 'country' | 'region' | 'currency'>): PriceRecord {
  if (!line.materialKey) throw new Error('This item has no material key');
  if (!Number.isFinite(rate) || rate < 0) throw new Error('Price must be a non-negative number');
  const date = today();
  return {
    id: priceId(project.country, line.materialKey), materialKey: line.materialKey,
    description: line.description, specification: line.specification, grade: '', purchaseUnit: line.unit,
    country: project.country, region: project.region, currency: project.currency, rate: Math.round(rate * 100) / 100,
    sourceReference: 'Entered by you', effectiveDate: date, retrievedAt: date,
    taxIncluded: false, deliveryIncluded: false, verificationStatus: 'user-imported', minOrder: 1, packSize: 1,
  };
}

/** The remembered price for a line, only if it is for the same country, currency and unit. */
export function findRememberedPrice(line: QuantityLine, prices: PriceRecord[], project: Pick<Project, 'country' | 'currency'>): PriceRecord | undefined {
  if (!line.materialKey) return undefined;
  return prices.find((p) => p.materialKey === line.materialKey && p.country === project.country && p.currency === project.currency && p.purchaseUnit === line.unit);
}

/** Fills in prices for lines that have none. Never overwrites a price already on a line. */
export function applyRememberedPrices(lines: QuantityLine[], prices: PriceRecord[], project: Pick<Project, 'country' | 'currency'>): { lines: QuantityLine[]; applied: number } {
  let applied = 0;
  const next = lines.map((line) => {
    if (line.price) return line;
    const found = findRememberedPrice(line, prices, project);
    if (!found) return line;
    applied++;
    return { ...line, priceId: found.id, price: found };
  });
  return { lines: next, applied };
}

/** A spreadsheet with every material in the project and an empty price column to fill in and import back. */
export function buildPriceSheetCsv(lines: QuantityLine[], project: Pick<Project, 'country' | 'region' | 'currency'>): string {
  const header = ['description', 'specification', 'grade', 'purchaseUnit', 'country', 'region', 'currency', 'rate', 'sourceReference', 'effectiveDate', 'taxIncluded', 'deliveryIncluded', 'verificationStatus', 'minOrder', 'packSize', 'materialKey'];
  const date = today();
  const rows = lines.filter((l) => !l.excluded && l.materialKey).map((l) => [l.description, l.specification, '', l.unit, project.country, project.region, project.currency, '', 'Supplier quote', date, 'false', 'false', 'user-imported', 1, 1, l.materialKey ?? '']);
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/**
 * A price can only be used in a project of the same currency, and the same country when the price names one.
 * Without this, a cedi price stays on the list after the country changes to Kenya and is added up as shillings.
 */
export function priceFitsProject(price: PriceRecord | undefined, project: Pick<Project, 'country' | 'currency'>): boolean {
  if (!price) return false;
  if (price.currency !== project.currency) return false;
  return !price.country || price.country === project.country;
}

/** Removes prices that belong to another country or currency. Returns how many were removed. */
export function dropMismatchedPrices(lines: QuantityLine[], project: Pick<Project, 'country' | 'currency'>): { lines: QuantityLine[]; removed: number } {
  let removed = 0;
  const next = lines.map((line) => {
    if (!line.price || priceFitsProject(line.price, project)) return line;
    removed++;
    return { ...line, price: undefined, priceId: undefined };
  });
  return { lines: removed ? next : lines, removed };
}
