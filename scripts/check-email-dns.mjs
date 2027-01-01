// Checks the public DNS records that decide whether your verification emails reach the inbox.
// It only reads DNS. It sends no email and needs no password.
// Usage: node scripts/check-email-dns.mjs yourdomain.com [dkim-selector ...]
import { Resolver } from 'node:dns/promises';
import { fileURLToPath } from 'node:url';

/** Pure check, so it can be tested without a network. Each input is a list of TXT strings. */
export function judge({ root, dmarc, dkim }) {
  const out = [];
  const spf = root.filter((t) => /^v=spf1(\s|$)/i.test(t));
  if (spf.length === 0) out.push({ ok: false, name: 'SPF', text: 'missing. Add the SPF record your email provider gives you.' });
  else if (spf.length > 1) out.push({ ok: false, name: 'SPF', text: `${spf.length} records found. Only one is allowed. Merge them into one.` });
  else if (/\+all\b|\sall\b/i.test(spf[0])) out.push({ ok: false, name: 'SPF', text: 'allows anyone to send as you. End it with ~all or -all.' });
  else out.push({ ok: true, name: 'SPF', text: `${spf[0]}  (check that it names your email provider)` });

  for (const { selector, records } of dkim) {
    const key = records.find((t) => /(^|;)\s*p=/i.test(t));
    const live = key && /(^|;)\s*p=\s*[A-Za-z0-9+/]/i.test(key);
    out.push({ ok: Boolean(live), name: `DKIM (${selector})`, text: live ? 'key published.' : key ? 'the key is empty (revoked).' : 'missing. Copy it from your email provider.' });
  }
  if (!dkim.length) out.push({ ok: false, name: 'DKIM', text: 'not checked. Run again with the selector from your provider: the part before ._domainkey.' });

  const policies = dmarc.filter((t) => /^v=DMARC1\s*;/i.test(t));
  const policy = policies.length === 1 ? /;\s*p=\s*(none|quarantine|reject)/i.exec(policies[0])?.[1].toLowerCase() : undefined;
  if (policy) out.push({ ok: true, name: 'DMARC', text: `policy is "${policy}".${policy === 'none' ? ' Fine to start with. Move to quarantine once SPF and DKIM pass.' : ''}` });
  else out.push({ ok: false, name: 'DMARC', text: policies.length > 1 ? 'more than one record. Keep one.' : policies.length ? 'the record has no valid p= policy.' : 'missing. Add a TXT record at _dmarc with: v=DMARC1; p=none' });
  return out;
}

async function main([domain, ...selectors]) {
  if (!domain || !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain) || selectors.some((s) => !/^[a-z0-9._-]+$/i.test(s))) {
    console.error('Usage: node scripts/check-email-dns.mjs yourdomain.com [dkim-selector ...]');
    return 2;
  }
  const dns = new Resolver({ timeout: 4000, tries: 2 });
  // "No such record" is an answer. Anything else (offline, timeout) must not be reported as a missing record.
  const txt = async (name) => { try { return (await dns.resolveTxt(name)).map((parts) => parts.join('')); } catch (e) { if (e.code === 'ENODATA' || e.code === 'ENOTFOUND') return []; throw e; } };
  let answers;
  try {
    const [root, dmarc, ...keys] = await Promise.all([txt(domain), txt(`_dmarc.${domain}`), ...selectors.map((s) => txt(`${s}._domainkey.${domain}`))]);
    answers = { root, dmarc, dkim: selectors.map((selector, i) => ({ selector, records: keys[i] })) };
  } catch (e) { console.error(`Could not read DNS for ${domain} (${e.code ?? e.message}). Nothing was checked.`); return 2; }
  const results = judge(answers);
  for (const r of results) console.log(`${r.ok ? 'OK  ' : 'FIX '} ${r.name}: ${r.text}`);
  return results.every((r) => r.ok) ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
