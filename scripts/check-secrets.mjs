// Fails the build if a privileged Supabase key was bundled into the public JavaScript.
// Run after `vite build`: node scripts/check-secrets.mjs [dir]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'dist';
const problems = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(js|mjs|css|html|map|json|txt)$/.test(name)) scan(path, readFileSync(path, 'utf8'));
  }
}

function scan(path, text) {
  if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(text)) problems.push(`${path}: contains an sb_secret_ key`);
  for (const match of text.matchAll(/eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g)) {
    try {
      const payload = JSON.parse(Buffer.from(match[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      if (payload.role === 'service_role') problems.push(`${path}: contains a service_role JWT`);
    } catch { /* not a JWT */ }
  }
}

try { walk(root); } catch (error) { console.error(`check-secrets: cannot read "${root}": ${error.message}`); process.exit(2); }
if (problems.length) { console.error('check-secrets: PRIVILEGED KEY FOUND IN BUILD OUTPUT\n' + problems.join('\n')); process.exit(1); }
console.log(`check-secrets: no privileged keys found in ${root}/`);
