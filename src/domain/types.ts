// Domain types shared by takeoff, pricing, calculation, persistence, and exports.
export type Currency = 'GHS' | 'USD' | 'EUR' | 'GBP' | 'NGN' | 'KES' | 'ZAR';
export type Unit = 'm' | 'm2' | 'm3' | 'kg' | 't' | 'each' | 'bag' | 'hr' | 'allowance';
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
}

export interface ChargeSettings {
  deliveryPercent: number;
  taxPercent: number;
  taxBase: 'materials-labor-equipment-delivery' | 'materials-only' | 'subtotal-before-tax';
  overheadPercent: number;
  overheadBase: 'pre-overhead' | 'materials-labor';
  contingencyPercent: number;
  contingencyBase: 'pre-contingency' | 'materials-labor-equipment';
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
