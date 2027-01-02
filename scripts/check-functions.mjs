// After deploying: confirms the functions exist and refuse callers who are not signed in.
// It uses only the PUBLIC key from .env.local, spends nothing, and changes nothing.
// Usage: node scripts/check-functions.mjs
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.trim().startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]; }));
const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY;
if (!url || !key) { console.error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing in .env.local'); process.exit(2); }

let bad = 0;
for (const name of ['search-prices', 'read-plan', 'process-avatar']) {
  const res = await fetch(`${url}/functions/v1/${name}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{}' });
  const body = await res.json().catch(() => ({}));
  let verdict;
  if (res.status === 404) { verdict = 'NOT DEPLOYED'; bad++; }
  else if (res.status === 401 && body.error === 'unauthorized') verdict = 'deployed, and refuses users who are not signed in (good)';
  else if (res.status === 500 && body.error === 'not_configured') { verdict = 'deployed, but the server is missing its Supabase settings'; bad++; }
  else { verdict = `unexpected answer: HTTP ${res.status} ${JSON.stringify(body).slice(0, 120)}`; bad++; }
  console.log(`${name.padEnd(14)} ${verdict}`);
}
const open = await fetch(`${url}/rest/v1/price_cache?select=id&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
const ob = await open.json().catch(() => ({}));
console.log(`${'price_cache'.padEnd(14)} ${ob.code === 'PGRST205' ? 'MISSING: run migration 20250103000000_ai_features.sql' : open.status === 401 || open.status === 403 || ob.code === '42501' ? 'present, anonymous access denied (good)' : `HTTP ${open.status}`}`);
if (ob.code === 'PGRST205') bad++;
process.exit(bad ? 1 : 0);
