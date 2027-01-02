// Admin: the retailer source directory. Each source records who it is, where it serves, how its prices may be read
// and whether a real connection exists. Listing a source never means it is a partner or a price feed.
import { useCallback, useEffect, useState } from 'react';
import { Info, Plus } from 'lucide-react';
import { countriesByRegion, getCountry } from '../estimator/countries';
import type { AccessMethod, AdminService, ConnectionStatus, SourceInput, SourceRow, StorageRights } from '../lib/admin';
import { ConfirmDialog } from './ConfirmDialog';
import { Field } from './SettingsShared';
const ACCESS: Record<AccessMethod, string> = { 'public-pages': 'Public product pages', 'authorized-feed': 'Authorized feed', 'authorized-api': 'Authorized API', 'manual-only': 'Manual entry only' };
const RIGHTS: Record<StorageRights, string> = { unknown: 'Not yet checked', permitted: 'Storing prices is permitted', restricted: 'Do not store prices' };
const STATUS: Record<ConnectionStatus, string> = { 'directory-only': 'Directory only', pending: 'Connection pending', connected: 'Connected', blocked: 'Access blocked' };
const blank: SourceInput = { name: '', monogram: '', country: 'GH', domain: '', url: 'https://', note: '', serviceRegions: '', categories: '', accessMethod: 'public-pages', storageRights: 'unknown', freshnessDays: 60, connectionStatus: 'directory-only' };
const asInput = (s: SourceRow): SourceInput => ({ id: s.id, name: s.name, monogram: s.monogram, country: s.country, domain: s.domain, url: s.url, note: s.note, serviceRegions: s.serviceRegions, categories: s.categories, accessMethod: s.accessMethod, storageRights: s.storageRights, freshnessDays: s.freshnessDays, connectionStatus: s.connectionStatus });
function Select<T extends string>({ id, label, value, options, onChange, hint }: { id: string; label: string; value: T; options: Record<T, string>; onChange: (v: T) => void; hint?: string }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} aria-describedby={hint ? `${id}-hint` : undefined}>{(Object.keys(options) as T[]).map((k) => <option key={k} value={k}>{options[k]}</option>)}</select>
      {hint && <span id={`${id}-hint`} className="field-hint">{hint}</span>}
    </div>
  );
}
export function AdminSources({ admin }: { admin: AdminService }) {
  const [rows, setRows] = useState<SourceRow[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<SourceInput | null>(null);
  const [formError, setFormError] = useState('');
  const load = useCallback(async () => { setError(''); try { setRows(await admin.listSources()); } catch (e) { setError((e as Error).message); } }, [admin]);
  useEffect(() => { void load(); }, [load]);
  const set = <K extends keyof SourceInput>(key: K) => (value: SourceInput[K]) => setEditing((cur) => (cur ? { ...cur, [key]: value } : cur));
  const save = async () => {
    if (!editing) return;
    const s = { ...editing, name: editing.name.trim(), monogram: editing.monogram.trim(), domain: editing.domain.trim().toLowerCase(), url: editing.url.trim() };
    if (!s.name || !s.monogram || !s.domain || !s.url) { setFormError('Fill in the name, short mark, website and link.'); return; }
    if (!Number.isInteger(s.freshnessDays) || s.freshnessDays < 1 || s.freshnessDays > 365) { setFormError('Freshness must be a whole number of days from 1 to 365.'); return; }
    setBusy(true); setFormError('');
    try { await admin.saveSource(s); setNotice(`${s.name} was ${s.id ? 'updated' : 'added'}.`); setEditing(null); await load(); }
    catch (e) { setFormError((e as Error).message); } finally { setBusy(false); }
  };
  const toggle = async (s: SourceRow) => {
    setBusy(true); setNotice(''); setError('');
    try { await admin.setSourceActive(s.id, !s.active); setNotice(`${s.name} is now ${s.active ? 'hidden from' : 'shown on'} the public directory.`); await load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="section-toolbar">
        <p className="muted">These sources appear on the public landing page. A source is a place to research prices. It is not a partner, and it is not a price feed unless its status says Connected.</p>
        <button type="button" className="button primary" onClick={() => { setFormError(''); setEditing({ ...blank }); }}><Plus size={16} aria-hidden="true" />Add source</button>
      </div>
      {notice && <div className="notice" role="status"><Info size={17} aria-hidden="true" /><span>{notice}</span></div>}
      {error && <div className="error-summary" role="alert"><div><strong>{error}</strong><div><button className="link-button" onClick={() => void load()}>Try again</button></div></div></div>}
      {!error && rows === null && <p className="muted" role="status">Loading sources…</p>}
      {rows && rows.length === 0 && <div className="empty-state"><p>No sources yet. Add the first one.</p></div>}
      {rows && rows.length > 0 && (
        <section className="card wide-card">
          <div className="price-table-wrap flush">
            <table className="materials-table people-table">
              <caption className="sr-only">Retailer sources</caption>
              <thead><tr><th scope="col">Source</th><th scope="col">Country</th><th scope="col">Access</th><th scope="col">Price storage</th><th scope="col">Status</th><th scope="col">Public</th><th scope="col">Actions</th></tr></thead>
              <tbody>{rows.map((s) => (
                <tr key={s.id}>
                  <td data-label="Source"><strong>{s.name}</strong><span>{s.domain}</span></td>
                  <td data-label="Country">{getCountry(s.country)?.name ?? s.country}</td>
                  <td data-label="Access">{ACCESS[s.accessMethod]}</td>
                  <td data-label="Price storage">{RIGHTS[s.storageRights]}</td>
                  <td data-label="Status"><span className={`badge ${s.connectionStatus === 'connected' ? 'reviewed' : s.connectionStatus === 'blocked' ? 'error' : 'neutral'}`}>{STATUS[s.connectionStatus]}</span></td>
                  <td data-label="Public"><span className={`badge ${s.active ? 'reviewed' : 'warning'}`}>{s.active ? 'Shown' : 'Hidden'}</span></td>
                  <td data-label="Actions">
                    <div className="row-actions">
                      <button type="button" className="button secondary" disabled={busy} onClick={() => { setFormError(''); setEditing(asInput(s)); }} aria-label={`Edit ${s.name}`}>Edit</button>
                      <button type="button" className="button secondary" disabled={busy} onClick={() => void toggle(s)} aria-label={`${s.active ? 'Hide' : 'Show'} ${s.name}`}>{s.active ? 'Hide' : 'Show'}</button>
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
      {editing && (
        <ConfirmDialog tone="primary" title={editing.id ? `Edit ${editing.name || 'source'}` : 'Add a retailer source'} confirmLabel="Save source" busy={busy} error={formError} onConfirm={() => void save()} onCancel={() => setEditing(null)}>
          <div className="dialog-form">
            <Field id="src-name" label="Name" value={editing.name} onChange={set('name')} maxLength={120} />
            <div className="form-grid">
              <Field id="src-mono" label="Short mark" value={editing.monogram} onChange={set('monogram')} maxLength={4} hint="Up to 4 letters, for the card badge." />
              <div className="field">
                <label className="field-label" htmlFor="src-country">Country or territory</label>
                <select id="src-country" value={editing.country} onChange={(e) => set('country')(e.target.value)}>
                  {countriesByRegion().map((g) => <optgroup key={g.region} label={g.region}>{g.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>)}
                </select>
              </div>
            </div>
            <Field id="src-domain" label="Official website name" value={editing.domain} onChange={set('domain')} maxLength={120} hint="Only the name, for example example.com." />
            <Field id="src-url" label="Link shown on the landing page" type="url" value={editing.url} onChange={set('url')} maxLength={300} hint="Must start with https:// and be on the website above." />
            <Field id="src-note" label="Note for visitors" optional value={editing.note} onChange={set('note')} maxLength={300} />
            <div className="form-grid">
              <Field id="src-regions" label="Service area" optional value={editing.serviceRegions} onChange={set('serviceRegions')} maxLength={160} />
              <Field id="src-cats" label="Product categories" optional value={editing.categories} onChange={set('categories')} maxLength={160} />
            </div>
            <div className="form-grid">
              <Select id="src-access" label="How prices are read" value={editing.accessMethod} options={ACCESS} onChange={set('accessMethod')} />
              <Select id="src-rights" label="May prices be stored?" value={editing.storageRights} options={RIGHTS} onChange={set('storageRights')} />
            </div>
            <div className="form-grid">
              <Field id="src-fresh" label="Price freshness (days)" type="text" inputMode="numeric" value={String(editing.freshnessDays)} onChange={(v) => set('freshnessDays')(Number(v.replace(/\D/g, '')) || 0)} maxLength={3} />
              <Select id="src-status" label="Connection" value={editing.connectionStatus} options={STATUS} onChange={set('connectionStatus')} hint="Choose Connected only when an authorized feed or API is really in use." />
            </div>
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
