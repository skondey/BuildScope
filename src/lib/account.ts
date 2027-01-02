// Account management: profile, contact details, picture, email and password changes, data export and deletion.
// Supabase implementation relies on Row Level Security for access control; the in-memory stand-in is development only.
import { AuthResult, cleanName, mapAuthError } from './authErrors';
import { AvatarType } from './avatar';
import { getSupabase } from './supabase';
export type Units = 'metric' | 'imperial';
/** A description of the person. It grants no access; admin access comes only from the database. */
export const PROFESSIONAL_ROLES: Array<{ value: string; label: string }> = [
  { value: '', label: 'Not specified' }, { value: 'homeowner', label: 'Homeowner' }, { value: 'architect', label: 'Architect' },
  { value: 'engineer', label: 'Engineer' }, { value: 'contractor', label: 'Contractor' }, { value: 'developer', label: 'Property developer' }, { value: 'other', label: 'Other' },
];
export interface Profile {
  professionalRole: string; company: string; phone: string;
  addressLine: string; city: string; region: string; postalCode: string; country: string;
  defaultCurrency: string; defaultUnits: Units; marketingUpdates: boolean; avatarPath: string;
}
export const emptyProfile: Profile = { professionalRole: '', company: '', phone: '', addressLine: '', city: '', region: '', postalCode: '', country: '', defaultCurrency: '', defaultUnits: 'metric', marketingUpdates: false, avatarPath: '' };
export type ProfilePatch = Partial<Omit<Profile, 'avatarPath'>>;
/** One signed-in browser or device. */
export interface DeviceSession { id: string; startedAt: string; lastActiveAt: string; userAgent: string; current: boolean }
export interface AccountService {
  loadProfile(): Promise<Profile>;
  saveProfile(patch: ProfilePatch): Promise<Profile>;
  saveName(name: string): Promise<void>;
  /** An address that was requested but is not confirmed yet, or ''. */
  pendingEmail(): Promise<string>;
  /** A temporary object URL for the picture, or null when there is none. The caller revokes it. */
  loadAvatar(path: string): Promise<string | null>;
  setAvatar(blob: Blob, type: AvatarType | 'image/webp' | 'image/jpeg'): Promise<string>;
  removeAvatar(): Promise<void>;
  requestEmailChange(newEmail: string, currentPassword: string): Promise<AuthResult>;
  changePassword(currentPassword: string, newPassword: string): Promise<AuthResult>;
  signOutOtherDevices(): Promise<AuthResult>;
  listSessions(): Promise<DeviceSession[]>;
  /** Ends one other session. Its refresh stops at once; an access token already issued may work for up to an hour. */
  revokeSession(id: string): Promise<AuthResult>;
  exportData(): Promise<Record<string, unknown>>;
  deleteAccount(currentPassword: string): Promise<AuthResult>;
}
const COLUMNS: Record<keyof Omit<Profile, 'avatarPath'>, string> = {
  professionalRole: 'professional_role', company: 'company', phone: 'phone', addressLine: 'address_line', city: 'city', region: 'region',
  postalCode: 'postal_code', country: 'country', defaultCurrency: 'default_currency', defaultUnits: 'default_units', marketingUpdates: 'marketing_updates',
};
const fromRow = (row: Record<string, any> | null): Profile => row ? ({
  professionalRole: row.professional_role, company: row.company, phone: row.phone, addressLine: row.address_line, city: row.city, region: row.region,
  postalCode: row.postal_code, country: row.country, defaultCurrency: row.default_currency, defaultUnits: row.default_units === 'imperial' ? 'imperial' : 'metric',
  marketingUpdates: row.marketing_updates === true, avatarPath: row.avatar_path,
}) : { ...emptyProfile };
const toRow = (patch: ProfilePatch) => Object.fromEntries((Object.keys(patch) as Array<keyof ProfilePatch>).map((key) => [COLUMNS[key], patch[key]]));
const SAVE_FAILED = 'We could not save that. Check your connection and try again.';
class AccountError extends Error {}
const fail = (message: string): never => { throw new AccountError(message); };
const failed = (error: { message?: string; code?: string } | null, message = SAVE_FAILED) => { if (error) { if (import.meta.env.DEV) console.error('[account]', error.code, error.message); fail(message); } };
/** Turn a thrown error into a short message that is safe to show. */
export const accountMessage = (error: unknown) => (error instanceof AccountError ? error.message : SAVE_FAILED);
const extension = (type: string) => (type === 'image/webp' ? 'webp' : 'jpg');
export function createSupabaseAccount(): AccountService {
  const supabase = getSupabase();
  const currentUser = async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return fail('Your session has expired. Log in again.');
    return data.user;
  };
  /** Confirms the person at the keyboard knows the password, and refreshes the recent-sign-in record the database checks. */
  const reauthenticate = async (password: string): Promise<AuthResult> => {
    let user;
    try { user = await currentUser(); } catch (e) { return { ok: false, message: (e as Error).message }; }
    if (!password) return { ok: false, message: 'Enter your current password.' };
    const { error } = await supabase.auth.signInWithPassword({ email: user.email ?? '', password });
    if (!error) return { ok: true };
    const mapped = mapAuthError(error);
    return mapped.message === 'Email or password is incorrect.' ? { ok: false, message: 'Your current password is not correct.' } : mapped;
  };
  /** Calls the process-avatar function. A 422 carries a message about the picture that is safe to show. */
  const callAvatarFunction = async (body: Record<string, unknown>): Promise<{ path: string }> => {
    const generic = 'The picture could not be saved. Your previous picture is unchanged.';
    let result;
    try { result = await supabase.functions.invoke('process-avatar', { body }); } catch { return fail('Cannot reach the server. Check your connection and try again.'); }
    if (!result.error) { const path = (result.data as { path?: unknown } | null)?.path; return { path: typeof path === 'string' ? path : '' }; }
    const res = (result.error as { context?: unknown }).context;
    if (typeof Response !== 'undefined' && res instanceof Response) {
      const payload = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (res.status === 404 && !payload?.error) return fail('Picture upload is not set up on the server yet.');
      if (payload?.error === 'bad_file' && typeof payload.message === 'string' && payload.message.length < 200) return fail(payload.message);
    }
    return fail(generic);
  };
  const upsertProfile = async (userId: string, values: Record<string, unknown>) => {
    const { data, error } = await supabase.from('profiles').upsert({ user_id: userId, ...values }, { onConflict: 'user_id' }).select().single();
    failed(error);
    return fromRow(data);
  };
  return {
    async loadProfile() {
      const { data, error } = await supabase.from('profiles').select('*').maybeSingle();
      failed(error, 'We could not load your profile. Check your connection and try again.');
      return fromRow(data);
    },
    async saveProfile(patch) { const user = await currentUser(); return upsertProfile(user.id, toRow(patch)); },
    async saveName(name) {
      const clean = cleanName(name);
      if (!clean) fail('Enter your name.');
      const { error } = await supabase.auth.updateUser({ data: { full_name: clean } });
      failed(error);
    },
    async pendingEmail() { const user = await currentUser(); return user.new_email ?? ''; },
    async loadAvatar(path) {
      if (!path) return null;
      const { data, error } = await supabase.storage.from('avatars').download(path);
      if (error || !data) return null;
      return URL.createObjectURL(data);
    },
    async setAvatar(blob, type) {
      const user = await currentUser();
      // Upload to the incoming folder, then let the server check the image and store the validated copy.
      const incoming = `${user.id}/incoming/${crypto.randomUUID()}.${extension(type)}`;
      const upload = await supabase.storage.from('avatars').upload(incoming, blob, { contentType: type, upsert: false, cacheControl: '3600' });
      failed(upload.error, 'The picture could not be uploaded. Your previous picture is unchanged.');
      const reply = await callAvatarFunction({ path: incoming });
      return reply.path;
    },
    async removeAvatar() { await callAvatarFunction({ remove: true }); },
    async requestEmailChange(newEmail, currentPassword) {
      const again = await reauthenticate(currentPassword);
      if (!again.ok) return again;
      // The address stays as it is until the link sent to the new address is used.
      const { error } = await supabase.auth.updateUser({ email: newEmail.trim() }, { emailRedirectTo: window.location.origin });
      return error ? mapAuthError(error) : { ok: true };
    },
    async changePassword(currentPassword, newPassword) {
      const again = await reauthenticate(currentPassword);
      if (!again.ok) return again;
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return mapAuthError(error);
      await supabase.auth.signOut({ scope: 'others' }).catch(() => undefined);
      return { ok: true };
    },
    async signOutOtherDevices() {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      return error ? mapAuthError(error) : { ok: true };
    },
    async listSessions() {
      const { data, error } = await supabase.rpc('list_my_sessions');
      failed(error, 'We could not load your devices. Try again.');
      return ((data ?? []) as Array<Record<string, any>>).map((r) => ({ id: r.session_id, startedAt: r.started_at, lastActiveAt: r.last_active_at, userAgent: r.user_agent ?? '', current: r.is_current === true }));
    },
    async revokeSession(id) {
      const { error } = await supabase.rpc('revoke_my_session', { p_session: id });
      if (!error) return { ok: true };
      if (error.code === 'P0002') return { ok: false, message: 'That device is already signed out.' };
      return { ok: false, message: 'We could not sign that device out. Try again.' };
    },
    async exportData() {
      const user = await currentUser();
      const read = async (table: string, columns = '*') => { const { data, error } = await supabase.from(table).select(columns); failed(error, 'We could not prepare your export. Try again.'); return data ?? []; };
      return {
        exportedAt: new Date().toISOString(),
        note: 'Your own data only. Drawing files are not included. No password or session token is ever part of an export.',
        account: { id: user.id, email: user.email ?? '', name: String(user.user_metadata?.full_name ?? '') },
        profile: await read('profiles'),
        projects: await read('projects', 'id, name, country, currency, status, draft, version, created_at, updated_at'),
        estimateRevisions: await read('estimate_revisions'),
        priceRecords: await read('price_records'),
        drawings: await read('project_documents', 'id, project_id, name, size_bytes, mime_type, status, created_at'),
      };
    },
    async deleteAccount(currentPassword) {
      const again = await reauthenticate(currentPassword);
      if (!again.ok) return again;
      try {
        const documents = await supabase.from('project_documents').select('storage_path');
        failed(documents.error, 'We could not start the deletion, so nothing was deleted. Try again.');
        // Files first: they cannot be reached once the account is gone, and a failure here stops before anything irreversible.
        const paths = (documents.data ?? []).map((row) => row.storage_path as string);
        for (let i = 0; i < paths.length; i += 100) {
          const removed = await supabase.storage.from('drawings').remove(paths.slice(i, i + 100));
          failed(removed.error, 'Some drawings could not be removed, so the account was not deleted. Try again.');
        }
        const profile = await this.loadProfile();
        if (profile.avatarPath) await supabase.storage.from('avatars').remove([profile.avatarPath]);
        const { error } = await supabase.rpc('delete_my_account');
        if (error) {
          if (import.meta.env.DEV) console.error('[account]', error.code, error.message);
          if (error.code === '22023') return { ok: false, message: 'You are the only admin. Make someone else an admin before deleting this account.' };
          if (error.code === '28000') return { ok: false, message: 'For your security, log out, log in again, then retry within five minutes.' };
          return { ok: false, message: 'The account could not be deleted. Your drawings may already be removed. Try again.' };
        }
        return { ok: true }; // the caller signs out, so the screen shows a normal sign-out instead of "session expired"
      } catch (e) { return { ok: false, message: accountMessage(e) }; }
    },
  };
}
/** Development only. Everything is kept in memory and nothing is checked against a real account. */
export function createDemoAccount(name = 'Jamie Davis', email = 'demo@buildscope.example'): AccountService {
  let profile: Profile = { ...emptyProfile };
  let avatar: { url: string; path: string } | null = null;
  let pending = '';
  const now = Date.now();
  let devices: DeviceSession[] = [
    { id: 'demo-this', startedAt: new Date(now - 3_600_000).toISOString(), lastActiveAt: new Date(now).toISOString(), userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', current: true },
    { id: 'demo-phone', startedAt: new Date(now - 5 * 86_400_000).toISOString(), lastActiveAt: new Date(now - 2 * 86_400_000).toISOString(), userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', current: false },
  ];
  return {
    loadProfile: async () => ({ ...profile, avatarPath: avatar?.path ?? '' }),
    saveProfile: async (patch) => { profile = { ...profile, ...patch }; return { ...profile, avatarPath: avatar?.path ?? '' }; },
    saveName: async (next) => { if (!cleanName(next)) fail('Enter your name.'); name = cleanName(next); },
    pendingEmail: async () => pending,
    loadAvatar: async (path) => (avatar && avatar.path === path ? avatar.url : null),
    setAvatar: async (blob, type) => { if (avatar) URL.revokeObjectURL(avatar.url); avatar = { url: URL.createObjectURL(blob), path: `demo/${crypto.randomUUID()}.${extension(type)}` }; return avatar.path; },
    removeAvatar: async () => { if (avatar) URL.revokeObjectURL(avatar.url); avatar = null; },
    requestEmailChange: async (next) => { pending = next.trim(); return { ok: true }; },
    changePassword: async () => ({ ok: true }),
    signOutOtherDevices: async () => { devices = devices.filter((d) => d.current); return { ok: true }; },
    listSessions: async () => devices.map((d) => ({ ...d })),
    revokeSession: async (id) => { devices = devices.filter((d) => d.id !== id); return { ok: true }; },
    exportData: async () => ({ exportedAt: new Date().toISOString(), note: 'Development demo data. Nothing here is stored on a server.', account: { name, email }, profile: { ...profile } }),
    deleteAccount: async () => ({ ok: true }),
  };
}
