import { describe, expect, it } from 'vitest';
import { describeDevice, timeAgo } from './devices';
describe('describeDevice', () => {
  it('names common browsers and systems', () => {
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36')).toBe('Chrome on Windows');
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/126.0 Safari/537.36 Edg/126.0')).toBe('Edge on Windows');
    expect(describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1')).toBe('Safari on iOS');
    expect(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7; rv:127.0) Gecko/20100101 Firefox/127.0')).toBe('Firefox on macOS');
    expect(describeDevice('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36')).toBe('Chrome on Android');
  });
  it('is honest about what it cannot tell', () => {
    expect(describeDevice('')).toBe('Unknown device');
    expect(describeDevice('curl/8.0')).toBe('Unknown device');
    expect(describeDevice('SomeApp (Linux)')).toBe('Linux');
  });
});
describe('timeAgo', () => {
  const now = Date.parse('2026-03-10T12:00:00Z');
  it('reads naturally', () => {
    expect(timeAgo('2026-03-10T11:59:50Z', now)).toBe('just now');
    expect(timeAgo('2026-03-10T11:55:00Z', now)).toBe('5 minutes ago');
    expect(timeAgo('2026-03-10T11:00:00Z', now)).toBe('1 hour ago');
    expect(timeAgo('2026-03-07T12:00:00Z', now)).toBe('3 days ago');
    expect(timeAgo('2025-12-01T12:00:00Z', now)).toMatch(/2025/);
    expect(timeAgo('nonsense', now)).toBe('unknown');
  });
});
