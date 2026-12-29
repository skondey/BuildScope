// Persistence boundary. The Supabase implementation relies on Row Level Security for authorization;
// the in-memory implementation exists only so local development works without a database.
import type { DrawingDocument, EstimateRevision, EstimateSettings, PriceRecord, Project, QuantityLine } from '../domain/types';
import type { EstimateAnswers } from '../estimator/geometry';
import type { PlanReading } from '../../supabase/functions/_shared/planReading.ts';

/** Working state stored in projects.draft. */
export interface ProjectDraft {
  project: Project;
  documents: DrawingDocument[];
  quantities: QuantityLine[];
  settings: EstimateSettings;
  /** The plain-language answers the materials list is generated from. */
  answers?: EstimateAnswers;
  /** What was read from the uploaded plan, kept so it can be shown again. Suggestions only. */
  planReading?: PlanReading;
}
export type ProjectStatus = 'draft' | 'needs-review' | 'ready';
export interface ProjectSummary { id: string; name: string; country: string; currency: string; status: ProjectStatus; updatedAt: string; version: number; floorArea: number | null; buildingUse: string; revisions: number }
export interface LoadedProject { id: string; version: number; updatedAt: string; draft: ProjectDraft }
export type SaveOutcome = { kind: 'saved'; version: number; updatedAt: string } | { kind: 'conflict' };
export interface RevisionSummary { id: string; revisionNumber: number; total: number; currency: string; createdAt: string }

export class RepositoryError extends Error {
  constructor(message: string, readonly retryable = true) { super(message); this.name = 'RepositoryError'; }
}

export interface Repository {
  listProjects(): Promise<ProjectSummary[]>;
  createProject(draft: ProjectDraft): Promise<LoadedProject>;
  loadProject(id: string): Promise<LoadedProject>;
  saveDraft(id: string, expectedVersion: number, draft: ProjectDraft, status: ProjectStatus): Promise<SaveOutcome>;
  deleteProject(id: string): Promise<void>;
  listRevisions(projectId: string): Promise<RevisionSummary[]>;
  saveRevision(projectId: string, revision: EstimateRevision): Promise<EstimateRevision>;
  loadPrices(): Promise<PriceRecord[]>;
  savePrices(prices: PriceRecord[]): Promise<void>;
  uploadDrawing(projectId: string, file: File): Promise<DrawingDocument>;
  removeDrawing(projectId: string, document: DrawingDocument): Promise<void>;
}

export const statusForDraft = (complete: boolean, hasQuantities: boolean): ProjectStatus => (complete ? 'ready' : hasQuantities ? 'needs-review' : 'draft');
