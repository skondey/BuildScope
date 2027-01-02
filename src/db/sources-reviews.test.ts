// Runs migration 0107 on Postgres (PGlite): sessions, retailer sources, price review and the avatar path guard.
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import initial from '../../supabase/migrations/20250101000000_initial_schema.sql?raw';
import currency from '../../supabase/migrations/20250102000000_any_currency.sql?raw';
import ai from '../../supabase/migrations/20250103000000_ai_features.sql?raw';
import basis from '../../supabase/migrations/20250104000000_price_basis.sql?raw';
import adminMigration from '../../supabase/migrations/20250105000000_admin_accounts.sql?raw';
import accountMigration from '../../supabase/migrations/20250106000000_account_profiles.sql?raw';
import reviewMigration from '../../supabase/migrations/20250107000000_sessions_sources_reviews.sql?raw';
const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const ADA = id(1), BOB = id(2), CAT = id(3);
const S_BOB_NOW = id(5), S_BOB_PHONE = id(6), S_CAT = id(7);
let db: PGlite;
async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = [], sessionId = '') {
  const claims = JSON.stringify({ sub: user ?? '', session_id: sessionId });
  await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false); select set_config('request.jwt.claims', '${claims}', false);` : `set role anon; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '{}', false);`);
  try { return (await db.query<T>(sql, params)).rows; } finally { await db.exec('reset role;'); }
}
const fails = async (user: string | null, sql: string, params: unknown[] = [], sessionId = '') => { try { await as(user, sql, params, sessionId); return null; } catch (e) { return (e as Error).message; } };
const service = async (sql: string) => { await db.exec('set role service_role;'); try { return (await db.query<Record<string, unknown>>(sql)).rows; } finally { await db.exec('reset role;'); } };
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key, email varchar(255), email_confirmed_at timestamptz, last_sign_in_at timestamptz, created_at timestamptz default now(), raw_user_meta_data jsonb);
    create table auth.sessions (id uuid primary key, user_id uuid references auth.users (id) on delete cascade, created_at timestamptz default now(), updated_at timestamptz, user_agent text, ip inet);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
    grant usage on schema public, auth, storage to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
      ('${ADA}', 'ada@example.com', now(), null), ('${BOB}', 'bob@example.com', now(), null), ('${CAT}', 'cat@example.com', now(), null);`);
  for (const sql of [initial, currency, ai, basis, adminMigration, accountMigration, reviewMigration]) await db.exec(sql);
  await db.exec(`insert into app_admins (user_id) values ('${ADA}')`);
  await db.exec(`insert into auth.sessions (id, user_id, updated_at, user_agent) values
    ('${S_BOB_NOW}', '${BOB}', now(), 'Mozilla/5.0 (Windows NT 10.0) Chrome/126'), ('${S_BOB_PHONE}', '${BOB}', now() - interval '2 days', 'Mozilla/5.0 (iPhone) Safari'), ('${S_CAT}', '${CAT}', now(), 'Firefox')`);
});
describe('sessions', () => {
  it('list only the caller’s own sessions and mark the current one', async () => {
    const rows = await as<{ session_id: string; is_current: boolean; user_agent: string }>(BOB, 'select * from list_my_sessions()', [], S_BOB_NOW);
    expect(rows.map((r) => r.session_id)).toEqual([S_BOB_NOW, S_BOB_PHONE]);
    expect(rows.map((r) => r.is_current)).toEqual([true, false]);
    expect((await as(CAT, 'select * from list_my_sessions()', [], S_CAT)).length).toBe(1);
    expect(await fails(null, 'select * from list_my_sessions()')).toMatch(/permission denied/);
    expect(await fails(BOB, 'select * from auth.sessions')).toMatch(/permission denied/);
  });
  it('can end another of the caller’s sessions, but not the current one or anyone else’s', async () => {
    expect(await fails(BOB, `select revoke_my_session('${S_BOB_NOW}')`, [], S_BOB_NOW)).toMatch(/sign out for this device/);
    expect(await fails(BOB, `select revoke_my_session('${S_CAT}')`, [], S_BOB_NOW)).toMatch(/session not found/);
    expect((await db.query(`select 1 from auth.sessions where id = '${S_CAT}'`)).rows).toHaveLength(1);
    await as(BOB, `select revoke_my_session('${S_BOB_PHONE}')`, [], S_BOB_NOW);
    expect((await as(BOB, 'select * from list_my_sessions()', [], S_BOB_NOW)).length).toBe(1);
    expect(await fails(null, `select revoke_my_session('${S_BOB_PHONE}')`)).toMatch(/permission denied/);
  });
});
describe('retailer sources', () => {
  it('show active sources to everyone, including signed-out visitors, with public columns only', async () => {
    const rows = await as<{ name: string; country: string }>(null, `select name, country from retailer_sources order by name`);
    expect(rows.map((r) => r.name)).toContain('K. Ofori');
    expect(rows).toHaveLength(6);
    expect(await fails(null, 'select access_method from retailer_sources')).toMatch(/permission denied/);
    expect(await fails(BOB, 'select storage_rights from retailer_sources')).toMatch(/permission denied/);
    expect(await fails(ADA, `insert into retailer_sources (name, monogram, country, official_domain, url) values ('x','x','GH','x.com','https://x.com')`)).toMatch(/permission denied/);
  });
  it('can be listed and changed only by admins', async () => {
    expect(await fails(BOB, 'select * from admin_list_sources()')).toMatch(/admin access required/);
    expect(await fails(null, 'select * from admin_list_sources()')).toMatch(/permission denied/);
    expect(await as(ADA, 'select * from admin_list_sources()')).toHaveLength(6);
    const save = `select admin_save_source($1, $2, 'BW', $3, $4, $5, 'note', 'Ghana', 'Cement', 'public-pages', 'unknown', 60, 'directory-only') as id`;
    expect(await fails(BOB, save, [null, 'Buildwise', 'GH', 'buildwise.com.gh', 'https://buildwise.com.gh/'])).toMatch(/admin access required/);
  });
  it('validate what an admin saves: country, domain match, https and allowed values', async () => {
    const save = (name: string, country: string, domain: string, url: string, status = 'directory-only', freshness = 60) =>
      fails(ADA, `select admin_save_source(null, $1, 'X', $2, $3, $4, '', '', '', 'public-pages', 'unknown', ${freshness}, '${status}')`, [name, country, domain, url]);
    expect(await save('Bad country', 'Ghana', 'good.com', 'https://good.com/')).toMatch(/check constraint/);
    expect(await save('Lookalike', 'GH', 'good.com', 'https://good.com.evil.example/')).toMatch(/check constraint/);
    expect(await save('Plain http', 'GH', 'good.com', 'http://good.com/')).toMatch(/check constraint/);
    expect(await save('Bad domain', 'GH', 'Good Com', 'https://good.com/')).toMatch(/check constraint/);
    expect(await save('Bad status', 'GH', 'good.com', 'https://good.com/', 'partner')).toMatch(/check constraint/);
    expect(await save('Bad freshness', 'GH', 'good.com', 'https://good.com/', 'directory-only', 0)).toMatch(/check constraint/);
    expect(await save('Duplicate', 'GH', 'koforiltd.com', 'https://koforiltd.com/')).toMatch(/unique/);
  });
  it('create, update, hide and audit', async () => {
    const [{ id: newId }] = await as<{ id: string }>(ADA, `select admin_save_source(null, 'Buildwise', 'BW', 'gh', 'Buildwise.com.gh', 'https://www.buildwise.com.gh/cement', 'Cement and blocks', 'Accra', 'Cement', 'public-pages', 'unknown', 30, 'directory-only') as id`);
    expect(await as(null, `select name, country from retailer_sources where id = '${newId}'`)).toEqual([{ name: 'Buildwise', country: 'GH' }]);
    await as(ADA, `select admin_save_source('${newId}', 'Buildwise Ltd', 'BW', 'GH', 'buildwise.com.gh', 'https://buildwise.com.gh/', '', '', '', 'manual-only', 'restricted', 90, 'pending')`);
    expect(await as(ADA, `select name, access_method, connection_status from admin_list_sources() where source_id = '${newId}'`)).toEqual([{ name: 'Buildwise Ltd', access_method: 'manual-only', connection_status: 'pending' }]);
    await as(ADA, `select admin_set_source_active('${newId}', false)`);
    await as(ADA, `select admin_set_source_active('${newId}', false)`); // no change, no second audit record
    expect(await as(null, `select 1 from retailer_sources where id = '${newId}'`)).toHaveLength(0);
    expect(await as(ADA, `select 1 from admin_list_sources() where source_id = '${newId}' and not active`)).toHaveLength(1);
    expect(await fails(ADA, `select admin_set_source_active('${id(9)}', true)`)).toMatch(/source not found/);
    const actions = (await as<{ action: string }>(ADA, 'select action from admin_list_audit(10, 0)')).map((r) => r.action);
    expect(actions.filter((a) => a.startsWith('source.'))).toEqual(['source.disabled', 'source.updated', 'source.created']);
  });
});
describe('price review', () => {
  const PRICE_WEB = id(8), PRICE_EST = id(4);
  beforeAll(async () => {
    await service(`insert into price_cache (id, country, currency, material_key, spec_hash, unit, status, rate, confidence, sources, retrieved_at) values
      ('${PRICE_WEB}', 'GH', 'GHS', 'cement', '${'a'.repeat(16)}', 'bag', 'found', 110, 'medium', '[{"url":"https://koforiltd.com/x","quote":"GHS 110"}]', '2026-01-10T10:00:00Z')`);
    await service(`insert into price_cache (id, country, currency, material_key, spec_hash, unit, status, basis, rate, rate_low, rate_high, confidence, sources) values
      ('${PRICE_EST}', 'GH', 'GHS', 'sand', '${'b'.repeat(16)}', 'm3', 'found', 'estimate', 200, 150, 250, 'low', '[]')`);
  });
  it('list unreviewed prices for admins only', async () => {
    const rows = await as<{ price_id: string; decision: string | null }>(ADA, `select price_id, decision from admin_list_prices('pending')`);
    expect(rows.map((r) => r.price_id).sort()).toEqual([PRICE_EST, PRICE_WEB].sort());
    expect(await fails(BOB, `select * from admin_list_prices()`)).toMatch(/admin access required/);
    expect(await fails(null, `select * from admin_list_prices()`)).toMatch(/permission denied/);
    expect(await fails(ADA, `select * from admin_list_prices('everything')`)).toMatch(/unknown filter/);
    expect(await fails(BOB, 'select * from price_reviews')).toMatch(/permission denied/);
  });
  it('refuse an approval without web evidence and a rejection without a reason', async () => {
    expect(await fails(ADA, `select admin_review_price('${PRICE_EST}', 'approved', '')`)).toMatch(/needs a web source/);
    expect(await fails(ADA, `select admin_review_price('${PRICE_WEB}', 'rejected', ' ')`)).toMatch(/reason is required/);
    expect(await fails(ADA, `select admin_review_price('${PRICE_WEB}', 'maybe', 'x')`)).toMatch(/unknown decision/);
    expect(await fails(ADA, `select admin_review_price('${id(9)}', 'approved', '')`)).toMatch(/price not found/);
    expect(await fails(BOB, `select admin_review_price('${PRICE_WEB}', 'approved', '')`)).toMatch(/admin access required/);
  });
  it('record an approval against the exact observation, and keep the price visible', async () => {
    await as(ADA, `select admin_review_price('${PRICE_WEB}', 'approved', 'Quote matches the page')`);
    expect(await as(ADA, `select decision, reviewer_email, review_note from admin_list_prices('approved')`)).toEqual([{ decision: 'approved', reviewer_email: 'ada@example.com', review_note: 'Quote matches the page' }]);
    expect(await as(BOB, `select 1 from price_cache where id = '${PRICE_WEB}'`)).toHaveLength(1);
  });
  it('hide a rejected price from everyone, and need a new decision once the server refreshes it', async () => {
    await as(ADA, `select admin_review_price('${PRICE_WEB}', 'rejected', 'Page shows a different bag size')`);
    expect(await as(BOB, `select 1 from price_cache where id = '${PRICE_WEB}'`)).toHaveLength(0);
    expect(await as(ADA, `select decision from admin_list_prices('rejected')`)).toEqual([{ decision: 'rejected' }]);
    await service(`update price_cache set rate = 115, retrieved_at = '2026-02-01T10:00:00Z' where id = '${PRICE_WEB}'`); // the server found it again
    expect(await as(BOB, `select rate from price_cache where id = '${PRICE_WEB}'`)).toEqual([{ rate: '115.00' }]);
    expect(await as(ADA, `select decision from admin_list_prices('pending') where price_id = '${PRICE_WEB}'`)).toEqual([{ decision: null }]);
  });
  it('keep every decision, audited, and cannot be edited', async () => {
    expect((await service(`select count(*)::int as n from price_reviews`))[0].n).toBe(2);
    await expect(db.exec(`update price_reviews set decision = 'approved'`)).rejects.toThrow(/cannot be changed/);
    const actions = (await as<{ action: string }>(ADA, 'select action from admin_list_audit(10, 0)')).map((r) => r.action).filter((a) => a.startsWith('price.'));
    expect(actions).toEqual(['price.rejected', 'price.approved']);
  });
});
describe('profile picture guard', () => {
  it('stops clients from setting avatar_path themselves, but not from saving other fields', async () => {
    await as(BOB, `insert into profiles (user_id, company) values ('${BOB}', 'Bob Ltd')`);
    expect(await fails(BOB, `insert into profiles (user_id, avatar_path) values ('${CAT}', '${CAT}/x.webp')`)).toMatch(/permission denied/);
    expect(await fails(BOB, `update profiles set avatar_path = '${BOB}/x.webp' where user_id = '${BOB}'`)).toMatch(/permission denied/);
    await as(BOB, `update profiles set city = 'Accra' where user_id = '${BOB}'`);
    await service(`update profiles set avatar_path = '${BOB}/checked.webp' where user_id = '${BOB}'`);
    expect(await as(BOB, 'select avatar_path from profiles')).toEqual([{ avatar_path: `${BOB}/checked.webp` }]);
  });
  it('lets clients upload only into their own incoming folder, and only JPEG or WebP', async () => {
    await db.exec('grant select, insert, delete on storage.objects to authenticated; alter table storage.objects enable row level security;');
    await as(BOB, `insert into storage.objects (bucket_id, name) values ('avatars', '${BOB}/incoming/a.webp')`);
    expect(await fails(BOB, `insert into storage.objects (bucket_id, name) values ('avatars', '${BOB}/final.webp')`)).toMatch(/row-level security/);
    expect(await fails(BOB, `insert into storage.objects (bucket_id, name) values ('avatars', '${CAT}/incoming/a.webp')`)).toMatch(/row-level security/);
    const [bucket] = (await db.query<{ allowed_mime_types: string[] }>(`select allowed_mime_types from storage.buckets where id = 'avatars'`)).rows;
    expect(bucket.allowed_mime_types).toEqual(['image/jpeg', 'image/webp']);
  });
});
