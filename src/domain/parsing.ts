// CSV price import: quoted-field parser, strict columns, row-level errors. A blank rate means "no price yet"
// and is skipped; it is never treated as zero.
import { isCurrencyCode, PriceRecord, Unit, VerificationStatus } from './types';

export const PRICE_COLUMNS = ['description', 'specification', 'grade', 'purchaseUnit', 'country', 'region', 'currency', 'rate', 'sourceReference', 'effectiveDate', 'taxIncluded', 'deliveryIncluded', 'verificationStatus', 'minOrder', 'packSize'];
/** Optional column. When present the price is remembered for that material in that country. */
export const OPTIONAL_COLUMNS = ['materialKey'];
const units = new Set<Unit>(['m', 'm2', 'm3', 'kg', 't', 'l', 'each', 'bag', 'hr', 'allowance']);
const statuses = new Set<VerificationStatus>(['verified', 'user-imported', 'demonstration', 'provisional']);

/** Splits CSV text into rows of fields. Handles quoted fields, commas and line breaks inside quotes, and "" escapes. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = []; let field = ''; let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') { if (source[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field.trim()); field = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && source[i + 1] === '\n') i++; row.push(field.trim()); field = ''; if (row.some((f) => f !== '')) rows.push(row); row = []; }
    else field += ch;
  }
  row.push(field.trim());
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

/** Quote a value for CSV output. Also neutralises spreadsheet formulas (=, +, -, @ at the start). */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text) && typeof value === 'string' && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export interface PriceImportResult { records: PriceRecord[]; errors: string[]; skippedBlank: number }

export function parsePriceCsv(csv: string, defaults?: { importedBy?: string }): PriceImportResult {
  const rows = parseCsvRows(csv);
  if (!rows.length) return { records: [], errors: ['The CSV is empty.'], skippedBlank: 0 };
  const header = rows[0];
  const errors: string[] = PRICE_COLUMNS.filter((column) => !header.includes(column)).map((column) => `Missing required column: ${column}`);
  if (errors.length) return { records: [], errors, skippedBlank: 0 };
  const index = (name: string) => header.indexOf(name);
  const records: PriceRecord[] = [];
  let skippedBlank = 0;
  rows.slice(1).forEach((values, rowIndex) => {
    const row = rowIndex + 2;
    const value = (name: string) => (index(name) >= 0 ? values[index(name)] ?? '' : '');
    if (value('rate') === '') { skippedBlank++; return; }
    const rate = Number(value('rate')); const minOrder = Number(value('minOrder') || 1); const packSize = Number(value('packSize') || 1);
    const rowErrors: string[] = [];
    if (!value('description')) rowErrors.push('description is required');
    if (!units.has(value('purchaseUnit') as Unit)) rowErrors.push('purchaseUnit is not supported');
    if (!isCurrencyCode(value('currency'))) rowErrors.push('currency must be a three-letter code such as GHS or USD');
    if (!Number.isFinite(rate) || rate < 0) rowErrors.push('rate must be a non-negative number');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value('effectiveDate'))) rowErrors.push('effectiveDate must be YYYY-MM-DD');
    if (!Number.isFinite(minOrder) || minOrder <= 0 || !Number.isFinite(packSize) || packSize <= 0) rowErrors.push('minOrder and packSize must be positive');
    const status = (value('verificationStatus') || 'user-imported') as VerificationStatus;
    if (!statuses.has(status)) rowErrors.push('verificationStatus is not supported');
    const materialKey = value('materialKey');
    if (materialKey && !/^[a-z0-9-]{1,60}$/.test(materialKey)) rowErrors.push('materialKey may contain only lowercase letters, numbers and hyphens');
    if (rowErrors.length) { errors.push(`Row ${row}: ${rowErrors.join('; ')}`); return; }
    const country = value('country').toUpperCase();
    records.push({
      id: materialKey && country ? `user-${country}-${materialKey}` : `import-${Date.now()}-${row}`,
      description: value('description'), specification: value('specification'), grade: value('grade'), purchaseUnit: value('purchaseUnit') as Unit,
      country, region: value('region'), currency: value('currency'), rate,
      sourceReference: value('sourceReference') || defaults?.importedBy || 'USER-IMPORT', effectiveDate: value('effectiveDate'),
      retrievedAt: new Date().toISOString().slice(0, 10), taxIncluded: value('taxIncluded').toLowerCase() === 'true', deliveryIncluded: value('deliveryIncluded').toLowerCase() === 'true',
      verificationStatus: status, minOrder, packSize, ...(materialKey ? { materialKey } : {}),
    });
  });
  return { records, errors, skippedBlank };
}
