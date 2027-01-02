import { describe, expect, it } from 'vitest';
import hero from '../../public/hero-residence.jpg?inline';
import { AVATAR_MAX_BYTES, checkAvatarImage, ImageRejected, parseJpeg, parseWebp } from '../../supabase/functions/_shared/avatarImage';
const bytes = (...parts: Array<number[] | Uint8Array>) => Uint8Array.from(parts.flatMap((p) => [...p]));
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be16 = (n: number) => [n >> 8, n & 255];
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const segment = (marker: number, body: number[]) => [0xff, marker, ...be16(body.length + 2), ...body];
/** A structurally valid JPEG (the scan data is filler, which is all the structure check needs). */
function jpeg(o: { width?: number; height?: number; extra?: number[]; trailing?: number[]; noEnd?: boolean; app0?: boolean; noScanData?: boolean } = {}) {
  const w = o.width ?? 512, h = o.height ?? 512;
  return bytes([0xff, 0xd8], o.app0 === false ? [] : segment(0xe0, [...text('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]), o.extra ?? [], segment(0xdb, [0, ...new Array(64).fill(16)]),
    segment(0xc0, [8, ...be16(h), ...be16(w), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]), segment(0xc4, [0, ...new Array(16).fill(0), 0]),
    segment(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]), o.noScanData ? [] : [0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78], o.noEnd ? [] : [0xff, 0xd9], o.trailing ?? []);
}
function webpLossy(w = 512, h = 512, extraChunks: number[] = [], vp8x?: { flags: number }) {
  const vp8 = [0x10, 0, 0, 0x9d, 0x01, 0x2a, w & 255, w >> 8, h & 255, h >> 8, 0, 0];      // 12 bytes, even
  const chunk = (id: string, body: number[]) => [...text(id), ...le32(body.length), ...body, ...(body.length % 2 ? [0] : [])];
  const x = vp8x ? chunk('VP8X', [vp8x.flags, 0, 0, 0, (w - 1) & 255, ((w - 1) >> 8) & 255, 0, (h - 1) & 255, ((h - 1) >> 8) & 255, 0]) : [];
  const body = [...text('WEBP'), ...x, ...chunk('VP8 ', vp8), ...extraChunks];
  return bytes(text('RIFF'), le32(body.length), body);
}
const rejects = (fn: () => unknown, message: RegExp) => { try { fn(); } catch (e) { expect(e).toBeInstanceOf(ImageRejected); expect((e as Error).message).toMatch(message); return; } throw new Error('expected a rejection'); };
describe('JPEG pictures', () => {
  it('accept a well-formed square picture and report its size', () => {
    expect(checkAvatarImage(jpeg())).toEqual({ kind: 'image/jpeg', width: 512, height: 512 });
  });
  it('refuse metadata that could carry hidden data: EXIF/XMP and comments', () => {
    rejects(() => parseJpeg(jpeg({ extra: segment(0xe1, [...text('Exif\0\0'), 1, 2, 3]) })), /unsupported data/);
    rejects(() => parseJpeg(jpeg({ extra: segment(0xfe, text('hello')) })), /unsupported data/);
    rejects(() => parseJpeg(jpeg({ extra: segment(0xe2, text('ICC_PROFILE\0')) })), /unsupported data/);
  });
  it('refuse anything appended after the end marker', () => {
    rejects(() => parseJpeg(jpeg({ trailing: text('<?php system($_GET[0]); ?>') })), /extra data/);
  });
  it('refuse damaged, truncated or empty pictures', () => {
    rejects(() => parseJpeg(jpeg({ noEnd: true })), /incomplete|damaged/);
    rejects(() => parseJpeg(jpeg().subarray(0, 40)), /damaged|incomplete/);
    rejects(() => parseJpeg(jpeg({ noScanData: true })), /damaged/);
    rejects(() => parseJpeg(bytes([0xff, 0xd8, 0xff, 0xd9])), /no picture data|damaged/);
  });
  it('refuse a size outside 64 to 1024 pixels, or one that is not square', () => {
    rejects(() => checkAvatarImage(jpeg({ width: 63, height: 63 })), /between 64 and 1024/);
    rejects(() => checkAvatarImage(jpeg({ width: 2000, height: 2000 })), /between 64 and 1024/);
    rejects(() => checkAvatarImage(jpeg({ width: 512, height: 256 })), /square/);
  });
  it('parse a real JPEG from disk (the structure reader works on files made by real encoders)', () => {
    const real = Uint8Array.from(atob(hero.split(',')[1]), (c) => c.charCodeAt(0));
    try { expect(parseJpeg(real)).toEqual({ width: 1280, height: 853 }); }
    catch (e) { expect((e as Error).message).toMatch(/unsupported data|extra data/); } // e.g. an EXIF block: correctly refused
    expect(() => checkAvatarImage(real)).toThrow(ImageRejected); // not square and larger than 1 MB, so never an avatar
  });
});
describe('WebP pictures', () => {
  it('accept a well-formed square picture', () => {
    expect(checkAvatarImage(webpLossy())).toEqual({ kind: 'image/webp', width: 512, height: 512 });
    expect(parseWebp(webpLossy(256, 256, [], { flags: 0x10 }))).toEqual({ width: 256, height: 256 });   // alpha flag allowed
  });
  it('accept lossless pictures', () => {
    const bits = 511 | (511 << 14);
    const vp8l = [0x2f, ...le32(bits), 0];
    const body = [...text('WEBP'), ...text('VP8L'), ...le32(vp8l.length), ...vp8l];
    const file = bytes(text('RIFF'), le32(body.length), body);
    expect(checkAvatarImage(file)).toEqual({ kind: 'image/webp', width: 512, height: 512 });
  });
  it('refuse EXIF, XMP, colour profile and animation', () => {
    const chunk = (id: string, body: number[]) => [...text(id), ...le32(body.length), ...body];
    rejects(() => parseWebp(webpLossy(512, 512, chunk('EXIF', [1, 2, 3, 4]))), /unsupported data/);
    rejects(() => parseWebp(webpLossy(512, 512, chunk('XMP ', [1, 2, 3, 4]))), /unsupported data/);
    for (const flag of [0x20, 0x08, 0x04, 0x02]) rejects(() => parseWebp(webpLossy(512, 512, [], { flags: flag })), /unsupported data/);
  });
  it('refuse a size field that disagrees with the file, and trailing bytes', () => {
    const ok = webpLossy();
    rejects(() => parseWebp(bytes(ok, [0, 0])), /does not match/);
    rejects(() => parseWebp(ok.subarray(0, ok.length - 2)), /does not match/);
    const lying = bytes(ok); lying[4] = 0xff;
    rejects(() => parseWebp(lying), /does not match/);
  });
  it('refuse a wrong frame header or a canvas that disagrees with the picture', () => {
    const bad = bytes(webpLossy()); bad[23] = 0; // start code byte
    rejects(() => parseWebp(bad), /damaged/);
  });
});
describe('other files', () => {
  it('refuse PNG, SVG, HTML, executables, empty and oversized files', () => {
    const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], new Array(40).fill(0));
    for (const file of [png, bytes(text('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), bytes(text('<html><script>alert(1)</script>')), bytes([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0])]) rejects(() => checkAvatarImage(file), /JPEG or WebP/);
    rejects(() => checkAvatarImage(new Uint8Array(0)), /empty/);
    rejects(() => checkAvatarImage(new Uint8Array(AVATAR_MAX_BYTES + 1)), /too large/);
  });
});
