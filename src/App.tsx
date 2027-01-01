// Application root: session gate, durable project URLs, and screen selection.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminScreen } from './components/AdminScreen';
import { AuthScreen } from './components/AuthScreen';
import { ConfigError } from './components/ConfigError';
import { Logo } from './components/Logo';
import { ProjectsScreen } from './components/ProjectsScreen';
import { AdminService, createDemoAdmin, createSupabaseAdmin } from './lib/admin';
import { createDemoAi, createSupabaseAi } from './lib/ai';
import { createDemoAuth, createSupabaseAuth, readLinkError, SessionState } from './lib/auth';
import { config } from './lib/supabase';
import { createMemoryRepository } from './lib/memoryRepository';
import { LoadedProject, Repository } from './lib/repository';
import { createSupabaseRepository } from './lib/supabaseRepository';
import { blankProject, initialSettings } from './estimator/project';
import { Workspace } from './Workspace';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const projectIdFromPath = (path: string) => { const m = /^\/projects\/([^/]+)\/?$/.exec(path); return m && UUID.test(m[1]) ? m[1] : null; };
const isAdminPath = (path: string) => /^\/admin\/?$/.test(path);

const services = config.mode === 'supabase' ? { auth: createSupabaseAuth(), repo: createSupabaseRepository(), ai: createSupabaseAi(), admin: createSupabaseAdmin() } : config.mode === 'demo' ? { auth: createDemoAuth(), repo: createMemoryRepository(), ai: createDemoAi(), admin: createDemoAdmin() } : null;

function Splash({ text }: { text: string }) {
  return <div className="splash" role="status"><Logo size={48} /><p className="muted">{text}</p></div>;
}

function ProjectLoader({ repo, id, children, onBack }: { repo: Repository; id: string; children: (loaded: LoadedProject) => React.ReactNode; onBack: () => void }) {
  const [loaded, setLoaded] = useState<LoadedProject | null>(null);
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null);
  const load = useCallback(() => { setError(null); setLoaded(null); repo.loadProject(id).then(setLoaded).catch((e: Error & { retryable?: boolean }) => setError({ message: e.message, retryable: e.retryable !== false })); }, [repo, id]);
  useEffect(() => { load(); }, [load]);
  if (loaded) return <>{children(loaded)}</>;
  if (!error) return <Splash text="Opening your project…" />;
  return (
    <div className="splash"><Logo size={48} /><p role="alert">{error.message}</p>
      <div className="inline-actions">{error.retryable && <button className="button primary" onClick={load}>Retry</button>}<button className="button secondary" onClick={onBack}>Back to my projects</button></div></div>
  );
}

export default function App() {
  if (!services) return <ConfigError reason={config.mode === 'unconfigured' ? config.reason : ''} />;
  return <Authenticated auth={services.auth} repo={services.repo} ai={services.ai} admin={services.admin} />;
}

function Authenticated({ auth, repo, ai, admin }: { auth: NonNullable<typeof services>['auth']; repo: Repository; ai: NonNullable<typeof services>['ai']; admin: AdminService }) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' });
  const [projectId, setProjectId] = useState<string | null>(() => projectIdFromPath(window.location.pathname));
  const [adminPage, setAdminPage] = useState(() => isAdminPath(window.location.pathname));
  const [adminUserId, setAdminUserId] = useState<string | null>(null); // the user id confirmed as admin
  const [linkError] = useState(() => readLinkError(window.location));
  const [recoveryDone, setRecoveryDone] = useState(false);

  useEffect(() => auth.subscribe(setSession), [auth]);
  useEffect(() => { if (linkError) window.history.replaceState(null, '', window.location.pathname); }, [linkError]);
  useEffect(() => { const onPop = () => { setProjectId(projectIdFromPath(window.location.pathname)); setAdminPage(isAdminPath(window.location.pathname)); }; window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop); }, []);

  const open = useCallback((id: string | null) => { window.history.pushState(null, '', id ? `/projects/${id}` : '/'); setProjectId(id); setAdminPage(false); }, []);
  const openAdmin = useCallback(() => { window.history.pushState(null, '', '/admin'); setProjectId(null); setAdminPage(true); }, []);
  const userId = session.status === 'signed-in' ? session.user.id : null;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // A failed check (offline, or the admin migration not applied yet) simply means no admin page.
    admin.isAdmin().then((yes) => { if (!cancelled) setAdminUserId(yes ? userId : null); }).catch(() => { if (!cancelled) setAdminUserId(null); });
    return () => { cancelled = true; };
  }, [admin, userId]);
  useEffect(() => { if (session.status === 'signed-out' && session.reason === 'signed-out') open(null); }, [session, open]);
  const signOut = useCallback(() => { void auth.api.signOut(); }, [auth]);

  const createProject = useCallback(async () => {
    const draft = { project: { ...blankProject(), name: 'Untitled project', currency: 'USD' as const }, documents: [], quantities: [], settings: initialSettings() };
    const created = await repo.createProject(draft);
    open(created.id);
  }, [repo, open]);

  if (session.status === 'loading') return <Splash text="Checking your session…" />;
  if (session.status === 'recovery' && !recoveryDone) return <AuthScreen auth={auth.api} recovery onRecoveryDone={() => setRecoveryDone(true)} />;
  if (session.status === 'signed-out') {
    const notice = session.reason === 'expired' ? 'Your session expired. Log in again to continue. Anything already saved is safe.' : linkError ?? undefined;
    return <AuthScreen auth={auth.api} notice={notice} demo={config.mode === 'demo'} />;
  }
  const user = session.user;
  const isAdmin = userId !== null && adminUserId === userId;
  if (adminPage && isAdmin) return <AdminScreen admin={admin} auth={auth.api} user={user} onHome={() => open(null)} onSignOut={signOut} />;
  if (projectId) {
    return (
      <ProjectLoader key={`${userId ?? 'r'}:${projectId}`} repo={repo} id={projectId} onBack={() => open(null)}>
        {(loaded) => <Workspace repo={repo} ai={ai} user={user} initial={loaded} onBack={() => open(null)} onSignOut={signOut} />}
      </ProjectLoader>
    );
  }
  return <ProjectsScreen key={userId ?? 'recovery'} repo={repo} user={user} onOpen={open} onCreate={createProject} onSignOut={signOut} onAdmin={isAdmin ? openAdmin : undefined} />;
}
