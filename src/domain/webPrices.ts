// Turning web search results into price records on the materials list.
// Rules: never replace a price the user entered or chose, never accept a link that is not http(s).
import type { PriceRecord, Project, QuantityLine } from './types';

export interface WebSource { url: string; host: string; title: string; price: number; unit: string; evidence: string; low?: number; high?: number }
export interface WebPriceResult { key: string; status: 'found' | 'not_found'; basis?: 'web' | 'estimate'; rate?: number; low?: number; high?: number; confidence?: 'medium' | 'low'; sources: WebSource[]; cached?: boolean }
export interface SearchItem { key: string; name: string; spec: string; unit: string }

const today = () => new Date().toISOString().slice(0, 10);
export const isHttpUrl = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  try { const u = new URL(value); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; }
};

/** Items that still need a price and can be searched for. Allowances and hourly items cannot. */
export function itemsToSearch(lines: QuantityLine[]): SearchItem[] {
  const seen = new Set<string>();
  const out: SearchItem[] = [];
  for (const l of lines) {
    if (l.excluded || l.price || !l.materialKey || l.unit === 'allowance' || l.unit === 'hr' || seen.has(l.materialKey)) continue;
    seen.add(l.materialKey);
    out.push({ key: l.materialKey, name: l.description, spec: l.specification, unit: l.unit });
  }
  return out;
}

export const chunk = <T,>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

export function webPriceRecord(line: QuantityLine, r: WebPriceResult, project: Pick<Project, 'country' | 'region' | 'currency'>): PriceRecord | null {
  if (r.status !== 'found' || typeof r.rate !== 'number' || !(r.rate > 0) || !line.materialKey) return null;
  if (r.basis === 'estimate') return estimateRecord(line, r, project);
  const sources = (r.sources ?? []).filter((s) => isHttpUrl(s.url));
  const first = sources[0];
  if (!first) return null;
  const date = today();
  return {
    id: `web-${project.country}-${line.materialKey}`, materialKey: line.materialKey,
    description: line.description, specification: line.specification, grade: '', purchaseUnit: line.unit,
    country: project.country, region: project.region, currency: project.currency, rate: r.rate,
    sourceReference: first.host || new URL(first.url).hostname, sourceUrl: first.url, evidence: first.evidence.slice(0, 300),
    effectiveDate: date, retrievedAt: date, taxIncluded: false, deliveryIncluded: false,
    verificationStatus: 'provisional', minOrder: 1, packSize: 1, confidence: r.confidence ?? 'low', basis: 'web',
    ...(first.low !== undefined && first.high !== undefined ? { rateLow: first.low, rateHigh: first.high } : {}),
  };
}

/** An AI reference estimate: needs a sane range, and says plainly that it has no source page. */
function estimateRecord(line: QuantityLine, r: WebPriceResult, project: Pick<Project, 'country' | 'region' | 'currency'>): PriceRecord | null {
  const { low, high, rate } = r;
  if (typeof low !== 'number' || typeof high !== 'number' || !(low > 0) || high < low || high > low * 2.5 || typeof rate !== 'number') return null;
  const date = today();
  return {
    id: `estimate-${project.country}-${line.materialKey}`, materialKey: line.materialKey, description: line.description, specification: line.specification, grade: '', purchaseUnit: line.unit,
    country: project.country, region: project.region, currency: project.currency, rate,
    sourceReference: 'AI estimate for the country', evidence: `Typical price range ${low} to ${high} ${project.currency}. Not from a shop or page: check with a local supplier.`,
    effectiveDate: date, retrievedAt: date, taxIncluded: false, deliveryIncluded: false, verificationStatus: 'provisional', minOrder: 1, packSize: 1,
    confidence: 'low', basis: 'estimate', rateLow: low, rateHigh: high,
  };
}

/** Add web prices to lines that have none. Lines that already have a price are left exactly as they are. */
export function applyWebPrices(lines: QuantityLine[], results: WebPriceResult[], project: Pick<Project, 'country' | 'region' | 'currency'>): { lines: QuantityLine[]; applied: number } {
  const byKey = new Map(results.map((r) => [r.key, r]));
  let applied = 0;
  const next = lines.map((l) => {
    if (l.price || l.excluded || !l.materialKey) return l;
    const r = byKey.get(l.materialKey);
    const record = r ? webPriceRecord(l, r, project) : null;
    if (!record) return l;
    applied++;
    return { ...l, price: record, priceId: record.id };
  });
  return { lines: next, applied };
}
