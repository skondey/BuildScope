// Maps URL paths to screens and back. Pure functions, so deep links, refresh and back/forward are testable.
export const SETTINGS_SECTIONS = ['profile', 'contact', 'security', 'preferences', 'data'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];
export const ADMIN_SECTIONS = ['users', 'sources', 'prices', 'audit'] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number];
export type Route =
  | { name: 'landing' }
  | { name: 'login' }
  | { name: 'signup' }
  | { name: 'projects' }
  | { name: 'project'; id: string }
  | { name: 'settings'; section: SettingsSection }
  | { name: 'admin'; section: AdminSection };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Unknown paths fall back to the landing page, which is what a single-page-app rewrite serves. */
export function parseRoute(path: string): Route {
  const parts = path.split(/[?#]/)[0].split('/').filter(Boolean);
  const [first, second, third] = parts;
  if (parts.length === 0) return { name: 'landing' };
  if (first === 'login' && parts.length === 1) return { name: 'login' };
  if (first === 'signup' && parts.length === 1) return { name: 'signup' };
  if (first === 'projects') {
    if (parts.length === 1 || (parts.length === 2 && second === 'new')) return { name: 'projects' };
    if (parts.length === 2 && UUID.test(second)) return { name: 'project', id: second };
  }
  if (first === 'settings' && parts.length <= 2) {
    if (!second) return { name: 'settings', section: 'profile' };
    if ((SETTINGS_SECTIONS as readonly string[]).includes(second)) return { name: 'settings', section: second as SettingsSection };
  }
  if (first === 'admin' && parts.length <= 2 && third === undefined) {
    if (!second) return { name: 'admin', section: 'users' };
    if ((ADMIN_SECTIONS as readonly string[]).includes(second)) return { name: 'admin', section: second as AdminSection };
  }
  return { name: 'landing' };
}
export function routePath(route: Route): string {
  switch (route.name) {
    case 'landing': return '/';
    case 'login': return '/login';
    case 'signup': return '/signup';
    case 'projects': return '/projects';
    case 'project': return `/projects/${route.id}`;
    case 'settings': return `/settings/${route.section}`;
    case 'admin': return `/admin/${route.section}`;
  }
}
