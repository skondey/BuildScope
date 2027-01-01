// "My projects": search, filter, create, resume and delete. Totals are never shown without a saved revision.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FolderPlus, Search, Trash2 } from 'lucide-react';
import type { SessionUser } from '../lib/auth';
import type { ProjectStatus, ProjectSummary, Repository } from '../lib/repository';
import { ConfirmDialog } from './ConfirmDialog';
import { Landscape } from './Landscape';
import { TopBar } from './TopBar';

const STATUS_LABEL: Record<ProjectStatus, string> = { draft: 'Draft', 'needs-review': 'Needs review', ready: 'Ready to estimate' };
const STATUS_TONE: Record<ProjectStatus, string> = { draft: 'neutral', 'needs-review': 'warning', ready: 'reviewed' };
const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

interface Props { repo: Repository; user: SessionUser; onOpen: (id: string) => void; onCreate: () => Promise<void>; onSignOut: () => void; onAdmin?: () => void }

export function ProjectsScreen({ repo, user, onOpen, onCreate, onSignOut, onAdmin }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | ProjectStatus>('all');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [toDelete, setToDelete] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const load = useCallback(async () => {
    setError(''); setProjects(null);
    try { setProjects(await repo.listProjects()); } catch (e) { setError((e as Error).message || 'We could not load your projects.'); }
  }, [repo]);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => (projects ?? []).filter((p) => (filter === 'all' || p.status === filter) && p.name.toLowerCase().includes(query.trim().toLowerCase())), [projects, filter, query]);
  const first = user.name.split(' ')[0];

  const create = async () => {
    setCreating(true); setCreateError('');
    try { await onCreate(); } catch (e) { setCreateError((e as Error).message); } finally { setCreating(false); }
  };
  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true); setDeleteError('');
    try { await repo.deleteProject(toDelete.id); setProjects((list) => (list ?? []).filter((p) => p.id !== toDelete.id)); setToDelete(null); }
    catch (e) { setDeleteError((e as Error).message); } finally { setDeleting(false); }
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to main content</a>
      <TopBar user={user} onSignOut={onSignOut} onAdmin={onAdmin} />
      <main id="main" className="projects-main" tabIndex={-1}>
        <div className="welcome">
          <Landscape view="wide" className="welcome-scene" />
          <div className="welcome-copy"><h1>Hello, {first}</h1><p>Pick up an estimate or start a new one.</p>
          <button className="button primary" onClick={create} disabled={creating}><FolderPlus size={16} aria-hidden="true" />{creating ? 'Creating…' : 'New project'}</button></div>
        </div>
        {createError && <p className="field-error" role="alert">{createError} <button className="link-button" onClick={create}>Try again</button></p>}
        <div className="project-tools">
          <label className="search-box"><Search size={16} aria-hidden="true" /><span className="sr-only">Search projects by name</span><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects" maxLength={120} /></label>
          <label className="field filter-field"><span className="sr-only">Filter by status</span><select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="all">All statuses</option>{(Object.keys(STATUS_LABEL) as ProjectStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>
        </div>
        {error && <div className="error-summary" role="alert"><div><strong>{error}</strong><div><button className="link-button" onClick={load}>Retry</button></div></div></div>}
        {!error && projects === null && <ul className="project-grid" aria-busy="true" aria-label="Loading projects">{[0, 1, 2].map((i) => <li key={i} className="project-card skeleton" aria-hidden="true" />)}</ul>}
        {!error && projects !== null && projects.length === 0 && (
          <div className="empty-state"><FolderPlus size={28} aria-hidden="true" /><h2>Create your first project</h2><p>A project holds your drawings, quantities, prices and saved revisions. It stays private to you.</p><button className="button primary" onClick={create} disabled={creating}>Create a project</button></div>
        )}
        {!error && projects !== null && projects.length > 0 && shown.length === 0 && <div className="empty-state"><p>No projects match your search or filter.</p><button className="link-button" onClick={() => { setQuery(''); setFilter('all'); }}>Clear search and filter</button></div>}
        {shown.length > 0 && (
          <ul className="project-grid">
            {shown.map((p) => (
              <li key={p.id} className="project-card">
                <div className="project-card-head"><h2>{p.name}</h2><span className={`badge ${STATUS_TONE[p.status]}`}>{STATUS_LABEL[p.status]}</span></div>
                <p className="muted small">{[p.country, p.buildingUse, p.floorArea ? `${p.floorArea} m²` : ''].filter(Boolean).join(' · ') || 'Details not added yet'}</p>
                <p className="muted small">{p.revisions > 0 ? `${p.revisions} saved revision${p.revisions === 1 ? '' : 's'}` : 'No estimate saved yet'} · Updated {when(p.updatedAt)}</p>
                <div className="project-card-actions">
                  <button className="button primary" onClick={() => onOpen(p.id)} aria-label={`Continue project ${p.name}`}>Continue project</button>
                  <button className="icon-button" onClick={() => { setDeleteError(''); setToDelete(p); }} aria-label={`Delete project ${p.name}`}><Trash2 size={18} aria-hidden="true" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
      {toDelete && (
        <ConfirmDialog title={`Delete “${toDelete.name}”?`} confirmLabel="Delete project" busy={deleting} error={deleteError} onConfirm={remove} onCancel={() => setToDelete(null)}>
          <p>This permanently deletes the project, its uploaded drawings, and {toDelete.revisions} saved revision{toDelete.revisions === 1 ? '' : 's'}. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
