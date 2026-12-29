// Drafts come back from the database as untrusted JSON. Normalise before the UI touches them,
// so a corrupt or hand-edited row degrades to safe defaults instead of crashing or injecting values.
import type { Currency, EstimateSettings, Project } from '../domain/types';
import { defaultAnswers } from '../estimator/engine';
import { validatePlanReading } from '../../supabase/functions/_shared/planReading.ts';
import type { EstimateAnswers } from '../estimator/geometry';
import type { ProjectDraft } from './repository';

const CURRENCIES: Currency[] = ['GHS', 'USD', 'EUR', 'GBP', 'NGN', 'KES', 'ZAR'];
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number, fallback = '') => (typeof value === 'string' ? value.slice(0, max) : fallback);
const num = (value: unknown, min: number, max: number, fallback: number) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback);
const optionalNum = (value: unknown, min: number, max: number) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null);

const USES = ['house', 'apartments', 'commercial'];
const WALLS = ['blocks', 'bricks', 'timber'];
const ROOFS = ['metal', 'tiles', 'shingles', 'slab'];
const FLOORS = ['tiles', 'wood', 'concrete'];
const QUALITIES = ['basic', 'standard', 'premium'];

/** Answers are untrusted JSON from the database. Anything invalid falls back to the country default. */
export function normalizeAnswers(raw: unknown, country: string): EstimateAnswers {
  const base = defaultAnswers(country);
  if (!isObject(raw)) return base;
  const pick = <T extends string>(v: unknown, allowed: string[], fallback: T): T => (typeof v === 'string' && allowed.includes(v) ? (v as T) : fallback);
  const count = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback);
  return {
    country,
    use: pick(raw.use, USES, base.use), walls: pick(raw.walls, WALLS, base.walls), roof: pick(raw.roof, ROOFS, base.roof),
    floorFinish: pick(raw.floorFinish, FLOORS, base.floorFinish), quality: pick(raw.quality, QUALITIES, base.quality),
    floorAreaM2: optionalNum(raw.floorAreaM2, 1, 1_000_000), storeys: count(raw.storeys, 1, 10, 1),
    bedrooms: count(raw.bedrooms, 0, 60, base.bedrooms), bathrooms: count(raw.bathrooms, 0, 60, base.bathrooms),
    ceiling: raw.ceiling !== false,
    windows: raw.windows == null ? null : count(raw.windows, 0, 1000, 0), doors: raw.doors == null ? null : count(raw.doors, 1, 500, 1),
    lengthM: optionalNum(raw.lengthM, 2, 1000), widthM: optionalNum(raw.widthM, 2, 1000),
    areaSource: raw.areaSource === 'plan' ? 'plan' : 'user',
  };
}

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
    answers: normalizeAnswers(d.answers, row.country),
    planReading: isObject(d.planReading) ? validatePlanReading(d.planReading) : undefined,
  };
}
