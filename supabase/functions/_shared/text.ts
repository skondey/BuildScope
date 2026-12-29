// Text helpers shared by the edge functions. Plain TypeScript with no Deno-only APIs, so they can be unit tested.

/** Remove control characters and collapse whitespace. Used on every string that goes into a prompt or a query. */
export function clean(input: unknown, max = 300): string {
  if (typeof input !== 'string') return '';
  // Control characters and invisible text-direction marks (which can make text display backwards) become spaces.
  return input.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Remove HTML tags and decode the few entities search engines use. */
export function stripTags(input: string): string {
  return input.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, ' ');
}

/** Lowercase and collapse whitespace so a quote can be compared against the text it came from. */
export const normalizeForMatch = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Small deterministic hash (two FNV-1a 32-bit passes, hex). Not a security feature; it only identifies a spec string. */
export function specHash(spec: string): string {
  const text = normalizeForMatch(spec);
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(text.length - 1 - i), 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** Host name of an http(s) URL, or null for anything else (javascript:, data:, relative, malformed). */
export function safeHost(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.hostname.toLowerCase();
  } catch { return null; }
}

// Symbols must sit right next to a number ("GH₵95", "95 €"). Words and codes need word boundaries.
// "$" alone only counts for USD, so a US-dollar price is never accepted as Canadian, Australian or Mexican dollars.
const SYMBOLS: Record<string, string[]> = {
  USD: ['$', 'us$'], GBP: ['£'], EUR: ['€'], GHS: ['gh₵', 'gh¢', '₵'], NGN: ['₦'], INR: ['₹', 'rs.'], JPY: ['¥', '円'], CNY: ['¥', '元'],
  CAD: ['c$', 'ca$', 'cdn$'], AUD: ['a$', 'au$'], NZD: ['nz$'], MXN: ['mx$'], BRL: ['r$'], PHP: ['₱'], BDT: ['৳'], ZAR: ['r'],
};
const WORDS: Record<string, string[]> = {
  GHS: ['cedi', 'cedis'], NGN: ['naira'], KES: ['ksh', 'kshs'], ZAR: ['rand'], XOF: ['fcfa', 'cfa'], XAF: ['fcfa', 'cfa'],
  UGX: ['ush'], TZS: ['tsh'], RWF: ['frw'], ETB: ['birr'], AED: ['dhs'], BDT: ['taka'], JPY: ['yen'], CNY: ['rmb', 'yuan'], PKR: ['rs'], INR: ['rupees'],
};
const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when the text shows the currency by its code, name or usual symbol next to a number. */
export function currencyMentioned(text: string, code: string): boolean {
  const t = text.toLowerCase();
  if (new RegExp(`(^|[^a-z])${code.toLowerCase()}([^a-z]|$)`).test(t)) return true;
  for (const w of WORDS[code] ?? []) if (new RegExp(`(^|[^a-z])${escapeRx(w)}([^a-z]|$)`).test(t)) return true;
  for (const s of SYMBOLS[code] ?? []) {
    const sym = escapeRx(s);
    const letter = /^[a-z]+$/.test(s);
    const rx = letter ? new RegExp(`(^|[^a-z])${sym}\\s?\\d|\\d\\s?${sym}([^a-z]|$)`) : new RegExp(`${sym}\\s?\\d|\\d\\s?${sym}`);
    if (rx.test(t)) return true;
  }
  return false;
}
/** Every number written in the text, in the ways people write them: 1,200.50  1.200,50  1 200  95. */
export function numbersIn(text: string): number[] {
  const out = new Set<number>();
  for (const raw of text.match(/\d[\d.,\u00a0\u202f ]*\d|\d/g) ?? []) {
    const token = raw.replace(/[\u00a0\u202f ]/g, '');
    const variants = new Set<string>([token.replace(/,/g, ''), token.replace(/\./g, '').replace(',', '.'), token.replace(',', '.')]);
    for (const v of variants) { const n = Number(v); if (Number.isFinite(n)) out.add(n); }
  }
  return Array.from(out);
}

/** Pull the first JSON object out of a model reply, even if it is wrapped in code fences or chatter. */
export function parseJsonLoose(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}
