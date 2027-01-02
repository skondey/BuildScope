// Admin: review the shared price list that every signed-in user can read.
// A decision applies to the exact observation shown here (its rate and date). If the server finds the price again,
// it is a new observation and needs a new decision. A rejected price is hidden from everyone. An approval only
// records that a reviewer compared the quote with its source page; it does not make the price a supplier quote.
import { useCallback, useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { getCountry } from '../estimator/countries';
import type { AdminService, PriceRow, ReviewFilter } from '../lib/admin';
import { ConfirmDialog } from './ConfirmDialog';
const FILTERS: Array<[ReviewFilter, string]> = [['pending', 'Needs review'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['all', 'All']];
const when = (iso: string) => new Date(iso).toLocaleDateString([], { dateStyle: 'medium' });
const money = (value: number, currency: string) => { try { return new Intl.NumberFormat([], { style: 'currency', currency }).format(value); } catch { return `${currency} ${value.toFixed(2)}`; } };
const httpsHref = (url: string) => { try { return new URL(url).protocol === 'https:' ? url : null; } catch { return null; } };
export function AdminPrices({ admin }: { admin: AdminService }) {
  const [filter, setFilter] = useState<ReviewFilter>('pending');
  const [rows, setRows] = useState<PriceRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState<{ row: PriceRow; decision: 'approved' | 'rejected' } | null>(null);
  const [note, setNote] = useState('');
  const [dialogError, setDialogError] = useState('');
  const load = useCallback(async () => {
    setError(''); setRows(null);
    try { const page = await admin.listPrices(filter, 0); setRows(page.prices); setTotal(page.total); } catch (e) { setError((e as Error).message); }
  }, [admin, filter]);
  useEffect(() => { void load(); }, [load]);
  const more = async () => {
    setBusy(true); setError('');
    try { const page = await admin.listPrices(filter, rows?.length ?? 0); setRows((cur) => { const known = new Set((cur ?? []).map((p) => p.id)); return [...(cur ?? []), ...page.prices.filter((p) => !known.has(p.id))]; }); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!deciding) return;
    if (deciding.decision === 'rejected' && note.trim().length < 3) { setDialogError('Give a short reason for rejecting this price.'); return; }
    setBusy(true); setDialogError('');
    try {
      await admin.reviewPrice(deciding.row.id, deciding.decision, note.trim());
      setNotice(deciding.decision === 'approved' ? 'Price approved. The decision is recorded in the audit trail.' : 'Price rejected. It is hidden from everyone until the server finds it again with fresh evidence.');
      setDeciding(null); setNote(''); await load();
    } catch (e) { setDialogError((e as Error).message); } finally { setBusy(false); }
  };
  const open = (row: PriceRow, decision: 'approved' | 'rejected') => { setNote(''); setDialogError(''); setDeciding({ row, decision }); };
  return (
    <>
      <div className="section-toolbar">
        <p className="muted">Prices found by the online search are shared with every signed-in user. Check each quote against its source page before approving. Estimates have no source, so they cannot be approved.</p>
        <label className="field filter-field"><span className="sr-only">Show</span><select value={filter} onChange={(e) => { setNotice(''); setFilter(e.target.value as ReviewFilter); }}>{FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      {notice && <div className="notice" role="status"><Info size={17} aria-hidden="true" /><span>{notice}</span></div>}
      {error && <div className="error-summary" role="alert"><div><strong>{error}</strong><div><button className="link-button" onClick={() => void load()}>Try again</button></div></div></div>}
      {!error && rows === null && <p className="muted" role="status">Loading prices…</p>}
      {rows && rows.length === 0 && <div className="empty-state"><p>{filter === 'pending' ? 'Nothing is waiting for review.' : 'No prices match this filter.'}</p></div>}
      {rows && rows.length > 0 && (
        <ul className="review-list">{rows.map((p) => (
          <li key={p.id} className="card review-card">
            <div className="review-head">
              <div>
                <h3>{p.material.replace(/-/g, ' ')} <span className="muted">per {p.unit}</span></h3>
                <p className="muted small">{getCountry(p.country)?.name ?? p.country} · observed {when(p.observedAt)}</p>
              </div>
              <div className="review-price">
                <strong className="num">{money(p.rate, p.currency)}</strong>
                {p.low !== null && p.high !== null && <span className="muted small">range {money(p.low, p.currency)} to {money(p.high, p.currency)}</span>}
              </div>
            </div>
            <div className="badge-row">
              <span className={`badge ${p.basis === 'web' ? 'basis' : 'warning'}`}>{p.basis === 'web' ? 'Found on a web page' : 'AI estimate, no source'}</span>
              {p.confidence && <span className="badge neutral">{p.confidence} confidence</span>}
              {p.decision === 'approved' && <span className="badge reviewed">Approved</span>}
              {p.decision === 'rejected' && <span className="badge error">Rejected</span>}
            </div>
            {p.evidence.length > 0 && <ul className="evidence-list">{p.evidence.map((e) => {
              const href = httpsHref(e.url);
              return <li key={e.url}>{href ? <a href={href} target="_blank" rel="noopener noreferrer">{e.host || e.url}<span className="sr-only"> (opens in a new tab)</span></a> : <span>{e.host || 'unsafe link not shown'}</span>}
                <blockquote>“{e.evidence}”</blockquote><span className="muted small">{money(e.price, p.currency)} per {e.unit}</span></li>;
            })}</ul>}
            {p.decision && <p className="muted small">{p.decision === 'approved' ? 'Approved' : 'Rejected'} by {p.reviewer || 'a deleted account'}{p.reviewedAt ? ` on ${when(p.reviewedAt)}` : ''}{p.note ? `: ${p.note}` : '.'}</p>}
            {!p.decision && (
              <div className="row-actions">
                <button type="button" className="button secondary" disabled={busy || p.basis !== 'web' || p.evidence.length === 0} onClick={() => open(p, 'approved')} aria-label={`Approve ${p.material.replace(/-/g, ' ')} in ${getCountry(p.country)?.name ?? p.country}`}>Approve</button>
                <button type="button" className="button secondary" disabled={busy} onClick={() => open(p, 'rejected')} aria-label={`Reject ${p.material.replace(/-/g, ' ')} in ${getCountry(p.country)?.name ?? p.country}`}>Reject</button>
              </div>
            )}
          </li>
        ))}</ul>
      )}
      {rows && rows.length > 0 && <div className="table-foot"><span className="muted small">Showing {rows.length} of {total}</span>{rows.length < total && <button className="button secondary" onClick={() => void more()} disabled={busy}>Show more</button>}</div>}
      {deciding && (
        <ConfirmDialog tone={deciding.decision === 'approved' ? 'primary' : 'danger'} title={deciding.decision === 'approved' ? 'Approve this price?' : 'Reject this price?'} confirmLabel={deciding.decision === 'approved' ? 'Approve' : 'Reject price'} busy={busy} error={dialogError} onConfirm={() => void confirm()} onCancel={() => setDeciding(null)}>
          <p>{deciding.decision === 'approved' ? 'This records that you compared the quote with its source page. It does not make the price a supplier quote.' : 'The price is hidden from everyone. If the server finds it again later, it comes back for a new review.'}</p>
          <div className="field"><label className="field-label" htmlFor="review-note">{deciding.decision === 'approved' ? 'Note (optional)' : 'Reason (required)'}</label>
            <input id="review-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} autoComplete="off" /></div>
        </ConfirmDialog>
      )}
    </>
  );
}
