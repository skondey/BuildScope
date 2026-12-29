import { describe, expect, it } from 'vitest';
import { AiError, createDemoAi, toAiError } from './ai';

describe('turning function errors into plain messages', () => {
  it('uses the server message for known codes', () => {
    const e = toAiError(429, { error: 'quota', message: 'You reached today\'s limit for online price searches.' });
    expect(e).toBeInstanceOf(AiError);
    expect(e.code).toBe('quota');
    expect(e.message).toMatch(/today's limit/);
  });
  it('treats a missing function as "not set up"', () => {
    expect(toAiError(404, { code: 'NOT_FOUND', message: 'Requested function was not found' }).code).toBe('not_configured');
    expect(toAiError(404, null).message).toMatch(/not set up/);
  });
  it('maps statuses when the body is unknown', () => {
    expect(toAiError(401, null).code).toBe('unauthorized');
    expect(toAiError(429, null).code).toBe('busy');
    expect(toAiError(0, null).code).toBe('network');
    expect(toAiError(500, null).code).toBe('server');
  });
  it('never shows raw or oversized server text for unknown errors', () => {
    const e = toAiError(500, { error: 'mystery', message: 'SELECT * FROM secrets; stack trace ...' });
    expect(e.message).not.toMatch(/SELECT|stack/);
    expect(toAiError(500, { error: 'server', message: 'x'.repeat(500) }).message.length).toBeLessThan(300);
  });
  it('keeps partial results from an interrupted search', () => {
    const e = toAiError(429, { error: 'busy', message: 'Busy', partial: [{ key: 'sand', status: 'found', rate: 250, sources: [] }] });
    expect(e.partial).toHaveLength(1);
    expect(toAiError(500, { error: 'server', partial: 'oops' }).partial).toEqual([]);
  });
  it('is switched off in demo mode and says why', async () => {
    const ai = createDemoAi();
    expect(ai.enabled).toBe(false);
    await expect(ai.searchPrices({ country: 'GH', currency: 'GHS', items: [] })).rejects.toMatchObject({ code: 'not_configured' });
    await expect(ai.readPlan('x')).rejects.toThrow(/demo mode/);
  });
});
