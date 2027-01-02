// Application root: session gate, durable URLs (landing, log in, projects, settings, admin), and screen selection.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccountChrome } from './components/AccountChrome';
import { AdminScreen } from './components/AdminScreen';
import { AuthScreen } from './components/AuthScreen';
import { ConfigError } from './components/ConfigError';
import { Landing, storedStartCountry, storedStartPlace } from './components/Landing';
import { Logo } from './components/Logo';
import { ProjectsScreen } from './components/ProjectsScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { AccountService, createDemoAccount, createSupabaseAccount, emptyProfile } from './lib/account';
import { AdminService, createDemoAdmin, createSupabaseAdmin } from './lib/admin';
import { createDemoAi, createSupabaseAi } from './lib/ai';
import { createDemoAuth, createSupabaseAuth, readLinkError, SessionState } from './lib/auth';
import { config } from './lib/supabase';
import { createMemoryRepository } from './lib/memoryRepository';
import { LoadedProject, Repository } from './lib/repository';
import { parseRoute, Route, routePath } from './lib/routes';
import { supportEmail } from './lib/support';
import { createDemoSources, createSupabaseSources, SourcesService } from './lib/sources';
import { createSupabaseRepository } from './lib/supabaseRepository';
import { getCountry } from './estimator/countries';
import { blankProject, initialSettings } from './estimator/project';
import { START_COUNTRY_KEY, START_PLACE_KEY } from './landing/retailers';
import { Workspace } from './Workspace';
const services = config.mode === 'supabase'
  ? { auth: createSupabaseAuth(), repo: createSupabaseRepository(), ai: createSupabaseAi(), admin: createSupabaseAdmin(), account: createSupabaseAccount(), sources: createSupabaseSources() }
  : config.mode === 'demo' ? { auth: createDemoAuth(), repo: createMemoryRepository(), ai: createDemoAi(), admin: createDemoAdmin(), account: createDemoAccount(), sources: createDemoSources() } : null;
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
  return <Authenticated auth={services.auth} repo={services.repo} ai={services.ai} admin={services.admin} account={services.account} sources={services.sources} />;
}
function Authenticated({ auth, repo, ai, admin, account, sources }: { auth: NonNullable<typeof services>['auth']; repo: Repository; ai: NonNullable<typeof services>['ai']; admin: AdminService; account: AccountService; sources: SourcesService }) {
  const [session, setSession] = useState<SessionState>({ status: 'loading' });
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.pathname));
  const [adminCheck, setAdminCheck] = useState<{ userId: string; isAdmin: boolean } | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarTick, setAvatarTick] = useState(0);
  const [linkError] = useState(() => readLinkError(window.location));
  const [recoveryDone, setRecoveryDone] = useState(false);
  useEffect(() => auth.subscribe(setSession), [auth]);
  useEffect(() => { if (linkError) window.history.replaceState(null, '', window.location.pathname); }, [linkError]);
  useEffect(() => { const onPop = () => setRoute(parseRoute(window.location.pathname)); window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop); }, []);
  const navigate = useCallback((path: string, replace = false) => {
    const next = parseRoute(path);
    window.history[replace ? 'replaceState' : 'pushState'](null, '', routePath(next));
    setRoute(next);
    window.scrollTo?.(0, 0);
  }, []);
  const userId = session.status === 'signed-in' ? session.user.id : null;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // A failed check (offline, or the admin migration not applied yet) simply means no admin page.
    admin.isAdmin().then((yes) => { if (!cancelled) setAdminCheck({ userId, isAdmin: yes }); }).catch(() => { if (!cancelled) setAdminCheck({ userId, isAdmin: false }); });
    return () => { cancelled = true; };
  }, [admin, userId]);
  useEffect(() => {
    if (!userId) { setAvatarUrl(null); return; }
    let cancelled = false;
    let url: string | null = null;
    account.loadProfile().then((p) => account.loadAvatar(p.avatarPath)).then((u) => { url = u; if (!cancelled) setAvatarUrl(u); else if (u) URL.revokeObjectURL(u); }).catch(() => { if (!cancelled) setAvatarUrl(null); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [account, userId, avatarTick]);
  useEffect(() => { if (session.status === 'signed-out' && session.reason === 'signed-out') navigate('/', true); }, [session, navigate]);
  // Signed in on the log-in or sign-up page: continue to the projects list.
  useEffect(() => { if (session.status === 'signed-in' && (route.name === 'login' || route.name === 'signup')) navigate('/projects', true); }, [session.status, route.name, navigate]);
  const isAdmin = userId !== null && adminCheck?.userId === userId && adminCheck.isAdmin;
  const adminKnown = userId !== null && adminCheck?.userId === userId;
  useEffect(() => { if (route.name === 'admin' && adminKnown && !isAdmin) navigate('/projects', true); }, [route.name, adminKnown, isAdmin, navigate]);
  const signOut = useCallback(() => { void auth.api.signOut(); }, [auth]);
  const chrome = useMemo(() => ({ avatarUrl, onAccount: () => navigate('/settings/profile') }), [avatarUrl, navigate]);
  const createProject = useCallback(async () => {
    // Defaults for a NEW project only: the country picked on the landing page, and the saved currency and unit preferences.
    const profile = await account.loadProfile().catch(() => emptyProfile);
    const country = getCountry(storedStartCountry())?.code ?? '';
    const region = storedStartPlace().trim();
    const currency = profile.defaultCurrency || getCountry(country)?.currency || 'USD';
    const project = { ...blankProject(), name: 'Untitled project', country, region, currency, units: profile.defaultUnits };
    const created = await repo.createProject({ project, documents: [], quantities: [], settings: initialSettings() });
    try { sessionStorage.removeItem(START_COUNTRY_KEY); sessionStorage.removeItem(START_PLACE_KEY); } catch { /* storage unavailable */ }
    navigate(`/projects/${created.id}`);
  }, [repo, account, navigate]);
  if (session.status === 'loading') return <Splash text="Checking your session…" />;
  if (session.status === 'recovery' && !recoveryDone) return <AuthScreen auth={auth.api} recovery onRecoveryDone={() => setRecoveryDone(true)} />;
  if (session.status === 'signed-out') {
    const demo = config.mode === 'demo';
    if (linkError) return <AuthScreen auth={auth.api} notice={linkError} demo={demo} onHome={() => navigate('/')} />;
    if (route.name === 'landing') return <Landing user={null} avatarUrl={null} navigate={navigate} supportEmail={supportEmail} sources={sources} />;
    // A private address shows the log-in form and, after logging in, the same address opens.
    const notice = session.reason === 'expired' ? 'Your session expired. Log in again to continue. Anything already saved is safe.' : undefined;
    return <AuthScreen key={route.name} auth={auth.api} notice={notice} demo={demo} initialView={route.name === 'signup' ? 'signup' : 'login'} onHome={() => navigate('/')} />;
  }
  const user = session.user;
  const current: Route = route.name === 'login' || route.name === 'signup' ? { name: 'projects' } : route;
  const toProjects = () => navigate('/projects');
  const toAdmin = isAdmin ? () => navigate('/admin/users') : undefined;
  let screen: React.ReactNode;
  if (current.name === 'landing') screen = <Landing user={user} avatarUrl={avatarUrl} navigate={navigate} supportEmail={supportEmail} sources={sources} />;
  else if (current.name === 'settings') screen = <SettingsScreen account={account} user={user} avatarUrl={avatarUrl} section={current.section} onSection={(s) => navigate(`/settings/${s}`)} onAvatarChanged={() => setAvatarTick((n) => n + 1)} onHome={toProjects} onSignOut={signOut} onAdmin={toAdmin} />;
  else if (current.name === 'admin') screen = !adminKnown ? <Splash text="Checking your access…" /> : isAdmin ? <AdminScreen admin={admin} auth={auth.api} user={user} section={current.section} onSection={(s) => navigate(`/admin/${s}`)} onHome={toProjects} onSignOut={signOut} /> : <Splash text="Opening your projects…" />;
  else if (current.name === 'project') {
    screen = (
      <ProjectLoader key={`${userId ?? 'r'}:${current.id}`} repo={repo} id={current.id} onBack={toProjects}>
        {(loaded) => <Workspace repo={repo} ai={ai} user={user} initial={loaded} onBack={toProjects} onSignOut={signOut} />}
      </ProjectLoader>
    );
  } else screen = <ProjectsScreen key={userId ?? 'recovery'} repo={repo} user={user} onOpen={(id) => navigate(`/projects/${id}`)} onCreate={createProject} onSignOut={signOut} onAdmin={toAdmin} />;
  return <AccountChrome.Provider value={chrome}>{screen}</AccountChrome.Provider>;
}
