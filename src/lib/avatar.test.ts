import { describe, expect, it } from 'vitest';
import { AVATAR_MAX_BYTES, AvatarError, checkAvatarFile, checkAvatarSize, sniffImageType } from './avatar';
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0];
const WEBP = [...'RIFF'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [...'WEBP'].map((c) => c.charCodeAt(0)));
const fake = (bytes: number[], type: string, size = bytes.length) => ({ size, type, slice: () => new Blob([new Uint8Array(bytes)]) }) as unknown as File;
describe('avatar validation', () => {
  it('identifies images from their bytes', () => {
    expect(sniffImageType(new Uint8Array(PNG))).toBe('image/png');
    expect(sniffImageType(new Uint8Array(JPEG))).toBe('image/jpeg');
    expect(sniffImageType(new Uint8Array(WEBP))).toBe('image/webp');
  });
  it('refuses SVG, HTML and executables even when the declared type says image', async () => {
    const svg = [...'<svg xmlns="http://www.w3.org/2000/svg"/>'].map((c) => c.charCodeAt(0));
    for (const bytes of [svg, [...'<html><script>'].map((c) => c.charCodeAt(0)), [0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]]) {
      await expect(checkAvatarFile(fake(bytes, 'image/png'))).rejects.toThrow(/PNG, JPEG or WebP/);
    }
  });
  it('refuses a file whose declared type disagrees with its content', async () => {
    await expect(checkAvatarFile(fake(PNG, 'image/jpeg'))).rejects.toThrow(/claims to be/);
    await expect(checkAvatarFile(fake(PNG, ''))).resolves.toBe('image/png'); // some browsers give no type
  });
  it('enforces size limits', async () => {
    await expect(checkAvatarFile(fake(PNG, 'image/png', AVATAR_MAX_BYTES + 1))).rejects.toThrow(/4 MB/);
    await expect(checkAvatarFile(fake([], 'image/png', 0))).rejects.toThrow(/empty/);
    await expect(checkAvatarFile(fake(PNG, 'image/png', AVATAR_MAX_BYTES))).resolves.toBe('image/png');
  });
  it('enforces decoded dimensions', () => {
    expect(() => checkAvatarSize(63, 500)).toThrow(AvatarError);
    expect(() => checkAvatarSize(8001, 500)).toThrow(AvatarError);
    expect(() => checkAvatarSize(64, 8000)).not.toThrow();
  });
});
