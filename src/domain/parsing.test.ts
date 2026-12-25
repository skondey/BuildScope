// Tests for strict, provenance-preserving price import validation.
import { describe, expect, it } from 'vitest';
import { parsePriceCsv } from './parsing';
const header = 'description,specification,grade,purchaseUnit,country,region,currency,rate,sourceReference,effectiveDate,taxIncluded,deliveryIncluded,verificationStatus,minOrder,packSize';
describe('price CSV import', () => {
  it('accepts a valid row and preserves provenance', () => { const result = parsePriceCsv(`${header}\nCement,50kg,42.5R,bag,GH,GA,GHS,95,SOURCE-1,2025-01-01,false,false,user-imported,1,1`); expect(result.errors).toEqual([]); expect(result.records[0].sourceReference).toBe('SOURCE-1'); });
  it('reports row-level unit and rate errors', () => { const result = parsePriceCsv(`${header}\nCement,50kg,42.5R,litre,GH,GA,GHS,-1,SOURCE,2025-01-01,false,false,user-imported,1,1`); expect(result.errors.join(' ')).toContain('Row 2'); });
  it('rejects incomplete headers', () => expect(parsePriceCsv('description,rate\ncement,1').errors[0]).toContain('Missing required column'));
});
