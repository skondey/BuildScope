// Unit handling for web prices. Only conversions that are exact and unambiguous are allowed.
export const UNITS = ['m', 'm2', 'm3', 'kg', 't', 'l', 'each', 'bag', 'hr', 'allowance'] as const;
export type UnitCode = (typeof UNITS)[number];
export const isUnit = (v: unknown): v is UnitCode => typeof v === 'string' && (UNITS as readonly string[]).includes(v);

/** Units a source may state a price in. "pack", "set" and "roll" are deliberately missing: their size is unknown. */
export const SOURCE_UNITS = ['m', 'm2', 'm3', 'kg', 't', 'l', 'each', 'bag'] as const;
export type SourceUnit = (typeof SOURCE_UNITS)[number];
export const isSourceUnit = (v: unknown): v is SourceUnit => typeof v === 'string' && (SOURCE_UNITS as readonly string[]).includes(v);

/**
 * Price per `target` unit given a price per `from` unit, or null when the units cannot be compared.
 * A per-bag price is never turned into a per-kg price: bag sizes differ (25 kg, 42.5 kg, 50 kg).
 */
export function convertUnitPrice(rate: number, from: SourceUnit, target: UnitCode): number | null {
  if (!Number.isFinite(rate) || rate <= 0) return null;
  if (from === target) return rate;
  if (from === 'kg' && target === 't') return rate * 1000;
  if (from === 't' && target === 'kg') return rate / 1000;
  return null;
}

export const UNIT_WORDS: Record<UnitCode, string> = { m: 'metre', m2: 'square metre', m3: 'cubic metre', kg: 'kilogram', t: 'tonne', l: 'litre', each: 'piece', bag: 'bag', hr: 'hour', allowance: 'lump sum' };
