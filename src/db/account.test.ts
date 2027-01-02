// Runs the account migration on Postgres (PGlite): profile isolation, avatar limits, audit trail and account deletion.
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import initial from '../../supabase/migrations/20250101000000_initial_schema.sql?raw';
import currency from '../../supabase/migrations/20250102000000_any_currency.sql?raw';
import ai from '../../supabase/migrations/20250103000000_ai_features.sql?raw';
import basis from '../../supabase/migrations/20250104000000_price_basis.sql?raw';
import adminMigration from '../../supabase/migrations/20250105000000_admin_accounts.sql?raw';
import accountMigration from '../../supabase/migrations/20250106000000_account_profiles.sql?raw';
const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const ADA = id(1), BOB = id(2), CAT = id(3), DEE = id(4);
let db: PGlite;
const now = () => Math.floor(Date.now() / 1000);
/** Runs SQL as a signed-in user. `passwordAt` is the time of the last password sign-in in the token's amr claim. */
async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = [], passwordAt: number | null = null) {
  const claims = JSON.stringify({ sub: user ?? '', amr: passwordAt === null ? [] : [{ method: 'password', timestamp: passwordAt }] });
  await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false); select set_config('request.jwt.claims', '${claims}', false);` : `set role anon; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claims', '{}', false);`);
  try { return (await db.query<T>(sql, params)).rows; } finally { await db.exec('reset role;'); }
}
const fails = async (user: string | null, sql: string, params: unknown[] = [], passwordAt: number | null = null) => { try { await as(user, sql, params, passwordAt); return null; } catch (e) { return (e as Error).message; } };
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key, email varchar(255), email_confirmed_at timestamptz, last_sign_in_at timestamptz, created_at timestamptz default now(), raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
    grant usage on schema public, auth, storage to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
      ('${ADA}', 'ada@example.com', now(), '{"full_name":"Ada Boss"}'), ('${BOB}', 'bob@example.com', now(), '{"full_name":"Bob Builder"}'),
      ('${CAT}', 'cat@example.com', now(), null), ('${DEE}', 'dee@example.com', now(), null);`);
  for (const sql of [initial, currency, ai, basis, adminMigration, accountMigration]) await db.exec(sql);
  await db.exec(`insert into app_admins (user_id) values ('${ADA}')`);
});
describe('profiles', () => {
  it('belong to their owner only', async () => {
    await as(BOB, `insert into profiles (user_id, company, city, country) values ('${BOB}', 'Bob Build Ltd', 'Accra', 'GH')`);
    expect(await as(BOB, 'select company from profiles')).toEqual([{ company: 'Bob Build Ltd' }]);
    expect(await as(CAT, 'select * from profiles')).toHaveLength(0);
    expect(await as(ADA, 'select * from profiles')).toHaveLength(0); // admins do not see personal details either
    expect(await fails(CAT, `insert into profiles (user_id) values ('${BOB}')`)).toMatch(/row-level security/);
    expect(await as(CAT, `update profiles set company = 'Hijacked' where user_id = '${BOB}' returning 1`)).toHaveLength(0);
    expect(await fails(null, 'select * from profiles')).toMatch(/permission denied/);
  });
  it('cannot be deleted by clients and cannot be pointed at another user', async () => {
    expect(await fails(BOB, `delete from profiles where user_id = '${BOB}'`)).toMatch(/permission denied/);
    await as(BOB, `update profiles set user_id = '${CAT}' where user_id = '${BOB}'`); // identity is pinned by a trigger
    expect(await as(BOB, 'select user_id from profiles')).toEqual([{ user_id: BOB }]);
    expect(await as(CAT, 'select user_id from profiles')).toHaveLength(0);
  });
  it('validate shape: country, currency, units, role and avatar folder', async () => {
    for (const set of ["country = 'Ghana'", "default_currency = 'usd'", "default_units = 'cubits'", "professional_role = 'admin'", `avatar_path = '${CAT}/x.webp'`, `avatar_path = '${BOB}/' || repeat('a', 200)`]) {
      expect(await fails(BOB, `update profiles set ${set} where user_id = '${BOB}'`), set).toMatch(/check constraint/);
    }
    await as(BOB, `update profiles set professional_role = 'engineer', default_currency = 'GHS', default_units = 'imperial', avatar_path = '${BOB}/a.webp' where user_id = '${BOB}'`);
    expect(await as(BOB, 'select professional_role, default_currency, default_units from profiles')).toEqual([{ professional_role: 'engineer', default_currency: 'GHS', default_units: 'imperial' }]);
  });
  it('a professional role grants no admin access', async () => {
    await as(BOB, `update profiles set professional_role = 'other' where user_id = '${BOB}'`);
    expect((await as<{ is_admin: boolean }>(BOB, 'select is_admin()'))[0].is_admin).toBe(false);
  });
  it('record when marketing consent changed, not when other fields changed', async () => {
    await as(BOB, `update profiles set marketing_updates = true where user_id = '${BOB}'`);
    const [first] = await as<{ marketing_updated_at: Date }>(BOB, 'select marketing_updated_at from profiles');
    expect(first.marketing_updated_at).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await as(BOB, `update profiles set city = 'Kumasi' where user_id = '${BOB}'`);
    const [second] = await as<{ marketing_updated_at: Date }>(BOB, 'select marketing_updated_at from profiles');
    expect(second.marketing_updated_at.getTime()).toBe(first.marketing_updated_at.getTime());
  });
});
describe('avatars bucket', () => {
  it('is private with a 4 MB limit and an image allow-list', async () => {
    const [bucket] = await db.query<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars'`).then((r) => r.rows);
    expect(bucket.public).toBe(false);
    expect(Number(bucket.file_size_limit)).toBe(4194304);
    expect(bucket.allowed_mime_types).toEqual(['image/png', 'image/jpeg', 'image/webp']);
  });
  it('lets users touch only their own folder, and never update in place', async () => {
    await db.exec('grant select, insert, delete on storage.objects to authenticated; alter table storage.objects enable row level security;');
    await as(BOB, `insert into storage.objects (bucket_id, name) values ('avatars', '${BOB}/me.webp')`);
    expect(await fails(BOB, `insert into storage.objects (bucket_id, name) values ('avatars', '${CAT}/me.webp')`)).toMatch(/row-level security/);
    expect(await as(CAT, `select * from storage.objects where bucket_id = 'avatars'`)).toHaveLength(0);
    expect(await as(CAT, `delete from storage.objects where bucket_id = 'avatars' returning 1`)).toHaveLength(0);
    expect(await as(BOB, `select * from storage.objects where bucket_id = 'avatars'`)).toHaveLength(1);
  });
});
describe('admin audit trail', () => {
  it('records grants and revocations with the actor, and only admins can read it', async () => {
    await as(ADA, `select admin_set_role('${BOB}', true)`);
    await as(ADA, `select admin_set_role('${BOB}', true)`); // no change, no second record
    await as(ADA, `select admin_set_role('${BOB}', false)`);
    const rows = await as<Record<string, unknown>>(ADA, 'select * from admin_list_audit()');
    expect(rows.map((r) => r.action)).toEqual(['admin.revoked', 'admin.granted']);
    expect(rows[0]).toMatchObject({ actor_email: 'ada@example.com', target_email: 'bob@example.com', total_count: 2 });
    expect(await fails(CAT, 'select * from admin_list_audit()')).toMatch(/admin access required/);
    expect(await fails(null, 'select * from admin_list_audit()')).toMatch(/permission denied/);
  });
  it('cannot be read or changed directly, even by an admin', async () => {
    for (const sql of ['select * from admin_audit', `insert into admin_audit (actor_id, action, target_id) values ('${ADA}', 'admin.granted', '${CAT}')`, 'delete from admin_audit', `update admin_audit set action = 'admin.revoked'`]) {
      expect(await fails(ADA, sql)).toMatch(/permission denied/);
    }
    await expect(db.exec(`delete from admin_audit`)).rejects.toThrow(/cannot be changed/);
  });
  it('keeps the same refusals as before for failed role changes', async () => {
    expect(await fails(ADA, `select admin_set_role('${ADA}', false)`)).toMatch(/own admin access/);
    expect(await fails(BOB, `select admin_set_role('${CAT}', true)`)).toMatch(/admin access required/);
    expect(await as(ADA, 'select * from admin_list_audit()')).toHaveLength(2);
  });
});
describe('delete_my_account', () => {
  it('requires a sign-in, and a password sign-in within the last five minutes', async () => {
    expect(await fails(null, 'select delete_my_account()')).toMatch(/permission denied/);
    expect(await fails(CAT, 'select delete_my_account()')).toMatch(/recent sign-in required/);
    expect(await fails(CAT, 'select delete_my_account()', [], now() - 3600)).toMatch(/recent sign-in required/);
    expect(await as(CAT, `select 1 as n from profiles`)).toHaveLength(0);
    expect((await db.query(`select 1 from auth.users where id = '${CAT}'`)).rows).toHaveLength(1);
  });
  it('removes the account and everything it owns, leaving other accounts alone', async () => {
    await as(DEE, `insert into projects (name) values ('Dee house')`);
    await as(DEE, `insert into profiles (user_id, city) values ('${DEE}', 'Tema')`);
    await as(DEE, 'select delete_my_account()', [], now() - 30);
    expect((await db.query(`select 1 from auth.users where id = '${DEE}'`)).rows).toHaveLength(0);
    expect((await db.query(`select 1 from projects where owner_id = '${DEE}'`)).rows).toHaveLength(0);
    expect((await db.query(`select 1 from profiles where user_id = '${DEE}'`)).rows).toHaveLength(0);
    expect((await db.query(`select 1 from auth.users where id = '${BOB}'`)).rows).toHaveLength(1);
  });
  it('refuses to delete the last admin, and logs the deletion of a non-last admin', async () => {
    expect(await fails(ADA, 'select delete_my_account()', [], now())).toMatch(/last admin/);
    await db.exec(`insert into app_admins (user_id) values ('${BOB}')`);
    await as(BOB, 'select delete_my_account()', [], now());
    const audit = await as<Record<string, unknown>>(ADA, 'select action, actor_email from admin_list_audit(1, 0)');
    expect(audit).toEqual([{ action: 'account.deleted', actor_email: '' }]); // the account is gone; only its id was kept
    expect((await db.query(`select 1 from app_admins where user_id = '${BOB}'`)).rows).toHaveLength(0);
  });
});
