// Runs the admin migration on Postgres (PGlite) and proves that only admins get in, and that they cannot read projects.
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import initial from '../../supabase/migrations/20250101000000_initial_schema.sql?raw';
import currency from '../../supabase/migrations/20250102000000_any_currency.sql?raw';
import ai from '../../supabase/migrations/20250103000000_ai_features.sql?raw';
import basis from '../../supabase/migrations/20250104000000_price_basis.sql?raw';
import adminMigration from '../../supabase/migrations/20250105000000_admin_accounts.sql?raw';
import makeFirstAdmin from '../../supabase/admin/make-first-admin.sql?raw';

const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const ADA = id(1), BOB = id(2), CAT = id(3), NEW = id(4);
let db: PGlite;

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []) {
  await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);` : `set role anon; select set_config('request.jwt.claim.sub', '', false);`);
  try { return (await db.query<T>(sql, params)).rows; } finally { await db.exec('reset role;'); }
}
const fails = async (user: string | null, sql: string, params: unknown[] = []) => { try { await as(user, sql, params); return null; } catch (e) { return (e as Error).message; } };
const isAdmin = async (user: string) => (await as<{ is_admin: boolean }>(user, 'select is_admin()'))[0].is_admin;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key, email varchar(255), email_confirmed_at timestamptz, last_sign_in_at timestamptz, created_at timestamptz default now(), raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
    grant usage on schema public, auth, storage to anon, authenticated, service_role;
    -- Supabase grants execute on new public functions to clients by default. Reproduce that, so the revokes are really tested.
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
      ('${ADA}', 'ada@example.com', now(), '{"full_name":"Ada Boss"}'), ('${BOB}', 'bob@example.com', now(), '{"full_name":"Bob Builder"}'),
      ('${CAT}', 'cat@example.com', now(), null), ('${NEW}', 'new@example.com', null, '{"full_name":"New Person"}');`);
  for (const sql of [initial, currency, ai, basis, adminMigration]) await db.exec(sql);
  await as(BOB, `insert into projects (name, country, currency) values ('Bob private house', 'GH', 'GHS')`);
});

describe('admin accounts', () => {
  it('start with nobody as admin, and only a verified account can be made the first one', async () => {
    expect(await isAdmin(ADA)).toBe(false);
    await expect(db.exec(makeFirstAdmin)).rejects.toThrow(/No verified account/);
    await expect(db.exec(makeFirstAdmin.replace('you@example.com', 'new@example.com'))).rejects.toThrow(/No verified account/);
    await db.exec(makeFirstAdmin.replace('you@example.com', ' Ada@Example.com '));
    expect(await isAdmin(ADA)).toBe(true);
    expect(await isAdmin(BOB)).toBe(false);
  });
  it('refuse every admin function to normal users and signed-out visitors', async () => {
    for (const sql of ['select * from admin_overview()', 'select * from admin_list_users()', `select admin_set_role('${BOB}', true)`]) {
      expect(await fails(BOB, sql)).toMatch(/admin access required/);
      expect(await fails(null, sql)).toMatch(/permission denied/);
    }
    expect(await fails(null, 'select is_admin()')).toMatch(/permission denied/);
    expect(await isAdmin(BOB)).toBe(false);
  });
  it('cannot be granted by writing to the table directly, even by an admin', async () => {
    for (const who of [BOB, ADA]) {
      expect(await fails(who, `insert into app_admins (user_id) values ('${BOB}')`)).toMatch(/permission denied/);
      expect(await fails(who, 'select * from app_admins')).toMatch(/permission denied/);
      expect(await fails(who, 'delete from app_admins')).toMatch(/permission denied/);
    }
  });
  it('list accounts with search and paging', async () => {
    const rows = await as<Record<string, unknown>>(ADA, 'select * from admin_list_users()');
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.account_id === BOB)).toMatchObject({ account_email: 'bob@example.com', account_name: 'Bob Builder', email_verified: true, account_is_admin: false, project_count: 1, total_count: 4 });
    expect(rows.find((r) => r.account_id === NEW)).toMatchObject({ email_verified: false });
    expect((await as(ADA, `select account_id from admin_list_users('BUILDER')`))).toEqual([{ account_id: BOB }]);
    expect(await as(ADA, `select account_id from admin_list_users('%')`)).toHaveLength(0);
    const pages = [...await as<{ account_id: string }>(ADA, `select account_id from admin_list_users('', 3, 0)`), ...await as<{ account_id: string }>(ADA, `select account_id from admin_list_users('', 3, 3)`)];
    expect(new Set(pages.map((r) => r.account_id)).size).toBe(4);
    expect((await as(ADA, 'select * from admin_overview()'))[0]).toMatchObject({ users: 4, verified: 3, admins: 1, projects: 1, estimates: 0 });
  });
  it('do not open other people\'s projects', async () => {
    expect(await as(ADA, 'select * from projects')).toHaveLength(0);
    expect(await as(ADA, `update projects set name = 'x' returning id`)).toHaveLength(0);
  });
  it('can add and remove other admins, but never themselves or an unverified account', async () => {
    expect(await fails(ADA, `select admin_set_role('${NEW}', true)`)).toMatch(/verified/);
    expect(await fails(ADA, `select admin_set_role('${ADA}', false)`)).toMatch(/own admin access/);
    await as(ADA, `select admin_set_role('${BOB}', true)`);
    await as(ADA, `select admin_set_role('${BOB}', true)`);
    expect(await isAdmin(BOB)).toBe(true);
    await as(BOB, `select admin_set_role('${ADA}', false)`);
    expect(await isAdmin(ADA)).toBe(false);
    expect(await fails(ADA, `select admin_set_role('${BOB}', false)`)).toMatch(/admin access required/);
  });
});
