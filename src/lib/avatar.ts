// Profile-picture preparation. The file's real content is identified from its bytes (not its name or
// declared type), decoded, cropped to a square and re-encoded, which drops EXIF/location metadata and
// any trailing payload. SVG and other formats are refused. The storage bucket enforces size and type again.
export const AVATAR_MAX_BYTES = 4 * 1024 * 1024;
export const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const AVATAR_MIN_SIDE = 64;
export const AVATAR_MAX_SIDE = 8000;
export const AVATAR_OUTPUT_SIDE = 512;
export type AvatarType = (typeof AVATAR_TYPES)[number];
export class AvatarError extends Error { constructor(message: string) { super(message); this.name = 'AvatarError'; } }
const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
/** Identify PNG, JPEG or WebP from the first bytes of a file. */
export function sniffImageType(bytes: Uint8Array): AvatarType | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG' && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
/** Checks everything that can be known before decoding. Returns the detected type. */
export async function checkAvatarFile(file: Pick<File, 'size' | 'type' | 'slice'>): Promise<AvatarType> {
  if (file.size <= 0) throw new AvatarError('That file is empty.');
  if (file.size > AVATAR_MAX_BYTES) throw new AvatarError('Choose an image up to 4 MB.');
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const detected = sniffImageType(head);
  if (!detected) throw new AvatarError('Choose a PNG, JPEG or WebP image.');
  if (file.type && file.type !== detected) throw new AvatarError('That file is not the image type it claims to be.');
  return detected;
}
export function checkAvatarSize(width: number, height: number) {
  if (width < AVATAR_MIN_SIDE || height < AVATAR_MIN_SIDE) throw new AvatarError(`Choose an image at least ${AVATAR_MIN_SIDE} by ${AVATAR_MIN_SIDE} pixels.`);
  if (width > AVATAR_MAX_SIDE || height > AVATAR_MAX_SIDE) throw new AvatarError(`Choose an image no larger than ${AVATAR_MAX_SIDE} pixels on either side.`);
}
const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
/** Validates, decodes and re-encodes a picture as a 512 px square. */
export async function prepareAvatar(file: File): Promise<{ blob: Blob; type: 'image/webp' | 'image/jpeg' }> {
  await checkAvatarFile(file);
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new AvatarError('That file could not be read as an image.'); }
  try {
    checkAvatarSize(bitmap.width, bitmap.height);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = AVATAR_OUTPUT_SIDE;
    const context = canvas.getContext('2d');
    if (!context) throw new AvatarError('Your browser cannot prepare pictures. Try another browser.');
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_OUTPUT_SIDE, AVATAR_OUTPUT_SIDE);
    const webp = await toBlob(canvas, 'image/webp', 0.85);
    if (webp && webp.type === 'image/webp') return { blob: webp, type: 'image/webp' };
    const jpeg = await toBlob(canvas, 'image/jpeg', 0.9);
    if (jpeg) return { blob: jpeg, type: 'image/jpeg' };
    throw new AvatarError('The picture could not be prepared. Try a different image.');
  } finally { bitmap.close?.(); }
}
