// Edge function: find prices for building materials in a country.
// Order: shared cache -> web search (strictly checked) -> AI reference estimate for what is still missing.
// Web prices carry their source and quote. Estimates carry a range and are labelled as estimates.
import { braveSearch, claude, UpstreamError } from '../_shared/clients.ts';
import { begin, secret, takeQuota } from '../_shared/context.ts';
import { intFromEnv, json, QUOTA, readJson } from '../_shared/http.ts';
import { Anchor, anchorsFrom, buildEstimatePrompt, ESTIMATE_SYSTEM, validateEstimates } from '../_shared/priceEstimate.ts';
import { findPrice, Item, parseJsonLoose, PriceResult } from '../_shared/priceSearch.ts';
import { clean, specHash } from '../_shared/text.ts';
import { isUnit, UNIT_WORDS } from '../_shared/units.ts';

declare const Deno: { serve(handler: (req: Request) => Response | Promise<Response>): void };

const MAX_ITEMS = 6;                   // per call; the app calls repeatedly for a long list
const CACHE_DAYS = { web: 60, estimate: 14, not_found: 7 };
const COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });

Deno.serve(async (req) => {
  const ctx = await begin(req);
  if (ctx instanceof Response) return ctx;
  const { cors } = ctx;

  const body = (await readJson(req, 20_000)) as { country?: unknown; currency?: unknown; items?: unknown } | null;
  const country = typeof body?.country === 'string' ? body.country.toUpperCase() : '';
  const currency = typeof body?.currency === 'string' ? body.currency.toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(country) || !/^[A-Z]{3}$/.test(currency) || !Array.isArray(body?.items) || body.items.length < 1 || body.items.length > MAX_ITEMS) {
    return json({ error: 'bad_request', message: `Send a country, a currency and 1 to ${MAX_ITEMS} items.` }, 400, cors);
  }
  const items: Item[] = [];
  for (const raw of body.items as Array<Record<string, unknown>>) {
    const key = typeof raw?.key === 'string' ? raw.key : '';
    if (!/^[a-z0-9-]{1,60}$/.test(key) || !isUnit(raw.unit) || raw.unit === 'allowance' || raw.unit === 'hr') return json({ error: 'bad_request', message: 'An item is not valid.' }, 400, cors);
    const name = clean(raw.name, 100), spec = clean(raw.spec, 160);
    if (!name) return json({ error: 'bad_request', message: 'An item has no name.' }, 400, cors);
    items.push({ key, name, spec, unit: raw.unit });
  }
  let countryName = country;
  try { countryName = COUNTRY_NAMES.of(country) ?? country; } catch { /* keep the code */ }
  const hashOf = (i: Item) => specHash(`${i.name}|${i.spec}`);

  // 1. Shared cache.
  const results: PriceResult[] = []; const todo: Item[] = [];
  for (const item of items) {
    const { data } = await ctx.asUser.from('price_cache').select('status,basis,rate,rate_low,rate_high,confidence,sources,retrieved_at').eq('country', country).eq('currency', currency).eq('material_key', item.key).eq('spec_hash', hashOf(item)).eq('unit', item.unit).maybeSingle();
    const ageDays = data ? (Date.now() - new Date(data.retrieved_at as string).getTime()) / 86_400_000 : Infinity;
    const limit = !data ? 0 : data.status === 'not_found' ? CACHE_DAYS.not_found : data.basis === 'estimate' ? CACHE_DAYS.estimate : CACHE_DAYS.web;
    if (data && ageDays < limit) {
      results.push({ key: item.key, status: data.status as 'found' | 'not_found', basis: data.basis as 'web' | 'estimate', rate: data.rate === null ? undefined : Number(data.rate), low: data.rate_low === null ? undefined : Number(data.rate_low), high: data.rate_high === null ? undefined : Number(data.rate_high), confidence: (data.confidence ?? undefined) as 'medium' | 'low' | undefined, sources: Array.isArray(data.sources) ? data.sources : [], cached: true });
    } else todo.push(item);
  }

  // 2. Daily limit: charged only for items that need real work.
  if (todo.length) {
    const limit = intFromEnv(secret('PRICE_SEARCHES_PER_DAY'), QUOTA.priceSearchPerDay, 1, 5000);
    if (!(await takeQuota(ctx, 'price_search', todo.length, limit))) return json({ error: 'quota', message: 'You reached today\'s limit for online price searches. Try again tomorrow, or enter prices yourself.' }, 429, cors);
  }
  const braveKey = secret('BRAVE_API_KEY'), anthropicKey = secret('ANTHROPIC_API_KEY'), model = secret('ANTHROPIC_PRICE_MODEL') || 'claude-haiku-5-5';
  if (todo.length && (!braveKey || !anthropicKey)) return json({ error: 'not_configured', message: 'Online price search is not set up yet.' }, 503, cors);

  const save = (item: Item, r: PriceResult) => ctx.admin.from('price_cache').upsert({
    country, currency, material_key: item.key, spec_hash: hashOf(item), unit: item.unit, status: r.status, basis: r.basis ?? 'web',
    rate: r.status === 'found' ? r.rate : null, rate_low: r.low ?? null, rate_high: r.high ?? null, confidence: r.confidence ?? null, sources: r.sources, retrieved_at: new Date().toISOString(),
  }, { onConflict: 'country,currency,material_key,spec_hash,unit' });
  const askModel = (system: string, prompt: string, maxTokens: number) => claude({ key: anthropicKey, model, system, content: prompt, maxTokens, thinkingOff: true });
  // Estimates have no source text to lean on, so they use the stronger model, with room to think before answering.
  const estimateModel = secret('ANTHROPIC_ESTIMATE_MODEL') || 'claude-sonnet-5-6';
  const askEstimate = (prompt: string) => claude({ key: anthropicKey, model: estimateModel, system: ESTIMATE_SYSTEM, content: prompt, maxTokens: 6000, timeoutMs: 90_000 });

  try {
    // 3. Web search, one item at a time (the search service allows about one query a second).
    const missing: Item[] = [];
    for (const item of todo) {
      const found = await findPrice(item, { countryName, currency }, { search: (q) => braveSearch(q, country, braveKey), extract: (system, prompt) => askModel(system, prompt, 1500) });
      if (found.status === 'found') { results.push({ ...found, basis: 'web' }); await save(item, { ...found, basis: 'web' }); } else missing.push(item);
      await new Promise((r) => setTimeout(r, 1100));
    }

    // 4. Reference estimates for what is still missing, calibrated on real prices from this country.
    if (missing.length) {
      const anchors: Anchor[] = anchorsFrom(results.filter((r) => r.basis === 'web' && r.rate).map((r) => ({ item: items.find((i) => i.key === r.key)!, rate: r.rate! })));
      const { data: known } = await ctx.asUser.from('price_cache').select('material_key,unit,rate').eq('country', country).eq('currency', currency).eq('basis', 'web').eq('status', 'found').order('retrieved_at', { ascending: false }).limit(20);
      for (const k of known ?? []) { if (!anchors.some((a) => a.name.toLowerCase().includes(String(k.material_key).split('-')[0])) && k.rate) anchors.push({ name: String(k.material_key).replace(/-/g, ' '), unit: UNIT_WORDS[k.unit as keyof typeof UNIT_WORDS] ?? String(k.unit), rate: Number(k.rate) }); }
      let estimates: ReturnType<typeof validateEstimates> = [];
      try { estimates = validateEstimates(parseJsonLoose(await askEstimate(buildEstimatePrompt(missing, countryName, currency, anchors, new Date().toISOString().slice(0, 10)))), missing); } catch (e) { if (!(e instanceof UpstreamError)) throw e; }
      for (const item of missing) {
        const est = estimates.find((e) => e.key === item.key);
        const r: PriceResult = est ? { key: item.key, status: 'found', basis: 'estimate', rate: est.rate, low: est.low, high: est.high, confidence: 'low', sources: [] } : { key: item.key, status: 'not_found', sources: [] };
        results.push(r); await save(item, r);
      }
    }
  } catch (e) {
    if (e instanceof UpstreamError) return json({ error: e.status === 429 ? 'busy' : 'upstream', message: e.status === 429 ? 'The search service is busy. Wait a minute and try again.' : 'The search service had a problem. Try again later.', partial: results }, e.status === 429 ? 429 : 502, cors);
    return json({ error: 'server', message: 'Something went wrong. Try again.', partial: results }, 500, cors);
  }
  return json({ results }, 200, cors);
});
