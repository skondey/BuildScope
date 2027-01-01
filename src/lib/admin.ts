// Admin service. The database decides who is an admin on every call; hiding the page in the app is only a convenience.
import { getSupabase } from './supabase';

export interface AdminUser { id: string; name: string; email: string; verified: boolean; admin: boolean; joinedAt: string; lastSeenAt: string | null; projects: number }
export interface AdminOverview { users: number; verified: number; admins: number; projects: number; estimates: number }
export interface AdminService {
  isAdmin(): Promise<boolean>;
  overview(): Promise<AdminOverview>;
  listUsers(search: string, offset: number): Promise<{ users: AdminUser[]; total: number }>;
  setAdmin(userId: string, admin: boolean): Promise<void>;
}
export const ADMIN_PAGE_SIZE = 50;

type RpcError = { code?: string; message?: string };
function toError(error: RpcError): Error {
  if (import.meta.env.DEV) console.error('[admin]', error.code, error.message);
  if (error.code === '42501') return new Error('Your account does not have admin access.');
  if (error.code === '22023') return new Error(/own admin/.test(error.message ?? '') ? 'You cannot change your own admin access. Ask another admin.' : 'Only an account with a verified email can be an admin.');
  return new Error('We could not complete that. Check your connection and try again.');
}

export function createSupabaseAdmin(): AdminService {
  const rpc = async (name: string, args?: Record<string, unknown>) => {
    const { data, error } = await getSupabase().rpc(name, args);
    if (error) throw toError(error);
    return data;
  };
  return {
    async isAdmin() { return (await rpc('is_admin')) === true; },
    async overview() {
      const row = (await rpc('admin_overview'))?.[0] ?? {};
      const n = (key: string) => Number(row[key] ?? 0);
      return { users: n('users'), verified: n('verified'), admins: n('admins'), projects: n('projects'), estimates: n('estimates') };
    },
    async listUsers(search, offset) {
      const rows = ((await rpc('admin_list_users', { p_search: search, p_limit: ADMIN_PAGE_SIZE, p_offset: offset })) ?? []) as Array<Record<string, any>>;
      return {
        total: Number(rows[0]?.total_count ?? 0),
        users: rows.map((r) => ({ id: r.account_id, name: r.account_name, email: r.account_email, verified: r.email_verified, admin: r.account_is_admin, joinedAt: r.joined_at, lastSeenAt: r.last_seen_at, projects: Number(r.project_count) })),
      };
    },
    async setAdmin(userId, admin) { await rpc('admin_set_role', { p_user: userId, p_admin: admin }); },
  };
}

/** Development only: invented people, so the admin page can be seen without a database. */
export function createDemoAdmin(): AdminService {
  let users: AdminUser[] = [
    { id: 'demo-user', name: 'Jamie Davis', email: 'demo@buildscope.example', verified: true, admin: true, joinedAt: '2026-01-12T09:00:00Z', lastSeenAt: '2026-03-02T08:10:00Z', projects: 2 },
    { id: 'demo-2', name: 'Ama Mensah', email: 'ama@buildscope.example', verified: true, admin: false, joinedAt: '2026-02-03T14:30:00Z', lastSeenAt: '2026-03-01T17:45:00Z', projects: 4 },
    { id: 'demo-3', name: 'Luis Ortega', email: 'luis@buildscope.example', verified: false, admin: false, joinedAt: '2026-02-27T11:05:00Z', lastSeenAt: null, projects: 0 },
  ];
  return {
    isAdmin: async () => true,
    overview: async () => ({ users: users.length, verified: users.filter((u) => u.verified).length, admins: users.filter((u) => u.admin).length, projects: users.reduce((n, u) => n + u.projects, 0), estimates: 3 }),
    listUsers: async (search) => { const q = search.trim().toLowerCase(); const found = users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q)); return { users: found, total: found.length }; },
    setAdmin: async (id, admin) => { users = users.map((u) => (u.id === id ? { ...u, admin } : u)); },
  };
}
