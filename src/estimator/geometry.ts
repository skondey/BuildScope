// Turns simple answers into a planning-level building shape. These are documented assumptions, not
// measurements. When the user has a plan, they replace the floor area with the real figure.
import type { RoofType, WallType } from './countries';

export type BuildingUse = 'house' | 'apartments' | 'commercial';
export type FloorFinish = 'tiles' | 'wood' | 'concrete';
export type Quality = 'basic' | 'standard' | 'premium';

export interface EstimateAnswers {
  country: string;
  use: BuildingUse;
  /** Total floor area of all floors in square metres. Null means "not sure": estimated from bedrooms. */
  floorAreaM2: number | null;
  storeys: number;
  bedrooms: number;
  bathrooms: number;
  walls: WallType;
  roof: RoofType;
  floorFinish: FloorFinish;
  ceiling: boolean;
  /** Optional overrides. Null means "work it out for me". */
  windows: number | null;
  doors: number | null;
  quality: Quality;
  /** Overall outer size of the building in metres, if known (from the plan or the user). */
  lengthM?: number | null;
  widthM?: number | null;
  /** Where the floor area came from. Shown in the list so people know which numbers were read from their plan. */
  areaSource?: 'user' | 'plan';
}

export interface Geometry {
  areaKnown: boolean;
  area: number; storeys: number; bedrooms: number; bathrooms: number; rooms: number;
  footprint: number; width: number; length: number; perimeter: number; wallHeight: number;
  intLenPerStorey: number;
  windows: number; doorsExternal: number; doorsInternal: number;
  extNet: number; intNet: number;
  roofArea: number; roofPlan: number; ridgeLen: number;
  foundLen: number; foundWidth: number;
  lights: number; sockets: number;
}

export const ASSUMPTIONS = {
  aspect: 1.5, windowM2: 1.44, doorM2: 1.89,
  wallHeightMasonry: 2.8, wallHeightTimber: 2.5,
  internalWallPerM2: { house: 0.45, apartments: 0.5, commercial: 0.25 },
  roofSlope: { metal: 1.15, tiles: 1.3, shingles: 1.25, slab: 1.0 } as Record<RoofType, number>,
} as const;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const whole = (n: number, fallback: number) => (Number.isFinite(n) ? Math.round(n) : fallback);

export function deriveGeometry(a: EstimateAnswers): Geometry {
  const storeys = clamp(whole(a.storeys, 1), 1, 10);
  const bedrooms = clamp(whole(a.bedrooms, 0), 0, 60);
  const bathrooms = clamp(whole(a.bathrooms, 0), 0, 60);
  const dim = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) && v >= 2 && v <= 1000 ? v : null);
  const dimA = dim(a.lengthM), dimB = dim(a.widthM);
  const hasOuterSize = dimA !== null && dimB !== null;
  const areaGiven = a.floorAreaM2 !== null && a.floorAreaM2 !== undefined && Number.isFinite(a.floorAreaM2) && a.floorAreaM2 > 0;
  // The real outer size gives the real footprint and perimeter. Without it, a rectangle 1.5 times as long as wide is assumed.
  const area = areaGiven ? clamp(a.floorAreaM2 as number, 10, 1_000_000) : hasOuterSize ? (dimA as number) * (dimB as number) * storeys : Math.max(30, 40 + 25 * bedrooms);
  const areaKnown = areaGiven || hasOuterSize;
  const footprint = hasOuterSize ? (dimA as number) * (dimB as number) : area / storeys;
  const length = hasOuterSize ? Math.max(dimA as number, dimB as number) : Math.sqrt(footprint / ASSUMPTIONS.aspect) * ASSUMPTIONS.aspect;
  const width = hasOuterSize ? Math.min(dimA as number, dimB as number) : Math.sqrt(footprint / ASSUMPTIONS.aspect);
  const perimeter = 2 * (width + length);
  const wallHeight = a.walls === 'timber' ? ASSUMPTIONS.wallHeightTimber : ASSUMPTIONS.wallHeightMasonry;
  const intLenPerStorey = footprint * ASSUMPTIONS.internalWallPerM2[a.use];
  const rooms = bedrooms + bathrooms + 2;

  const defaultWindows = Math.max(2, bedrooms + bathrooms + 2);
  const doorsOverride = a.doors !== null && Number.isFinite(a.doors) ? clamp(whole(a.doors, 0), 1, 500) : null;
  const doorsExternal = doorsOverride === null ? 2 : Math.min(2, doorsOverride);
  const doorsInternal = doorsOverride === null ? bedrooms + bathrooms + 1 : Math.max(0, doorsOverride - doorsExternal);
  const windows = a.windows !== null && Number.isFinite(a.windows) ? clamp(whole(a.windows, 0), 0, 1000) : defaultWindows;

  const extNet = Math.max(0, perimeter * storeys * wallHeight - windows * ASSUMPTIONS.windowM2 - doorsExternal * ASSUMPTIONS.doorM2);
  const intNet = Math.max(0, intLenPerStorey * storeys * wallHeight - doorsInternal * ASSUMPTIONS.doorM2);

  const roofPlan = footprint + perimeter / 2 + 1;
  const roofArea = (a.roof === 'slab' ? footprint : roofPlan) * ASSUMPTIONS.roofSlope[a.roof];

  const commercial = a.use === 'commercial';
  const lights = commercial ? Math.ceil(area / 10) : rooms * 2;
  const sockets = commercial ? Math.ceil(area / 8) : bedrooms * 3 + bathrooms + 10;

  return {
    areaKnown, area, storeys, bedrooms, bathrooms, rooms, footprint, width, length, perimeter, wallHeight, intLenPerStorey,
    windows, doorsExternal, doorsInternal, extNet, intNet, roofArea, roofPlan, ridgeLen: length + 0.5,
    foundLen: perimeter + 0.4 * intLenPerStorey, foundWidth: a.walls === 'timber' ? 0.4 : 0.6 + 0.1 * (storeys - 1), lights, sockets,
  };
}
