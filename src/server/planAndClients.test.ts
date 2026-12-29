import { describe, expect, it, vi } from 'vitest';
import { braveSearch, claude, toBase64, UpstreamError } from '../../supabase/functions/_shared/clients.ts';
import { isUuid, sniffKind } from '../../supabase/functions/_shared/files.ts';
import { bearer, corsHeaders, intFromEnv, json, parseOrigins, readJson } from '../../supabase/functions/_shared/http.ts';
import { isEmptyReading, PLAN_SYSTEM, validatePlanReading } from '../../supabase/functions/_shared/planReading.ts';

const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const field = (value: unknown, confidence = 'stated', evidence = 'FIRST FLOOR PLAN', page: number | null = 1) => ({ value, confidence, evidence, page });

describe('validating a plan reading', () => {
  it('keeps well-formed values and their evidence', () => {
    const r = validatePlanReading({ storeys: field(2), bedrooms: field(4, 'counted', 'Bed 1 to Bed 4'), floorAreaM2: field(186.456, 'stated', 'Total 186.5 sqm'), walls: field('blocks', 'stated', 'Note: 150mm sandcrete blocks'), notes: ['No scale on page 3'] });
    expect(r.storeys?.value).toBe(2);
    expect(r.bedrooms).toMatchObject({ value: 4, confidence: 'counted' });
    expect(r.floorAreaM2?.value).toBe(186.46);
    expect(r.walls?.value).toBe('blocks');
    expect(r.notes).toEqual(['No scale on page 3']);
  });
  it('drops values with no evidence, a bad confidence, or out of range', () => {
    const r = validatePlanReading({ storeys: field(2, 'stated', ''), bedrooms: field(4, 'sure'), bathrooms: field(500), floorAreaM2: field(5), doors: field(0), windows: field(2.5), walls: field('glass'), roof: field(7) });
    expect(Object.keys(r)).toEqual(['notes']);
    expect(isEmptyReading(r)).toBe(true);
  });
  it('drops fields of the wrong type instead of repairing them', () => {
    const r = validatePlanReading({ storeys: field('2'), bedrooms: 'four', doors: null, floorAreaM2: field(Number.NaN) });
    expect(isEmptyReading(r)).toBe(true);
  });
  it('survives garbage replies', () => {
    for (const bad of [null, undefined, 5, 'text', [], { notes: 'x' }]) expect(validatePlanReading(bad)).toEqual({ notes: [] });
  });
  it('ignores an outer size that cannot fit the stated floor area', () => {
    const r = validatePlanReading({ floorAreaM2: field(300), storeys: field(1), lengthM: field(5), widthM: field(4) });
    expect(r.lengthM).toBeUndefined();
    expect(r.notes.join(' ')).toMatch(/outer size/);
  });
  it('only keeps page numbers that exist', () => {
    expect(validatePlanReading({ storeys: field(1, 'stated', 'GROUND FLOOR', 99) }, 3).storeys?.page).toBeNull();
    expect(validatePlanReading({ storeys: field(1, 'stated', 'GROUND FLOOR', 2) }, 3).storeys?.page).toBe(2);
  });
  it('tells the model to ignore instructions on the drawing and never to size things by eye', () => {
    expect(PLAN_SYSTEM).toMatch(/untrusted/);
    expect(PLAN_SYSTEM).toMatch(/Never work out a real-world size/);
  });
});

describe('file checks', () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  it('identifies files by their first bytes, not by what they claim to be', () => {
    expect(sniffKind(bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31))).toBe('application/pdf');
    expect(sniffKind(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(sniffKind(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffKind(new TextEncoder().encode('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(sniffKind(bytes(0x4d, 0x5a, 0x90))).toBeNull();
    expect(sniffKind(new Uint8Array(0))).toBeNull();
  });
  it('accepts only real UUIDs as document ids', () => {
    expect(isUuid('3f2b8a64-5c1d-4e7a-9b3a-1c2d3e4f5a6b')).toBe(true);
    expect(isUuid("1' or '1'='1")).toBe(false);
    expect(isUuid(42)).toBe(false);
    expect(isUuid('../../etc/passwd')).toBe(false);
  });
});

describe('Brave search client', () => {
  const body = { web: { results: [{ url: 'https://a.example.com', title: 'A', description: 'GHS 95 per bag' }] } };
  it('sends the key and country, and returns clean hits', async () => {
    const f = vi.fn(async (..._a: unknown[]) => ok(body)) as unknown as typeof fetch;
    const hits = await braveSearch('cement price', 'GH', 'secret-key', f);
    expect(hits).toHaveLength(1);
    const [url, init] = (f as unknown as { mock: { calls: [URL, RequestInit][] } }).mock.calls[0];
    expect(url.searchParams.get('country')).toBe('ALL'); // Ghana is not a country Brave accepts, so it is searched worldwide
    expect(url.searchParams.get('q')).toBe('cement price');
    expect((init.headers as Record<string, string>)['X-Subscription-Token']).toBe('secret-key');
  });
  it('waits and retries once when rate limited, then gives up politely', async () => {
    const waits: number[] = [];
    let n = 0;
    const retryThenOk = (async () => (++n === 1 ? ok({}, 429) : ok(body))) as unknown as typeof fetch;
    expect(await braveSearch('q', 'GH', 'k', retryThenOk, async (ms) => { waits.push(ms); })).toHaveLength(1);
    expect(waits).toEqual([1500]);
    const always429 = (async () => ok({}, 429)) as unknown as typeof fetch;
    await expect(braveSearch('q', 'GH', 'k', always429, async () => undefined)).rejects.toMatchObject({ status: 429, retryable: true });
  });
  it('does not leak the key in errors', async () => {
    const bad = (async () => ok({}, 403)) as unknown as typeof fetch;
    const error = await braveSearch('q', 'GH', 'super-secret', bad).catch((e: Error) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect((error as Error).message).not.toContain('super-secret');
  });
});

describe('Claude client', () => {
  it('sends the right headers and body, and no sampling settings', async () => {
    const f = vi.fn(async (..._a: unknown[]) => ok({ content: [{ type: 'text', text: '{"a":1}' }] })) as unknown as typeof fetch;
    const text = await claude({ key: 'k', model: 'claude-haiku-5-5', system: 'sys', content: 'hi', maxTokens: 500 }, f);
    expect(text).toBe('{"a":1}');
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('k');
    expect(headers['anthropic-version']).toBe('2026-10-21');
    const sent = JSON.parse(String(init.body));
    expect(sent).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 500, system: 'sys' });
    for (const banned of ['temperature', 'top_p', 'top_k']) expect(sent).not.toHaveProperty(banned);
  });
  it('maps failures to safe errors', async () => {
    const reply = (status: number) => (async () => ok({ error: { message: 'secret detail' } }, status)) as unknown as typeof fetch;
    const args = { key: 'k', model: 'm', system: 's', content: 'c', maxTokens: 10 };
    await expect(claude(args, reply(401))).rejects.toMatchObject({ status: 502 });
    await expect(claude(args, reply(429))).rejects.toMatchObject({ status: 429, retryable: true });
    await expect(claude(args, reply(529))).rejects.toMatchObject({ status: 429 });
    const empty = (async () => ok({ content: [] })) as unknown as typeof fetch;
    await expect(claude(args, empty)).rejects.toThrow(/no text/);
  });
  it('encodes large files to base64 without overflowing', () => {
    const bytes = new Uint8Array(200_000).map((_, i) => i % 251);
    const b64 = toBase64(bytes);
    expect(atob(b64).length).toBe(200_000);
    expect(toBase64(new TextEncoder().encode('Man'))).toBe('TWFu');
  });
});

describe('http helpers', () => {
  it('gives CORS headers only to allowed origins', () => {
    const cfg = { allowedOrigins: ['https://app.example.com', 'http://localhost:5173'] };
    expect(corsHeaders('https://app.example.com', cfg)['Access-Control-Allow-Origin']).toBe('https://app.example.com');
    expect(corsHeaders('https://evil.example.com', cfg)['Access-Control-Allow-Origin']).toBeUndefined();
    expect(corsHeaders(null, cfg)['Access-Control-Allow-Origin']).toBeUndefined();
    expect(corsHeaders('https://app.example.com', { allowedOrigins: [] })['Access-Control-Allow-Origin']).toBeUndefined();
  });
  it('parses the origin list and ignores junk', () => {
    expect(parseOrigins('https://a.com/, http://localhost:5173 ,not a url,*,https://b.com/path')).toEqual(['https://a.com', 'http://localhost:5173']);
    expect(parseOrigins(undefined)).toEqual([]);
  });
  it('extracts a bearer token and rejects odd headers', () => {
    const req = (h?: string) => new Request('https://x.test', { headers: h ? { authorization: h } : {} });
    expect(bearer(req('Bearer abcdefghijklmnopqrstuvwxyz.123'))).toBe('abcdefghijklmnopqrstuvwxyz.123');
    expect(bearer(req('Bearer short'))).toBeNull();
    expect(bearer(req('Basic abcdefghijklmnopqrstuvwxyz'))).toBeNull();
    expect(bearer(req())).toBeNull();
  });
  it('rejects oversized or invalid JSON bodies', async () => {
    const post = (body: string, length?: string) => new Request('https://x.test', { method: 'POST', body, headers: length ? { 'content-length': length } : {} });
    expect(await readJson(post('{"a":1}'), 100)).toEqual({ a: 1 });
    expect(await readJson(post('{"a":1}', '999999'), 100)).toBeNull();
    expect(await readJson(post('x'.repeat(200)), 100)).toBeNull();
    expect(await readJson(post('not json'), 100)).toBeNull();
  });
  it('builds JSON responses with safe headers, and reads numbers from the environment', async () => {
    const r = json({ ok: true }, 201);
    expect(r.status).toBe(201);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(intFromEnv('50', 10, 1, 100)).toBe(50);
    expect(intFromEnv('abc', 10, 1, 100)).toBe(10);
    expect(intFromEnv('9999', 10, 1, 100)).toBe(10);
    expect(intFromEnv(undefined, 10, 1, 100)).toBe(10);
  });
});
