// Fails if a real-looking secret is in any file that could be committed. Run before every commit and in CI.
// It skips only the private files that .gitignore already keeps out of git (.env, .env.local, ...), and never skips .env.example.
// Usage: node scripts/check-repo-secrets.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', '.temp', '.vercel']);
const isPrivateEnv = (name) => /^\.env(\..+)?$/.test(name) && name !== '.env.example';
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|md|toml|yml|yaml|sql|css|html|txt|ps1|example)$|^\.env\.example$|^\.gitignore$|^\.vercelignore$|^\.htaccess$/;

const PATTERNS = [
  { name: 'Anthropic API key', rx: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'Brave Search API key', rx: /\bBSA[A-Za-z0-9_-]{20,}/ },
  { name: 'Supabase secret key', rx: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { name: 'Private key block', rx: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'GitHub token', rx: /\bgh[pousr]_[A-Za-z0-9]{30,}/ },
  { name: 'Vercel token', rx: /\bvercel_[A-Za-z0-9]{20,}/i },
];

const problems = [];

function scan(path, text) {
  for (const { name, rx } of PATTERNS) if (rx.test(text)) problems.push(`${relative(root, path)}: looks like a ${name}`);
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g)) {
    try { if (JSON.parse(Buffer.from(m[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')).role === 'service_role') problems.push(`${relative(root, path)}: contains a service_role key`); } catch { /* not a JWT */ }
  }
  // A template must be empty: any KEY=value line with a real-looking value in a .env.example is a mistake.
  if (/(^|[\\/])\.env\.example$/.test(path)) {
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD)[A-Z0-9_]*)=(.+)$/.exec(line);
      if (m && m[2].trim().length >= 8) problems.push(`${relative(root, path)}: ${m[1]} has a value. A template must be empty.`);
    }
  }
}

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) { if (!SKIP_DIRS.has(name)) walk(path); continue; }
    if (isPrivateEnv(name) || stat.size > 2_000_000 || !TEXT.test(name)) continue;
    scan(path, readFileSync(path, 'utf8'));
  }
}

walk(root);
if (problems.length) {
  console.error('check-repo-secrets: SECRET FOUND IN A FILE THAT COULD BE COMMITTED\n' + [...new Set(problems)].map((p) => '  ' + p).join('\n') + '\nMove the value to a private .env file (git-ignored) and empty it here.');
  process.exit(1);
}
console.log(`check-repo-secrets: no secrets found in committable files under ${relative(process.cwd(), root) || '.'} (${sep === '\\' ? 'windows' : 'posix'} paths).`);
