// Client-side upload validation and explicit offline extraction adapter boundary.
import type { DrawingDocument } from './types';
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];
export function validatePlanFile(file: Pick<File, 'name' | 'size' | 'type'>): string[] {
  const errors: string[] = [];
  if (!ACCEPTED_TYPES.includes(file.type)) errors.push('Use a multi-page PDF, PNG, or JPEG architectural plan.');
  if (file.size > MAX_FILE_BYTES) errors.push('Files must be 25 MB or smaller.');
  if (file.size === 0) errors.push('The selected file is empty.');
  return errors;
}
export function documentFromFile(file: File): DrawingDocument {
  return { id: `doc-${crypto.randomUUID()}`, name: file.name, sizeBytes: file.size, mimeType: file.type, pageCount: file.type === 'application/pdf' ? null : 1, status: 'uploaded', extractionMode: 'not-run' };
}
/** The real server adapter must perform bounded PDF/image extraction and schema validation. */
export async function runOfflineExtraction(document: DrawingDocument): Promise<DrawingDocument> {
  await new Promise((resolve) => setTimeout(resolve, 250));
  return { ...document, status: 'ready', extractionMode: 'offline-sample', pageCount: document.pageCount ?? 2 };
}
