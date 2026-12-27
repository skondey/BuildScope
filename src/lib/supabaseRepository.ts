// Supabase-backed repository. Never trusts the client for authorization: every call runs as the
// signed-in user and Row Level Security decides what is visible or writable.
import type { DrawingDocument, EstimateRevision, PriceRecord } from '../domain/types';
import { validatePlanFile } from '../domain/uploads';
import { normalizeDraft } from './draft';
import { LoadedProject, ProjectDraft, ProjectStatus, ProjectSummary, Repository, RepositoryError, RevisionSummary } from './repository';
import { getSupabase } from './supabase';

const today = () => new Date().toISOString().slice(0, 10);
type DbError = { code?: string; message?: string } | null | undefined;
// PGRST205 / 42P01: the table does not exist, i.e. the SQL migration has not been applied.
const isMissingTable = (error: DbError) => error?.code === 'PGRST205' || error?.code === '42P01';
const fail = (message: string, error?: DbError): never => {
  if (import.meta.env.DEV && error) console.error('[supabase]', error.code, error.message);
  if (isMissingTable(error)) throw new RepositoryError('The database is not set up yet. Run the SQL migration in the Supabase SQL Editor (see DEPLOYMENT.md), then retry.');
  throw new RepositoryError(message);
};
const mapRow = (row: Record<string, any>): LoadedProject => ({ id: row.id, version: row.version, updatedAt: row.updated_at, draft: normalizeDraft(row.draft, row.id, row as { name: string; country: string; currency: string }, today()) });

/** Keep only a safe display name; the stored object key is random and never user controlled. */
export const safeFileName = (name: string) => name.replace(/[^\w.\- ()]/g, '_').replace(/\.{2,}/g, '.').slice(0, 120) || 'drawing';
const extensionFor = (mime: string) => (mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg');

export function createSupabaseRepository(): Repository {
  const db = () => getSupabase();
  const columns = (draft: ProjectDraft) => ({ name: draft.project.name.trim().slice(0, 120) || 'Untitled project', country: draft.project.country, currency: draft.project.currency, draft });

  return {
    async listProjects() {
      const { data, error } = await db().from('projects').select('id,name,country,currency,status,updated_at,version,draft,estimate_revisions(count)').order('updated_at', { ascending: false }).limit(200);
      if (error) return fail('We could not load your projects.', error);
      return (data ?? []).map((row: Record<string, any>): ProjectSummary => ({ id: row.id, name: row.name, country: row.country, currency: row.currency, status: row.status as ProjectStatus, updatedAt: row.updated_at, version: row.version, floorArea: typeof row.draft?.project?.floorArea === 'number' ? row.draft.project.floorArea : null, buildingUse: String(row.draft?.project?.buildingUse ?? ''), revisions: Number(row.estimate_revisions?.[0]?.count ?? 0) }));
    },
    async createProject(draft) {
      const { data, error } = await db().from('projects').insert(columns(draft)).select('*').single();
      if (error || !data) return fail('We could not create the project. Your entries are kept, try again.', error);
      return mapRow(data);
    },
    async loadProject(id) {
      const { data, error } = await db().from('projects').select('*').eq('id', id).maybeSingle();
      if (error) return fail('We could not open this project.', error);
      // RLS makes another user's project indistinguishable from one that does not exist.
      if (!data) throw new RepositoryError('This project was not found.', false);
      return mapRow(data);
    },
    async saveDraft(id, expectedVersion, draft, status) {
      const { data, error } = await db().from('projects').update({ ...columns(draft), status }).eq('id', id).eq('version', expectedVersion).select('version,updated_at');
      if (error) return fail('Could not save.', error);
      if (!data || data.length === 0) return { kind: 'conflict' as const };
      return { kind: 'saved' as const, version: data[0].version, updatedAt: data[0].updated_at };
    },
    async deleteProject(id) {
      const { data: files } = await db().from('project_documents').select('storage_path').eq('project_id', id);
      if (files?.length) await db().storage.from('drawings').remove(files.map((f: { storage_path: string }) => f.storage_path));
      const { error } = await db().from('projects').delete().eq('id', id);
      if (error) fail('We could not delete the project.', error);
    },
    async listRevisions(projectId) {
      const { data, error } = await db().from('estimate_revisions').select('id,revision_number,total,currency,created_at').eq('project_id', projectId).order('revision_number', { ascending: false });
      if (error) return fail('We could not load saved revisions.', error);
      return (data ?? []).map((r: Record<string, any>): RevisionSummary => ({ id: r.id, revisionNumber: r.revision_number, total: Number(r.total), currency: r.currency, createdAt: r.created_at }));
    },
    async saveRevision(projectId, revision) {
      const { data, error } = await db().from('estimate_revisions').insert({ project_id: projectId, currency: revision.project.currency, total: revision.totals.total, snapshot: revision }).select('id,revision_number,created_at,snapshot').single();
      if (error || !data) return fail('We could not save the revision. Nothing was changed, try again.', error);
      return { ...(data.snapshot as EstimateRevision), id: data.id, revisionNumber: data.revision_number, createdAt: data.created_at };
    },
    async loadPrices() {
      const { data, error } = await db().from('price_records').select('record').limit(5000);
      if (error) return fail('We could not load your price list.', error);
      return (data ?? []).map((row: { record: PriceRecord }) => row.record);
    },
    async savePrices(prices) {
      if (!prices.length) return;
      const { error } = await db().from('price_records').upsert(prices.map((record) => ({ record_key: record.id, record })), { onConflict: 'owner_id,record_key' });
      if (error) fail('We could not save the imported prices.', error);
    },
    async uploadDrawing(projectId, file) {
      const problems = validatePlanFile(file);
      if (problems.length) throw new RepositoryError(problems.join(' '), false);
      const { data: auth } = await db().auth.getUser();
      const ownerId = auth.user?.id;
      if (!ownerId) throw new RepositoryError('Your session expired. Log in again.', false);
      const path = `${ownerId}/${projectId}/${crypto.randomUUID()}.${extensionFor(file.type)}`;
      const upload = await db().storage.from('drawings').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '0' });
      if (upload.error) return fail(`We could not upload ${safeFileName(file.name)}.`);
      const { data, error } = await db().from('project_documents').insert({ project_id: projectId, name: safeFileName(file.name), size_bytes: file.size, mime_type: file.type, storage_path: path }).select('id,name,size_bytes,mime_type,status').single();
      if (error || !data) { await db().storage.from('drawings').remove([path]); return fail(`We could not register ${safeFileName(file.name)}.`); }
      const doc: DrawingDocument = { id: data.id, name: data.name, sizeBytes: Number(data.size_bytes), mimeType: data.mime_type, pageCount: file.type === 'application/pdf' ? null : 1, status: 'uploaded', extractionMode: 'not-run' };
      return doc;
    },
    async removeDrawing(_projectId, document) {
      const { data } = await db().from('project_documents').select('storage_path').eq('id', document.id).maybeSingle();
      if (data?.storage_path) await db().storage.from('drawings').remove([data.storage_path]);
      await db().from('project_documents').delete().eq('id', document.id);
    },
  };
}
