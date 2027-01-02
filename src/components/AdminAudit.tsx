// Admin audit trail: a read-only list of admin-access changes. Only ids are stored; emails are looked up when shown.
import { useCallback, useEffect, useState } from 'react';
import type { AdminService, AuditAction, AuditEntry } from '../lib/admin';
const ACTION_LABEL: Record<AuditAction, string> = {
  'admin.granted': 'Admin access granted', 'admin.revoked': 'Admin access removed', 'account.deleted': 'Admin deleted their own account',
  'source.created': 'Retailer source added', 'source.updated': 'Retailer source updated', 'source.enabled': 'Retailer source shown', 'source.disabled': 'Retailer source hidden',
  'price.approved': 'Shared price approved', 'price.rejected': 'Shared price rejected',
};
/** Sources and prices have no email. They are shown by a short id that matches the record. */
const affected = (e: AuditEntry) => (e.action.startsWith('source.') ? `Source ${e.targetId.slice(0, 8)}` : e.action.startsWith('price.') ? `Price ${e.targetId.slice(0, 8)}` : who(e.targetEmail));
const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const who = (email: string) => email || 'Deleted account';
export function AdminAudit({ admin }: { admin: AdminService }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError(''); setEntries(null);
    try { const page = await admin.listAudit(0); setEntries(page.entries); setTotal(page.total); } catch (e) { setError((e as Error).message); }
  }, [admin]);
  useEffect(() => { void load(); }, [load]);
  const more = async () => {
    setBusy(true); setError('');
    try {
      const page = await admin.listAudit(entries?.length ?? 0);
      setEntries((cur) => { const known = new Set((cur ?? []).map((e) => e.id)); return [...(cur ?? []), ...page.entries.filter((e) => !known.has(e.id))]; });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  if (error) return <div className="error-summary" role="alert"><div><strong>{error}</strong><div><button className="link-button" onClick={() => void load()}>Try again</button></div></div></div>;
  if (entries === null) return <p className="muted" role="status">Loading the audit trail…</p>;
  if (entries.length === 0) return <div className="empty-state"><p>No admin changes have been recorded yet.</p></div>;
  return (
    <section className="card wide-card">
      <div className="price-table-wrap flush">
        <table className="materials-table people-table">
          <caption className="sr-only">Admin audit trail</caption>
          <thead><tr><th scope="col">When</th><th scope="col">Action</th><th scope="col">Done by</th><th scope="col">Affected</th></tr></thead>
          <tbody>{entries.map((e) => (
            <tr key={e.id}>
              <td data-label="When">{when(e.at)}</td>
              <td data-label="Action">{ACTION_LABEL[e.action] ?? e.action}</td>
              <td data-label="Done by">{who(e.actorEmail)}</td>
              <td data-label="Affected">{affected(e)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="table-foot"><span className="muted small">Showing {entries.length} of {total}</span>{entries.length < total && <button className="button secondary" onClick={() => void more()} disabled={busy}>Show more</button>}</div>
    </section>
  );
}
