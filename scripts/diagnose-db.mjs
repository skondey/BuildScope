// Checks the Supabase project from .env.local using only the PUBLIC key (anonymous requests).
// Tells you whether the migration has been applied. Prints no secrets.
// Usage: node scripts/diagnose-db.mjs
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]; }));
const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY;
if (!url || !key) { console.error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing in .env.local'); process.exit(2); }

const headers = { apikey: key, Authorization: `Bearer ${key}` };
const tables = ['projects', 'estimate_revisions', 'price_records', 'project_documents'];
let missing = 0;
for (const table of tables) {
  const res = await fetch(`${url}/rest/v1/${table}?select=id&limit=1`, { headers });
  const body = await res.json().catch(() => ({}));
  // Applied migration: anonymous access is revoked, so a 401/403 permission error is the GOOD result.
  const state = body.code === 'PGRST205' || res.status === 404 ? 'MISSING (migration not applied)' : res.status === 401 || res.status === 403 || body.code === '42501' ? 'present, anonymous access correctly denied' : res.ok ? 'present but ANONYMOUS READ ALLOWED (check RLS)' : `unexpected: HTTP ${res.status} ${body.code ?? ''} ${body.message ?? ''}`;
  if (state.startsWith('MISSING')) missing++;
  console.log(`${table.padEnd(20)} ${state}`);
}
const bucket = await fetch(`${url}/storage/v1/bucket/drawings`, { headers });
console.log(`${'storage: drawings'.padEnd(20)} HTTP ${bucket.status}${bucket.status === 200 ? ' (reachable)' : ' (private buckets are not readable anonymously, this alone proves nothing)'}`);
if (missing) console.log('\nThe tables are missing. Run supabase/migrations/20250101000000_initial_schema.sql in the Supabase SQL Editor.');
process.exit(missing ? 1 : 0);
