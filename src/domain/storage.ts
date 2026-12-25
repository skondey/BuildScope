// Local persistence for the offline demo. A production adapter must replace this with authenticated server storage.
import type { EstimateRevision, PriceRecord, Project } from './types';
const PROJECT_KEY = 'buildwise-projects-v1'; const REVISION_KEY = 'buildwise-revisions-v1'; const PRICE_KEY = 'buildwise-prices-v1';
const read = <T>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) || '') as T; } catch { return fallback; } };
export const getProjects = (): Project[] => read<Project[]>(PROJECT_KEY, []);
export const saveProject = (project: Project): void => localStorage.setItem(PROJECT_KEY, JSON.stringify([project, ...getProjects().filter((item) => item.id !== project.id)]));
export const getRevisions = (projectId: string): EstimateRevision[] => read<EstimateRevision[]>(REVISION_KEY, []).filter((revision) => revision.projectId === projectId);
export const saveRevision = (revision: EstimateRevision): void => localStorage.setItem(REVISION_KEY, JSON.stringify([revision, ...read<EstimateRevision[]>(REVISION_KEY, []).filter((item) => item.id !== revision.id)]));
export const getPrices = (): PriceRecord[] => read<PriceRecord[]>(PRICE_KEY, []);
export const savePrices = (prices: PriceRecord[]): void => localStorage.setItem(PRICE_KEY, JSON.stringify([...prices, ...getPrices().filter((existing) => !prices.some((price) => price.id === existing.id))]));
