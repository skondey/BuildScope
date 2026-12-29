// Blank project and settings used when a new project is created.
import type { ChargeSettings, EstimateSettings, Project } from '../domain/types';

export const blankProject = (): Project => ({
  id: crypto.randomUUID(), name: '', country: '', region: '', currency: 'USD', units: 'metric', buildingUse: 'Residential',
  floors: null, floorArea: null, quality: 'standard', structuralSystem: '', includeFurnishing: false, furnishingRooms: [],
  furnishingAllowance: 0, furnishingNote: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
});

export const defaultCharges: ChargeSettings = {
  deliveryPercent: 0, taxPercent: 0, taxBase: 'materials-labor-equipment-delivery', overheadPercent: 0, overheadBase: 'pre-overhead',
  contingencyPercent: 5, contingencyBase: 'pre-contingency', laborPercent: 0,
};

export const initialSettings = (today = new Date().toISOString().slice(0, 10)): EstimateSettings => ({ charges: defaultCharges, estimateDate: today, calculationVersion: '2.0.0' });
