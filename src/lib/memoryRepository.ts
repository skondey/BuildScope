// In-memory repository for local development with VITE_APP_MODE=demo. Data disappears on reload.
// It is never selected unless config.mode === 'demo', which readConfig() only allows in dev builds.
import type { DrawingDocument, EstimateRevision, PriceRecord } from '../domain/types';
import { documentFromFile } from '../domain/uploads';
import { LoadedProject, ProjectDraft, Repository, RepositoryError, statusForDraft } from './repository';

export function createMemoryRepository(): Repository {
  const projects = new Map<string, { version: number; updatedAt: string; status: ReturnType<typeof statusForDraft>; draft: ProjectDraft }>();
  const revisions = new Map<string, EstimateRevision[]>();
  let prices: PriceRecord[] = [];
  const loaded = (id: string): LoadedProject => { const p = projects.get(id); if (!p) throw new RepositoryError('This project was not found.', false); return { id, version: p.version, updatedAt: p.updatedAt, draft: structuredClone(p.draft) }; };

  return {
    async listProjects() {
      return [...projects.entries()].map(([id, p]) => ({ id, name: p.draft.project.name || 'Untitled project', country: p.draft.project.country, currency: p.draft.project.currency, status: p.status, updatedAt: p.updatedAt, version: p.version, floorArea: p.draft.project.floorArea, buildingUse: p.draft.project.buildingUse, revisions: revisions.get(id)?.length ?? 0 })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async createProject(draft) {
      const id = crypto.randomUUID();
      projects.set(id, { version: 1, updatedAt: new Date().toISOString(), status: 'draft', draft: { ...structuredClone(draft), project: { ...draft.project, id } } });
      return loaded(id);
    },
    async loadProject(id) { return loaded(id); },
    async saveDraft(id, expectedVersion, draft, status) {
      const current = projects.get(id);
      if (!current || current.version !== expectedVersion) return { kind: 'conflict' };
      const next = { version: current.version + 1, updatedAt: new Date().toISOString(), status, draft: structuredClone(draft) };
      projects.set(id, next);
      return { kind: 'saved', version: next.version, updatedAt: next.updatedAt };
    },
    async deleteProject(id) { projects.delete(id); revisions.delete(id); },
    async listRevisions(projectId) { return (revisions.get(projectId) ?? []).map((r) => ({ id: r.id, revisionNumber: r.revisionNumber, total: r.totals.total, currency: r.project.currency, createdAt: r.createdAt })).reverse(); },
    async saveRevision(projectId, revision) {
      const list = revisions.get(projectId) ?? [];
      const saved = { ...structuredClone(revision), revisionNumber: list.length + 1 };
      revisions.set(projectId, [...list, saved]);
      return structuredClone(saved);
    },
    async loadPrices() { return structuredClone(prices); },
    async savePrices(next) { prices = [...next, ...prices.filter((p) => !next.some((n) => n.id === p.id))]; },
    async uploadDrawing(_projectId, file) { const doc: DrawingDocument = documentFromFile(file); return doc; },
    async removeDrawing() { /* nothing stored */ },
  };
}
