// File type checks for plan reading. The declared type is not trusted: the first bytes must match it.
export type PlanKind = 'application/pdf' | 'image/png' | 'image/jpeg';

export function sniffKind(bytes: Uint8Array): PlanKind | null {
  const startsWith = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (bytes.length > 8 && startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';            // %PDF-
  if (bytes.length > 8 && startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (bytes.length > 8 && startsWith([0xff, 0xd8, 0xff])) return 'image/jpeg';
  return null;
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;     // the AI service limit for one image
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
