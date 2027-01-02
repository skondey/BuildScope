// Admin service. The database decides who is an admin on every call; hiding the page in the app is only a convenience.
import { RETAILER_SOURCES } from '../landing/retailers';
import { getSupabase } from './supabase';

export interface AdminUser { id: string; name: string; email: string; verified: boolean; admin: boolean; joinedAt: string; lastSeenAt: string | null; projects: number }
export interface AdminOverview { users: number; verified: number; admins: number; projects: number; estimates: number }
export type AuditAction = 'admin.granted' | 'admin.revoked' | 'account.deleted' | 'source.created' | 'source.updated' | 'source.enabled' | 'source.disabled' | 'price.approved' | 'price.rejected';
export interface AuditEntry { id: number; at: string; action: AuditAction; actorId: string; actorEmail: string; targetId: string; targetEmail: string }
export type AccessMethod = 'public-pages' | 'authorized-feed' | 'authorized-api' | 'manual-only';
export type StorageRights = 'unknown' | 'permitted' | 'restricted';
export type ConnectionStatus = 'directory-only' | 'pending' | 'connected' | 'blocked';
export interface SourceInput {
  id?: string; name: string; monogram: string; country: string; domain: string; url: string; note: string; serviceRegions: string; categories: string;
  accessMethod: AccessMethod; storageRights: StorageRights; freshnessDays: number; connectionStatus: ConnectionStatus;
}
export interface SourceRow extends SourceInput { id: string; active: boolean; updatedAt: string }
export type ReviewFilter = 'pending' | 'approved' | 'rejected' | 'all';
export interface PriceEvidence { url: string; host: string; title: string; price: number; unit: string; evidence: string }
export interface PriceRow {
  id: string; country: string; currency: string; material: string; unit: string; basis: 'web' | 'estimate'; rate: number; low: number | null; high: number | null;
  confidence: string; evidence: PriceEvidence[]; observedAt: string;
  decision: 'approved' | 'rejected' | null; reviewer: string; note: string; reviewedAt: string | null;
}
export interface AdminService {
  isAdmin(): Promise<boolean>;
  overview(): Promise<AdminOverview>;
  listUsers(search: string, offset: number): Promise<{ users: AdminUser[]; total: number }>;
  setAdmin(userId: string, admin: boolean): Promise<void>;
  listAudit(offset: number): Promise<{ entries: AuditEntry[]; total: number }>;
  listSources(): Promise<SourceRow[]>;
  saveSource(input: SourceInput): Promise<void>;
  setSourceActive(id: string, active: boolean): Promise<void>;
  listPrices(filter: ReviewFilter, offset: number): Promise<{ prices: PriceRow[]; total: number }>;
  reviewPrice(id: string, decision: 'approved' | 'rejected', note: string): Promise<void>;
}
export const ADMIN_PAGE_SIZE = 50;

type RpcError = { code?: string; message?: string };
function toError(error: RpcError): Error {
  if (import.meta.env.DEV) console.error('[admin]', error.code, error.message);
  const message = error.message ?? '';
  if (error.code === '42501') return new Error('Your account does not have admin access.');
  if (error.code === '22023') {
    if (/own admin/.test(message)) return new Error('You cannot change your own admin access. Ask another admin.');
    if (/web source/.test(message)) return new Error('Only a price found on a web page can be approved. Estimates have no source to check.');
    if (/reason/.test(message)) return new Error('Give a short reason for rejecting a price.');
    if (/verified/.test(message)) return new Error('Only an account with a verified email can be an admin.');
    return new Error('That request was not valid.');
  }
  if (error.code === '23514') return new Error('Check the values. The link must be an https address on the source’s own website, and the website name must be plain, for example example.com.');
  if (error.code === '23505') return new Error('A source for that website already exists in that country.');
  if (error.code === 'P0002') return new Error('That item no longer exists. Reload the page.');
  return new Error('We could not complete that. Check your connection and try again.');
}

const toSource = (r: Record<string, any>): SourceRow => ({
  id: r.source_id, name: r.name, monogram: r.monogram, country: r.country, domain: r.official_domain, url: r.url, note: r.note, serviceRegions: r.service_regions, categories: r.categories,
  accessMethod: r.access_method, storageRights: r.storage_rights, freshnessDays: Number(r.freshness_days), connectionStatus: r.connection_status, active: r.active === true, updatedAt: r.updated_at,
});
const toPrice = (r: Record<string, any>): PriceRow => ({
  id: r.price_id, country: r.country_code, currency: r.currency_code, material: r.material, unit: r.unit_code, basis: r.basis_kind === 'estimate' ? 'estimate' : 'web',
  rate: Number(r.rate_value), low: r.rate_min === null ? null : Number(r.rate_min), high: r.rate_max === null ? null : Number(r.rate_max), confidence: r.confidence_level ?? '',
  evidence: Array.isArray(r.evidence) ? r.evidence.filter((e: any) => e && typeof e.url === 'string').map((e: any) => ({ url: e.url, host: String(e.host ?? ''), title: String(e.title ?? ''), price: Number(e.price), unit: String(e.unit ?? ''), evidence: String(e.evidence ?? '') })) : [],
  observedAt: r.observed_at, decision: r.decision ?? null, reviewer: r.reviewer_email ?? '', note: r.review_note ?? '', reviewedAt: r.reviewed_at ?? null,
});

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
    async listAudit(offset) {
      const rows = ((await rpc('admin_list_audit', { p_limit: ADMIN_PAGE_SIZE, p_offset: offset })) ?? []) as Array<Record<string, any>>;
      return {
        total: Number(rows[0]?.total_count ?? 0),
        entries: rows.map((r) => ({ id: Number(r.entry_id), at: r.at, action: r.action, actorId: r.actor_id, actorEmail: r.actor_email, targetId: r.target_id, targetEmail: r.target_email })),
      };
    },
    async listSources() { return (((await rpc('admin_list_sources')) ?? []) as Array<Record<string, any>>).map(toSource); },
    async saveSource(s) {
      await rpc('admin_save_source', {
        p_id: s.id ?? null, p_name: s.name, p_monogram: s.monogram, p_country: s.country, p_domain: s.domain, p_url: s.url, p_note: s.note, p_regions: s.serviceRegions, p_categories: s.categories,
        p_access: s.accessMethod, p_rights: s.storageRights, p_freshness: s.freshnessDays, p_status: s.connectionStatus,
      });
    },
    async setSourceActive(id, active) { await rpc('admin_set_source_active', { p_id: id, p_active: active }); },
    async listPrices(filter, offset) {
      const rows = ((await rpc('admin_list_prices', { p_filter: filter, p_limit: ADMIN_PAGE_SIZE, p_offset: offset })) ?? []) as Array<Record<string, any>>;
      return { total: Number(rows[0]?.total_count ?? 0), prices: rows.map(toPrice) };
    },
    async reviewPrice(id, decision, note) { await rpc('admin_review_price', { p_price: id, p_decision: decision, p_note: note }); },
  };
}

/** Development only: invented people, sources and prices, so the admin pages can be seen without a database. */
export function createDemoAdmin(): AdminService {
  const audit: AuditEntry[] = [];
  const log = (action: AuditAction, targetId: string, targetEmail = '') => audit.unshift({ id: audit.length + 1, at: new Date().toISOString(), action, actorId: 'demo-user', actorEmail: 'demo@buildscope.example', targetId, targetEmail });
  let users: AdminUser[] = [
    { id: 'demo-user', name: 'Jamie Davis', email: 'demo@buildscope.example', verified: true, admin: true, joinedAt: '2026-01-12T09:00:00Z', lastSeenAt: '2026-03-02T08:10:00Z', projects: 2 },
    { id: 'demo-2', name: 'Ama Mensah', email: 'ama@buildscope.example', verified: true, admin: false, joinedAt: '2026-02-03T14:30:00Z', lastSeenAt: '2026-03-01T17:45:00Z', projects: 4 },
    { id: 'demo-3', name: 'Luis Ortega', email: 'luis@buildscope.example', verified: false, admin: false, joinedAt: '2026-02-27T11:05:00Z', lastSeenAt: null, projects: 0 },
  ];
  let sources: SourceRow[] = RETAILER_SOURCES.map((r) => ({
    id: r.id, name: r.name, monogram: r.monogram, country: r.country, domain: new URL(r.url).hostname.replace(/^www\./, ''), url: r.url, note: r.note, serviceRegions: '', categories: '',
    accessMethod: 'public-pages', storageRights: 'unknown', freshnessDays: 60, connectionStatus: 'directory-only', active: true, updatedAt: '2026-01-01T00:00:00Z',
  }));
  let prices: PriceRow[] = [
    { id: 'demo-price-1', country: 'GH', currency: 'GHS', material: 'cement', unit: 'bag', basis: 'web', rate: 110, low: null, high: null, confidence: 'medium', observedAt: '2026-02-20T10:00:00Z', decision: null, reviewer: '', note: '', reviewedAt: null,
      evidence: [{ url: 'https://demo-store.example/cement', host: 'demo-store.example', title: 'Demo listing (invented for local development)', price: 110, unit: 'bag', evidence: 'Portland cement 50 kg bag GHS 110' }] },
    { id: 'demo-price-2', country: 'GH', currency: 'GHS', material: 'river-sand', unit: 'm3', basis: 'estimate', rate: 200, low: 150, high: 250, confidence: 'low', observedAt: '2026-02-21T10:00:00Z', decision: null, reviewer: '', note: '', reviewedAt: null, evidence: [] },
  ];
  return {
    isAdmin: async () => true,
    overview: async () => ({ users: users.length, verified: users.filter((u) => u.verified).length, admins: users.filter((u) => u.admin).length, projects: users.reduce((n, u) => n + u.projects, 0), estimates: 3 }),
    listUsers: async (search) => { const q = search.trim().toLowerCase(); const found = users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q)); return { users: found, total: found.length }; },
    setAdmin: async (id, admin) => {
      const target = users.find((u) => u.id === id);
      users = users.map((u) => (u.id === id ? { ...u, admin } : u));
      log(admin ? 'admin.granted' : 'admin.revoked', id, target?.email ?? '');
    },
    listAudit: async () => ({ entries: [...audit], total: audit.length }),
    listSources: async () => sources.map((s) => ({ ...s })),
    saveSource: async (input) => {
      const host = (() => { try { return new URL(input.url).hostname; } catch { return ''; } })();
      if (!/^https:\/\//.test(input.url) || ![input.domain, `www.${input.domain}`].includes(host)) throw new Error('Check the values. The link must be an https address on the source’s own website, and the website name must be plain, for example example.com.');
      if (sources.some((s) => s.id !== input.id && s.country === input.country && s.domain === input.domain)) throw new Error('A source for that website already exists in that country.');
      const row: SourceRow = { ...input, id: input.id ?? crypto.randomUUID(), active: sources.find((s) => s.id === input.id)?.active ?? true, updatedAt: new Date().toISOString() };
      sources = input.id ? sources.map((s) => (s.id === input.id ? row : s)) : [...sources, row];
      log(input.id ? 'source.updated' : 'source.created', row.id);
    },
    setSourceActive: async (id, active) => { const was = sources.find((s) => s.id === id)?.active; sources = sources.map((s) => (s.id === id ? { ...s, active } : s)); if (was !== active) log(active ? 'source.enabled' : 'source.disabled', id); },
    listPrices: async (filter) => { const found = prices.filter((p) => filter === 'all' || (filter === 'pending' ? p.decision === null : p.decision === filter)); return { prices: found.map((p) => ({ ...p })), total: found.length }; },
    reviewPrice: async (id, decision, note) => {
      const price = prices.find((p) => p.id === id);
      if (!price) throw new Error('That item no longer exists. Reload the page.');
      if (decision === 'approved' && (price.basis !== 'web' || price.evidence.length === 0)) throw new Error('Only a price found on a web page can be approved. Estimates have no source to check.');
      if (decision === 'rejected' && note.trim().length < 3) throw new Error('Give a short reason for rejecting a price.');
      prices = prices.map((p) => (p.id === id ? { ...p, decision, note: note.trim(), reviewer: 'demo@buildscope.example', reviewedAt: new Date().toISOString() } : p));
      log(decision === 'approved' ? 'price.approved' : 'price.rejected', id);
    },
  };
}
