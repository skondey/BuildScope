import { describe, expect, it } from 'vitest';
import { parseRoute, routePath } from './routes';
const ID = '3f2b8c1e-5d4a-4b6c-9e7f-1a2b3c4d5e6f';
describe('routes', () => {
  it('parse every documented path', () => {
    expect(parseRoute('/')).toEqual({ name: 'landing' });
    expect(parseRoute('/login')).toEqual({ name: 'login' });
    expect(parseRoute('/signup/')).toEqual({ name: 'signup' });
    expect(parseRoute('/projects')).toEqual({ name: 'projects' });
    expect(parseRoute('/projects/new')).toEqual({ name: 'projects' });
    expect(parseRoute(`/projects/${ID}`)).toEqual({ name: 'project', id: ID });
    expect(parseRoute('/settings')).toEqual({ name: 'settings', section: 'profile' });
    expect(parseRoute('/settings/security')).toEqual({ name: 'settings', section: 'security' });
    expect(parseRoute('/admin')).toEqual({ name: 'admin', section: 'users' });
    expect(parseRoute('/admin/users')).toEqual({ name: 'admin', section: 'users' });
    expect(parseRoute('/admin/audit')).toEqual({ name: 'admin', section: 'audit' });
    expect(parseRoute('/admin/sources')).toEqual({ name: 'admin', section: 'sources' });
    expect(parseRoute('/admin/prices')).toEqual({ name: 'admin', section: 'prices' });
  });
  it('fall back to the landing page for anything unknown or malformed', () => {
    for (const path of ['/nope', '/projects/not-a-uuid', '/settings/billing', '/admin/sources/x', '/login/extra', `/projects/${ID}/edit`, '//evil.example']) {
      expect(parseRoute(path), path).toEqual({ name: 'landing' });
    }
  });
  it('ignore query strings and hashes', () => {
    expect(parseRoute('/settings/data?x=1#top')).toEqual({ name: 'settings', section: 'data' });
  });
  it('round-trip through routePath', () => {
    for (const path of ['/', '/login', '/signup', '/projects', `/projects/${ID}`, '/settings/contact', '/admin/audit', '/admin/sources', '/admin/prices']) expect(routePath(parseRoute(path))).toBe(path);
  });
});
