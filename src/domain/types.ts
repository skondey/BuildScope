// Domain types shared by takeoff, pricing, calculation, persistence, and exports.
/** ISO 4217 code such as GHS, USD or EUR. Any valid three-letter code is accepted. */
export type Currency = string;
export const isCurrencyCode = (value: string): boolean => /^[A-Z]{3}$/.test(value);
export type Unit = 'm' | 'm2' | 'm3' | 'kg' | 't' | 'l' | 'each' | 'bag' | 'hr' | 'allowance';
export type QuantityOrigin = 'drawn-fact' | 'calculated' | 'user-entered' | 'provisional-allowance';
export type ReviewStatus = 'review-needed' | 'reviewed' | 'unresolved';
export type VerificationStatus = 'verified' | 'user-imported' | 'demonstration' | 'provisional';

export interface Project {
  id: string;
  name: string;
  country: string;
  region: string;
  currency: Currency;
  units: 'metric' | 'imperial';
  buildingUse: string;
  floors: number | null;
  floorArea: number | null;
  quality: 'basic' | 'standard' | 'premium';
  structuralSystem: string;
  includeFurnishing: boolean;
  furnishingRooms: string[];
  furnishingAllowance: number;
  furnishingNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface DrawingDocument {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  pageCount: number | null;
  status: 'uploaded' | 'processing' | 'ready' | 'failed';
  extractionMode: 'offline-sample' | 'text-adapter' | 'not-run';
  error?: string;
}

export interface QuantityLine {
  id: string;
  section: string;
  description: string;
  specification: string;
  quantity: number | null;
  unit: Unit;
  wastePercent: number;
  quantityOrigin: QuantityOrigin;
  sourceDocument?: string;
  sourcePage?: number;
  drawingReference?: string;
  formula: string;
  assumptions: string;
  reviewStatus: ReviewStatus;
  priceId?: string;
  /** Stable id of the material (for example 'cement-50kg'), used to remember prices between projects. */
  materialKey?: string;
  /** The user removed this item from the estimate. Excluded items are kept but never priced or totalled. */
  excluded?: boolean;
  laborRate?: number;
  equipmentRate?: number;
  price?: PriceRecord;
}

export interface PriceRecord {
  id: string;
  description: string;
  specification: string;
  grade: string;
  purchaseUnit: Unit;
  country: string;
  region: string;
  currency: Currency;
  rate: number;
  sourceReference: string;
  effectiveDate: string;
  retrievedAt: string;
  taxIncluded: boolean;
  deliveryIncluded: boolean;
  verificationStatus: VerificationStatus;
  minOrder: number;
  packSize: number;
  materialKey?: string;
  /** For web estimates: the page the price came from, the words it was read from, and how much to trust it. */
  sourceUrl?: string;
  evidence?: string;
  confidence?: 'medium' | 'low';
  /** 'web' = read from a page. 'estimate' = AI reference price for the country, with a range and no source page. */
  basis?: 'web' | 'estimate';
  rateLow?: number;
  rateHigh?: number;
}

export interface ChargeSettings {
  deliveryPercent: number;
  taxPercent: number;
  taxBase: 'materials-labor-equipment-delivery' | 'materials-only' | 'subtotal-before-tax';
  overheadPercent: number;
  overheadBase: 'pre-overhead' | 'materials-labor';
  contingencyPercent: number;
  contingencyBase: 'pre-contingency' | 'materials-labor-equipment';
  /** Workmanship allowance as a percentage of materials. Optional so older saved drafts still load. */
  laborPercent?: number;
  /** Labour and equipment as amounts in the project currency. Left out when the user does not know them. */
  laborAmount?: number;
  equipmentAmount?: number;
}

export interface EstimateSettings {
  charges: ChargeSettings;
  estimateDate: string;
  calculationVersion: string;
}

export interface EstimateTotals {
  materials: number;
  labor: number;
  equipment: number;
  furnishing: number;
  delivery: number;
  taxes: number;
  overhead: number;
  contingency: number;
  total: number;
  complete: boolean;
  missing: string[];
}

export interface EstimateRevision {
  id: string;
  projectId: string;
  revisionNumber: number;
  createdAt: string;
  project: Project;
  documents: DrawingDocument[];
  quantities: QuantityLine[];
  prices: PriceRecord[];
  settings: EstimateSettings;
  totals: EstimateTotals;
}
