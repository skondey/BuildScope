// Drafts come back from the database as untrusted JSON. Normalise before the UI touches them,
// so a corrupt or hand-edited row degrades to safe defaults instead of crashing or injecting values.
import type { Currency, EstimateSettings, Project } from '../domain/types';
import type { ProjectDraft } from './repository';

const CURRENCIES: Currency[] = ['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES', 'ZAR'];
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number, fallback = '') => (typeof value === 'string' ? value.slice(0, max) : fallback);
const num = (value: unknown, min: number, max: number, fallback: number) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback);
const optionalNum = (value: unknown, min: number, max: number) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null);

export const defaultSettings = (today: string): EstimateSettings => ({
  charges: { deliveryPercent: 0, taxPercent: 0, taxBase: 'materials-labor-equipment-delivery', overheadPercent: 0, overheadBase: 'pre-overhead', contingencyPercent: 5, contingencyBase: 'pre-contingency' },
  estimateDate: today,
  calculationVersion: '1.0.0',
});

export function normalizeProject(raw: unknown, id: string, row: { name: string; country: string; currency: string; created_at?: string; updated_at?: string }): Project {
  const p = isObject(raw) ? raw : {};
  const currency = CURRENCIES.includes(row.currency as Currency) ? (row.currency as Currency) : 'USD';
  return {
    id, name: row.name, country: row.country, currency,
    region: text(p.region, 120), units: p.units === 'imperial' ? 'imperial' : 'metric',
    buildingUse: text(p.buildingUse, 60, 'Residential'), floors: optionalNum(p.floors, 1, 500), floorArea: optionalNum(p.floorArea, 0, 10_000_000),
    quality: p.quality === 'basic' || p.quality === 'premium' ? p.quality : 'standard',
    structuralSystem: text(p.structuralSystem, 120), includeFurnishing: p.includeFurnishing === true,
    furnishingRooms: Array.isArray(p.furnishingRooms) ? p.furnishingRooms.filter((r): r is string => typeof r === 'string').slice(0, 50).map((r) => r.slice(0, 80)) : [],
    furnishingAllowance: num(p.furnishingAllowance, 0, 1_000_000_000, 0), furnishingNote: text(p.furnishingNote, 500),
    createdAt: row.created_at ?? new Date().toISOString(), updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

export function normalizeDraft(raw: unknown, id: string, row: Parameters<typeof normalizeProject>[2], today: string): ProjectDraft {
  const d = isObject(raw) ? raw : {};
  const settings = isObject(d.settings) && isObject((d.settings as Record<string, unknown>).charges) ? (d.settings as unknown as EstimateSettings) : defaultSettings(today);
  return {
    project: normalizeProject(d.project, id, row),
    documents: Array.isArray(d.documents) ? (d.documents as ProjectDraft['documents']).slice(0, 200) : [],
    quantities: Array.isArray(d.quantities) ? (d.quantities as ProjectDraft['quantities']).slice(0, 5000) : [],
    settings,
  };
}
