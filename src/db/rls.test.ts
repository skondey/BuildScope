// Runs the real migration against Postgres (PGlite) and proves the authorization rules.
// `auth` and `storage` are minimal stand-ins for the schemas Supabase provides; the policies,
// triggers, constraints and grants under test are the ones in supabase/migrations.
import { PGlite } from '@electric-sql/pglite';
import migration from '../../supabase/migrations/20250101000000_initial_schema.sql?raw';
import { beforeAll, describe, expect, it } from 'vitest';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';

const supabaseStandIn = `
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable
    as $$ select string_to_array(name, '/') $$;
  grant usage on schema public, auth, storage to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant execute on function storage.foldername(text) to anon, authenticated;
  grant select, insert, delete on storage.objects to authenticated;
  insert into auth.users (id) values ('${ALICE}'), ('${BOB}');
`;

let db: PGlite;

/** Run a statement as a signed-in user (RLS enforced), or as `anon`. */
async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []) {
  await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);` : `set role anon; select set_config('request.jwt.claim.sub', '', false);`);
  try { return (await db.query<T>(sql, params)).rows; } finally { await db.exec('reset role;'); }
}
const fails = async (user: string | null, sql: string, params: unknown[] = []) => {
  try { await as(user, sql, params); } catch (error) { return String((error as Error).message); }
  return null;
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(supabaseStandIn);
  await db.exec(migration);
});

describe('projects', () => {
  let aliceProject: string;
  it('lets an owner create and read their own project', async () => {
    const [row] = await as<{ id: string }>(ALICE, `insert into projects (name, country, currency) values ('Alice house', 'GH', 'GHS') returning id`);
    aliceProject = row.id;
    expect(await as(ALICE, 'select id from projects')).toHaveLength(1);
  });
  it('hides one user\'s projects from another', async () => {
    expect(await as(BOB, 'select id from projects')).toHaveLength(0);
  });
  it('blocks another user from updating or deleting a project', async () => {
    expect(await as(BOB, `update projects set name = 'hijacked' where id = $1 returning id`, [aliceProject])).toHaveLength(0);
    expect(await as(BOB, `delete from projects where id = $1 returning id`, [aliceProject])).toHaveLength(0);
    const [row] = await as<{ name: string }>(ALICE, 'select name from projects where id = $1', [aliceProject]);
    expect(row.name).toBe('Alice house');
  });
  it('rejects inserting a project owned by someone else', async () => {
    expect(await fails(BOB, `insert into projects (owner_id, name) values ('${ALICE}', 'forged')`)).toMatch(/row-level security/i);
  });
  it('gives signed-out visitors no access at all', async () => {
    expect(await fails(null, 'select * from projects')).toMatch(/permission denied/i);
    expect(await fails(null, `insert into projects (name) values ('x')`)).toMatch(/permission denied/i);
  });
  it('does not let an owner reassign ownership or rewrite the version', async () => {
    const [row] = await as<{ owner_id: string; version: number }>(ALICE, `update projects set owner_id = '${BOB}', version = 99 where id = $1 returning owner_id, version`, [aliceProject]);
    expect(row.owner_id).toBe(ALICE);
    expect(row.version).toBe(2);
  });
  it('supports optimistic concurrency through the version column', async () => {
    const [current] = await as<{ version: number }>(ALICE, 'select version from projects where id = $1', [aliceProject]);
    const first = await as(ALICE, `update projects set name = 'Edit 1' where id = $1 and version = $2 returning id`, [aliceProject, current.version]);
    const stale = await as(ALICE, `update projects set name = 'Edit 2' where id = $1 and version = $2 returning id`, [aliceProject, current.version]);
    expect(first).toHaveLength(1);
    expect(stale).toHaveLength(0);
  });
  it('enforces input constraints', async () => {
    expect(await fails(ALICE, `insert into projects (name) values ('   ')`)).toMatch(/check constraint/i);
    expect(await fails(ALICE, `insert into projects (name, currency) values ('x', 'XXX')`)).toMatch(/check constraint/i);
    expect(await fails(ALICE, `insert into projects (name, draft) values ('x', '[]'::jsonb)`)).toMatch(/check constraint/i);
  });
});

describe('estimate revisions', () => {
  let project: string;
  beforeAll(async () => {
    [{ id: project }] = await as<{ id: string }>(ALICE, `insert into projects (name, currency) values ('Revisions', 'USD') returning id`);
  });
  const snapshot = JSON.stringify({ note: 'frozen' });
  it('numbers revisions sequentially on the server', async () => {
    const one = await as<{ revision_number: number }>(ALICE, `insert into estimate_revisions (project_id, currency, total, snapshot, revision_number) values ($1, 'USD', 10, $2, 500) returning revision_number`, [project, snapshot]);
    const two = await as<{ revision_number: number }>(ALICE, `insert into estimate_revisions (project_id, currency, total, snapshot) values ($1, 'USD', 20, $2) returning revision_number`, [project, snapshot]);
    expect(one[0].revision_number).toBe(1);
    expect(two[0].revision_number).toBe(2);
  });
  it('keeps saved revisions immutable for their owner', async () => {
    expect(await fails(ALICE, `update estimate_revisions set total = 1 where project_id = $1`, [project])).toMatch(/permission denied|immutable/i);
    expect(await fails(ALICE, `delete from estimate_revisions where project_id = $1`, [project])).toMatch(/permission denied/i);
  });
  it('blocks saving or reading revisions on another user\'s project', async () => {
    expect(await fails(BOB, `insert into estimate_revisions (project_id, currency, total, snapshot) values ($1, 'USD', 1, $2)`, [project, snapshot])).toMatch(/project not found|row-level security/i);
    expect(await as(BOB, 'select id from estimate_revisions')).toHaveLength(0);
  });
  it('removes revisions together with their project', async () => {
    await as(ALICE, 'delete from projects where id = $1', [project]);
    expect(await db.query('select 1 from estimate_revisions where project_id = $1', [project]).then((r) => r.rows)).toHaveLength(0);
  });
});

describe('price records', () => {
  it('are private to their owner', async () => {
    await as(ALICE, `insert into price_records (record_key, record) values ('p1', '{"rate": 5}')`);
    expect(await as(ALICE, 'select id from price_records')).toHaveLength(1);
    expect(await as(BOB, 'select id from price_records')).toHaveLength(0);
    expect(await as(BOB, `delete from price_records returning id`)).toHaveLength(0);
  });
});

describe('drawings', () => {
  let project: string;
  beforeAll(async () => {
    [{ id: project }] = await as<{ id: string }>(ALICE, `insert into projects (name) values ('Drawings') returning id`);
  });
  const doc = (owner: string, path: string) => [`insert into project_documents (project_id, owner_id, name, size_bytes, mime_type, storage_path) values ($1, '${owner}', 'plan.pdf', 1000, 'application/pdf', $2)`, [project, path]] as [string, unknown[]];

  it('registers a document only under the owner\'s own project path', async () => {
    expect(await fails(ALICE, ...doc(ALICE, `${ALICE}/${project}/plan.pdf`))).toBeNull();
    expect(await fails(ALICE, ...doc(ALICE, `${BOB}/${project}/other.pdf`))).toMatch(/check constraint/i);
  });
  it('stops another user attaching a document to the project', async () => {
    expect(await fails(BOB, ...doc(BOB, `${BOB}/${project}/evil.pdf`))).toMatch(/row-level security/i);
    expect(await as(BOB, 'select id from project_documents')).toHaveLength(0);
  });
  it('rejects unsupported file types and oversize files', async () => {
    expect(await fails(ALICE, `insert into project_documents (project_id, name, size_bytes, mime_type, storage_path) values ($1, 'a.exe', 10, 'application/x-msdownload', $2)`, [project, `${ALICE}/${project}/a.exe`])).toMatch(/check constraint/i);
    expect(await fails(ALICE, `insert into project_documents (project_id, name, size_bytes, mime_type, storage_path) values ($1, 'big.pdf', 26214401, 'application/pdf', $2)`, [project, `${ALICE}/${project}/big.pdf`])).toMatch(/check constraint/i);
  });
  it('makes the storage bucket private with a size cap and type allow-list', async () => {
    const [bucket] = (await db.query<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'drawings'`)).rows;
    expect(bucket.public).toBe(false);
    expect(Number(bucket.file_size_limit)).toBe(26214400);
    expect(bucket.allowed_mime_types).toEqual(['application/pdf', 'image/png', 'image/jpeg']);
  });
  it('limits storage objects to the owner\'s project folder', async () => {
    const put = (user: string, path: string) => fails(user, `insert into storage.objects (bucket_id, name) values ('drawings', $1)`, [path]);
    expect(await put(ALICE, `${ALICE}/${project}/plan.pdf`)).toBeNull();
    expect(await put(ALICE, `${BOB}/${project}/plan.pdf`)).toMatch(/row-level security/i);
    expect(await put(BOB, `${BOB}/${project}/plan.pdf`)).toMatch(/row-level security/i);
    expect(await put(BOB, `${ALICE}/${project}/plan.pdf`)).toMatch(/row-level security/i);
    expect(await as(BOB, `select name from storage.objects`)).toHaveLength(0);
    expect(await as(ALICE, `select name from storage.objects`)).toHaveLength(1);
    expect(await fails(null, `select name from storage.objects`)).toMatch(/permission denied/i);
  });
});
