// Server-side check of a profile picture. Pure code (no Deno APIs), so it is unit tested.
// The browser already re-encodes every picture to a square JPEG or WebP. This repeats the checks on the server,
// because a direct API call can skip the browser. It reads the file's structure byte by byte:
//   - the real type comes from the bytes, never from the name or declared type
//   - every segment or chunk must fit exactly inside the file, with nothing left over at the end
//   - metadata (EXIF, XMP, comments, colour profiles, animation) is refused, so nothing hidden rides along
//   - the size declared inside the image must be a square between 64 and 1024 pixels
// It does not decode the pixels themselves. The stored copy is only ever served back to its owner as an image.
export type ImageKind = 'image/jpeg' | 'image/webp';
export interface CheckedImage { kind: ImageKind; width: number; height: number }
export class ImageRejected extends Error { constructor(message: string) { super(message); this.name = 'ImageRejected'; } }
export const AVATAR_MIN = 64;
export const AVATAR_MAX = 1024;
export const AVATAR_MAX_BYTES = 1024 * 1024;
const reject = (message: string): never => { throw new ImageRejected(message); };
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
const u16be = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const u32le = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
const u24le = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
function checkSize(width: number, height: number) {
  if (width < AVATAR_MIN || height < AVATAR_MIN || width > AVATAR_MAX || height > AVATAR_MAX) reject(`The picture must be between ${AVATAR_MIN} and ${AVATAR_MAX} pixels.`);
  if (width !== height) reject('The picture must be square.');
}
/** JPEG: JFIF header only, baseline or progressive, one frame, and the file ends right after the end marker. */
export function parseJpeg(b: Uint8Array): { width: number; height: number } {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) reject('This is not a JPEG image.');
  let at = 2, frame: { width: number; height: number } | null = null, scans = 0, sawApp0 = false;
  const SOF = new Set([0xc0, 0xc1, 0xc2]);
  while (at < b.length) {
    if (b[at] !== 0xff) reject('The JPEG is damaged.');
    while (b[at] === 0xff && at < b.length) at++;             // fill bytes
    const marker = b[at++];
    if (marker === 0xd9) {                                      // end of image
      if (!frame || scans === 0) reject('The JPEG has no picture data.');
      if (at !== b.length) reject('The JPEG has extra data after the image.');
      return frame!;
    }
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) reject('The JPEG is damaged.');
    if (at + 2 > b.length) reject('The JPEG is damaged.');
    const length = u16be(b, at);
    if (length < 2 || at + length > b.length) reject('The JPEG is damaged.');
    const body = at + 2, end = at + length;
    if (marker === 0xe0) {
      if (sawApp0 || ascii(b, body, Math.min(body + 5, end)) !== 'JFIF\0') reject('The JPEG has unsupported data.');
      sawApp0 = true;
    } else if (SOF.has(marker)) {
      if (frame) reject('The JPEG has more than one frame.');
      if (length < 8 || b[body] !== 8 || (b[body + 5] !== 1 && b[body + 5] !== 3)) reject('The JPEG uses an unsupported format.');
      frame = { height: u16be(b, body + 1), width: u16be(b, body + 3) };
    } else if (marker === 0xda) {                               // start of scan, then entropy-coded data
      if (!frame) reject('The JPEG is damaged.');
      scans++;
      at = end;
      const dataStart = at;
      while (at < b.length) {
        if (b[at] === 0xff && b[at + 1] !== 0x00 && !(b[at + 1] >= 0xd0 && b[at + 1] <= 0xd7) && b[at + 1] !== 0xff) break;
        at++;
      }
      if (at === dataStart || at >= b.length) reject('The JPEG is damaged.');
      continue;
    } else if (marker !== 0xdb && marker !== 0xc4 && marker !== 0xdd) {
      reject('The JPEG has unsupported data.');                 // EXIF/XMP (APP1), comments, other frame types...
    }
    at = end;
  }
  return reject('The JPEG is incomplete.');
}
/** WebP: RIFF size must match the file, only image chunks (plus alpha), no EXIF, XMP, ICC or animation. */
export function parseWebp(b: Uint8Array): { width: number; height: number } {
  if (b.length < 20 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 12) !== 'WEBP') reject('This is not a WebP image.');
  if (u32le(b, 4) + 8 !== b.length || b.length % 2 !== 0) reject('The WebP file size does not match its header.');
  let at = 12, size: { width: number; height: number } | null = null, canvas: { width: number; height: number } | null = null, images = 0;
  while (at < b.length) {
    if (at + 8 > b.length) reject('The WebP is damaged.');
    const id = ascii(b, at, at + 4), length = u32le(b, at + 4), body = at + 8, end = body + length;
    if (end > b.length) reject('The WebP is damaged.');
    if (id === 'VP8X') {
      if (at !== 12 || length !== 10) reject('The WebP is damaged.');
      if (b[body] & 0b00101110) reject('The WebP has unsupported data.');       // ICC profile, EXIF, XMP or animation flag
      canvas = { width: u24le(b, body + 4) + 1, height: u24le(b, body + 7) + 1 };
    } else if (id === 'VP8 ') {
      if (length < 10 || (b[body] & 1) !== 0 || b[body + 3] !== 0x9d || b[body + 4] !== 0x01 || b[body + 5] !== 0x2a) reject('The WebP is damaged.');
      size = { width: (b[body + 6] | (b[body + 7] << 8)) & 0x3fff, height: (b[body + 8] | (b[body + 9] << 8)) & 0x3fff };
      images++;
    } else if (id === 'VP8L') {
      if (length < 5 || b[body] !== 0x2f) reject('The WebP is damaged.');
      const bits = u32le(b, body + 1);
      size = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
      images++;
    } else if (id !== 'ALPH') {
      reject('The WebP has unsupported data.');
    }
    at = end + (length % 2);
  }
  if (at !== b.length || images !== 1 || !size) reject('The WebP is damaged.');
  if (canvas && (canvas.width !== size!.width || canvas.height !== size!.height)) reject('The WebP is damaged.');
  return size!;
}
/** Identify and check a picture. Throws ImageRejected with a message that is safe to show. */
export function checkAvatarImage(bytes: Uint8Array): CheckedImage {
  if (bytes.length === 0) reject('The file is empty.');
  if (bytes.length > AVATAR_MAX_BYTES) reject('The picture is too large.');
  let kind: ImageKind, size: { width: number; height: number };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) { kind = 'image/jpeg'; size = parseJpeg(bytes); }
  else if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') { kind = 'image/webp'; size = parseWebp(bytes); }
  else return reject('Use a JPEG or WebP picture.');
  checkSize(size.width, size.height);
  return { kind, ...size };
}
export const extensionFor = (kind: ImageKind) => (kind === 'image/webp' ? 'webp' : 'jpg');
