// Admin page: who has an account, whether their email is verified, and who else is an admin.
// Other people's projects are deliberately not shown. The database refuses every call from a non-admin.
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Info, Search } from 'lucide-react';
import type { AdminOverview, AdminService, AdminUser } from '../lib/admin';
import type { AuthApi, SessionUser } from '../lib/auth';
import type { AdminSection } from '../lib/routes';
import { AdminAudit } from './AdminAudit';
import { AdminPrices } from './AdminPrices';
import { AdminSources } from './AdminSources';
import { ConfirmDialog } from './ConfirmDialog';
import { TopBar } from './TopBar';

interface Props { admin: AdminService; auth: AuthApi; user: SessionUser; section: AdminSection; onSection: (section: AdminSection) => void; onHome: () => void; onSignOut: () => void }
const TABS: Array<[AdminSection, string]> = [['users', 'People and access'], ['sources', 'Retailer sources'], ['prices', 'Price review'], ['audit', 'Audit trail']];
const HEADINGS: Record<AdminSection, [string, string]> = {
  users: ['People and access', 'See who has an account and choose who can manage it. Projects stay private to the person who made them.'],
  sources: ['Retailer sources', 'The directory of stores and merchants shown to visitors. Keep each source accurate and say honestly whether a connection exists.'],
  prices: ['Price review', 'Check prices found by the online search before they stay in the shared list.'],
  audit: ['Audit trail', 'Who changed admin access, retailer sources or price reviews, newest first. Entries cannot be edited or removed.'],
};
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString([], { dateStyle: 'medium' }) : 'Never');
const label = (u: AdminUser) => u.name || u.email;

export function AdminScreen({ admin, auth, user, section, onSection, onHome, onSignOut }: Props) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [total, setTotal] = useState(0);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState<AdminUser | null>(null);
  const [changeError, setChangeError] = useState('');
  const request = useRef(0);

  const load = useCallback(async () => {
    const mine = ++request.current;
    setError(''); setUsers(null);
    try {
      const [numbers, page] = await Promise.all([admin.overview(), admin.listUsers(search, 0)]);
      if (mine !== request.current) return; // a newer search has replaced this one
      setOverview(numbers); setUsers(page.users); setTotal(page.total);
    } catch (e) { if (mine === request.current) setError((e as Error).message); }
  }, [admin, search]);
  useEffect(() => { if (section === 'users') void load(); }, [load, section]);

  const more = async () => {
    const mine = request.current;
    setBusy(true); setError('');
    try {
      const page = await admin.listUsers(search, users?.length ?? 0);
      if (mine !== request.current) return;
      setUsers((cur) => { const known = new Set((cur ?? []).map((u) => u.id)); return [...(cur ?? []), ...page.users.filter((u) => !known.has(u.id))]; });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const resend = async (u: AdminUser) => {
    setBusy(true); setNotice('');
    try { const result = await auth.resendVerification(u.email); setNotice(result.ok ? `A new verification email was requested for ${u.email}.` : result.message); }
    catch { setNotice('Cannot reach the server. Check your connection and try again.'); } finally { setBusy(false); }
  };
  const confirmChange = async () => {
    if (!change) return;
    setBusy(true); setChangeError('');
    try {
      await admin.setAdmin(change.id, !change.admin);
      setNotice(change.admin ? `${label(change)} is now a normal user.` : `${label(change)} is now an admin.`);
      setChange(null); await load();
    } catch (e) { setChangeError((e as Error).message); } finally { setBusy(false); }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); setNotice(''); if (typed.trim() === search) void load(); else setSearch(typed.trim()); };

  const figures: Array<[string, number]> = overview ? [['Accounts', overview.users], ['Verified emails', overview.verified], ['Admins', overview.admins], ['Projects', overview.projects], ['Saved estimates', overview.estimates]] : [];
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to main content</a>
      <TopBar user={user} onSignOut={onSignOut} onHome={onHome} />
      <main id="main" className="projects-main" tabIndex={-1}>
        <div className="page-heading">
          <div><h1>{HEADINGS[section][0]}</h1><p className="muted">{HEADINGS[section][1]}</p></div>
          <button className="button secondary" onClick={onHome}><ArrowLeft size={16} aria-hidden="true" />My projects</button>
        </div>
        <nav className="tab-strip" aria-label="Admin sections">
          {TABS.map(([id, label]) => <button key={id} type="button" aria-current={section === id ? 'page' : undefined} onClick={() => onSection(id)}>{label}</button>)}
        </nav>
        {section === 'sources' && <AdminSources admin={admin} />}
        {section === 'prices' && <AdminPrices admin={admin} />}
        {section === 'audit' && <AdminAudit admin={admin} />}
        {section === 'users' && <>
        {overview && <dl className="figures">{figures.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value.toLocaleString()}</dd></div>)}</dl>}
        <form className="project-tools" role="search" onSubmit={submit}>
          <label className="search-box"><Search size={16} aria-hidden="true" /><span className="sr-only">Search people by name or email</span><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search by name or email" maxLength={120} /></label>
          <button className="button secondary" type="submit">Search</button>
        </form>
        {notice && <div className="notice" role="status"><Info size={17} aria-hidden="true" /><span>{notice}</span></div>}
        {error && <div className="error-summary" role="alert"><div><strong>{error}</strong><div><button className="link-button" onClick={() => void load()}>Try again</button></div></div></div>}
        {!error && users === null && <p className="muted" role="status">Loading people…</p>}
        {users && users.length === 0 && <div className="empty-state"><p>No one matches “{search}”.</p></div>}
        {users && users.length > 0 && (
          <section className="card wide-card">
            <div className="price-table-wrap flush">
              <table className="materials-table people-table">
                <caption className="sr-only">Accounts</caption>
                <thead><tr><th scope="col">Person</th><th scope="col">Email status</th><th scope="col">Role</th><th scope="col" className="num">Projects</th><th scope="col">Joined</th><th scope="col">Last signed in</th><th scope="col">Actions</th></tr></thead>
                <tbody>{users.map((u) => (
                  <tr key={u.id}>
                    <td data-label="Person"><strong>{label(u)}</strong>{u.name && <span>{u.email}</span>}</td>
                    <td data-label="Email status"><span className={`badge ${u.verified ? 'reviewed' : 'warning'}`}>{u.verified ? 'Verified' : 'Not verified yet'}</span></td>
                    <td data-label="Role">{u.admin ? 'Admin' : 'User'}</td>
                    <td data-label="Projects" className="num">{u.projects}</td>
                    <td data-label="Joined">{day(u.joinedAt)}</td>
                    <td data-label="Last signed in">{day(u.lastSeenAt)}</td>
                    <td data-label="Actions">
                      {u.id === user.id ? <span>This is you</span>
                        : u.verified || u.admin ? <button className="button secondary" disabled={busy} onClick={() => { setChangeError(''); setChange(u); }} aria-label={`${u.admin ? 'Remove admin access from' : 'Make admin:'} ${label(u)}`}>{u.admin ? 'Remove admin' : 'Make admin'}</button>
                        : <button className="button secondary" disabled={busy} onClick={() => void resend(u)} aria-label={`Resend verification email to ${label(u)}`}>Resend email</button>}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="table-foot"><span className="muted small">Showing {users.length} of {total}</span>{users.length < total && <button className="button secondary" onClick={() => void more()} disabled={busy}>Show more</button>}</div>
          </section>
        )}
        </>}
      </main>
      {change && (
        <ConfirmDialog tone={change.admin ? 'danger' : 'primary'} title={change.admin ? `Remove admin access from ${label(change)}?` : `Make ${label(change)} an admin?`} confirmLabel={change.admin ? 'Remove admin' : 'Make admin'} busy={busy} error={changeError} onConfirm={() => void confirmChange()} onCancel={() => setChange(null)}>
          <p>{change.admin ? 'They keep their own account and projects, but can no longer open this page.' : 'They will be able to see everyone’s name and email, and add or remove other admins. They will not see other people’s projects.'}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
