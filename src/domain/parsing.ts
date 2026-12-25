// CSV price import parser with strict columns, normalization, and row-level errors.
import type { Currency, PriceRecord, Unit, VerificationStatus } from './types';

export const PRICE_COLUMNS = ['description', 'specification', 'grade', 'purchaseUnit', 'country', 'region', 'currency', 'rate', 'sourceReference', 'effectiveDate', 'taxIncluded', 'deliveryIncluded', 'verificationStatus', 'minOrder', 'packSize'];
const units = new Set<Unit>(['m', 'm2', 'm3', 'kg', 't', 'each', 'bag', 'hr', 'allowance']);
const currencies = new Set<Currency>(['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES', 'ZAR']);

function splitCsv(line: string): string[] { return line.split(',').map((part) => part.trim().replace(/^"|"$/g, '')); }
export interface PriceImportResult { records: PriceRecord[]; errors: string[]; }
export function parsePriceCsv(csv: string, defaults?: { importedBy?: string }): PriceImportResult {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  if (!lines.length) return { records: [], errors: ['The CSV is empty.'] };
  const header = splitCsv(lines[0]);
  const errors: string[] = PRICE_COLUMNS.filter((column) => !header.includes(column)).map((column) => `Missing required column: ${column}`);
  if (errors.length) return { records: [], errors };
  const index = (name: string) => header.indexOf(name);
  const records: PriceRecord[] = [];
  lines.slice(1).forEach((line, rowIndex) => {
    const values = splitCsv(line); const row = rowIndex + 2; const value = (name: string) => values[index(name)] ?? '';
    const rate = Number(value('rate')); const minOrder = Number(value('minOrder') || 1); const packSize = Number(value('packSize') || 1);
    const rowErrors: string[] = [];
    if (!value('description')) rowErrors.push('description is required');
    if (!units.has(value('purchaseUnit') as Unit)) rowErrors.push('purchaseUnit is not supported');
    if (!currencies.has(value('currency') as Currency)) rowErrors.push('currency is not supported');
    if (!Number.isFinite(rate) || rate < 0) rowErrors.push('rate must be a non-negative number');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value('effectiveDate'))) rowErrors.push('effectiveDate must be YYYY-MM-DD');
    if (!Number.isFinite(minOrder) || minOrder <= 0 || !Number.isFinite(packSize) || packSize <= 0) rowErrors.push('minOrder and packSize must be positive');
    if (rowErrors.length) { errors.push(`Row ${row}: ${rowErrors.join('; ')}`); return; }
    records.push({ id: `import-${Date.now()}-${row}`, description: value('description'), specification: value('specification'), grade: value('grade'), purchaseUnit: value('purchaseUnit') as Unit, country: value('country'), region: value('region'), currency: value('currency') as Currency, rate, sourceReference: value('sourceReference') || defaults?.importedBy || 'USER-IMPORT', effectiveDate: value('effectiveDate'), retrievedAt: new Date().toISOString().slice(0, 10), taxIncluded: value('taxIncluded').toLowerCase() === 'true', deliveryIncluded: value('deliveryIncluded').toLowerCase() === 'true', verificationStatus: (value('verificationStatus') || 'user-imported') as VerificationStatus, minOrder, packSize });
  });
  return { records, errors };
}
