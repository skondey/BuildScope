// @vitest-environment jsdom
// The two online features inside the workspace, driven with a simulated AI service.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultAnswers, generateMaterials } from './estimator/engine';
import { blankProject, initialSettings } from './estimator/project';
import { AiError, AiService } from './lib/ai';
import { createMemoryRepository } from './lib/memoryRepository';
import type { ProjectDraft } from './lib/repository';
import { Workspace } from './Workspace';
import type { PlanReading } from '../supabase/functions/_shared/planReading.ts';
import type { WebPriceResult } from './domain/webPrices';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const user = { id: 'u1', name: 'Jamie Davis', email: 'j@example.com', demo: true };
const doc = { id: 'doc-1', name: 'house-plan.pdf', sizeBytes: 2048, mimeType: 'application/pdf', pageCount: 2, status: 'uploaded' as const, extractionMode: 'not-run' as const };

async function open(over: Partial<ProjectDraft> = {}, ai: Partial<AiService> = {}) {
  const repo = createMemoryRepository();
  const answers = defaultAnswers('GH');
  const draft: ProjectDraft = { project: { ...blankProject(), name: 'Test house', country: 'GH', currency: 'GHS' }, documents: [], quantities: [], settings: initialSettings(), answers, ...over };
  const created = await repo.createProject(draft);
  const service: AiService = { enabled: true, searchPrices: async () => [], readPlan: async () => ({ notes: [] }), ...ai };
  render(<Workspace repo={repo} ai={service} user={user} initial={created} onBack={() => undefined} onSignOut={() => undefined} />);
  return { repo, service };
}
const withList = () => ({ quantities: generateMaterials({ ...defaultAnswers('GH'), floorAreaM2: 120 }) });
const hit = (key: string, rate: number): WebPriceResult => ({ key, status: 'found', rate, confidence: 'medium', sources: [{ url: `https://shop.example.com/${key}`, host: 'shop.example.com', title: 'Shop', price: rate, unit: 'x', evidence: `GHS ${rate} per unit` }] });

describe('finding prices online', () => {
  it('searches in small batches, shows sources, and leaves the rest for the user', async () => {
    const calls: string[][] = [];
    const searchPrices = vi.fn(async (req: { items: Array<{ key: string }> }) => { calls.push(req.items.map((i) => i.key)); return req.items.map((i) => (i.key === 'cement-50kg' ? hit(i.key, 98.5) : i.key === 'sand' ? hit(i.key, 260) : { key: i.key, status: 'not_found' as const, sources: [] })); });
    await open(withList(), { searchPrices: searchPrices as AiService['searchPrices'] });
    const total = withList().quantities.length;
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: /^Continue/ }));
    await screen.findByRole('heading', { name: /Prices for Ghana/ });
    await u.click(screen.getByRole('button', { name: new RegExp(`Search for ${total} prices`) }));
    await screen.findByText(/2 found on shop pages, 0 estimated by AI/, undefined, { timeout: 5000 });
    expect(calls.every((c) => c.length <= 6)).toBe(true);
    expect(calls.flat()).toHaveLength(total);
    expect(new Set(calls.flat()).size).toBe(total);
    const cementBox = screen.getByLabelText(/Price of one bag of Cement/) as HTMLInputElement;
    expect(cementBox.value).toBe('98.5');
    const row = cementBox.closest('tr') as HTMLElement;
    expect(within(row).getByText(/Web estimate, not verified/)).toBeTruthy();
    const link = within(row).getByRole('link', { name: 'shop.example.com' }) as HTMLAnchorElement;
    expect(link.href).toBe('https://shop.example.com/cement-50kg');
    expect(link.rel).toMatch(/noopener/);
    expect(screen.getByText(/Enter them yourself, or upload a price sheet/)).toBeTruthy();
  });

  it('does not search again for items that already have a price', async () => {
    const searchPrices = vi.fn(async () => [] as WebPriceResult[]);
    await open(withList(), { searchPrices });
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: /^Continue/ }));
    await screen.findByRole('heading', { name: /Prices for Ghana/ });
    await u.type(screen.getByLabelText(/Price of one bag of Cement/), '95');
    const total = withList().quantities.length;
    await u.click(screen.getByRole('button', { name: new RegExp(`Search for ${total - 1} prices`) }));
    await waitFor(() => expect(searchPrices).toHaveBeenCalled());
    const keys = (searchPrices.mock.calls as unknown as Array<[{ items: Array<{ key: string }> }]>).flatMap((c) => c[0].items.map((i) => i.key));
    expect(keys).not.toContain('cement-50kg');
  });

  it('keeps what was found when the daily limit is reached part-way', async () => {
    let n = 0;
    const searchPrices = vi.fn(async (req: { items: Array<{ key: string }> }) => {
      if (++n === 1) return req.items.map((i) => (i.key === 'cement-50kg' ? hit(i.key, 99) : { key: i.key, status: 'not_found' as const, sources: [] }));
      throw new AiError('You reached today\'s limit for online price searches.', 'quota', [hit('nails', 8)]);
    });
    await open(withList(), { searchPrices: searchPrices as AiService['searchPrices'] });
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: /^Continue/ }));
    await screen.findByRole('heading', { name: /Prices for Ghana/ });
    await u.click(screen.getByRole('button', { name: /Search for \d+ prices/ }));
    await screen.findByText(/reached today's limit/, undefined, { timeout: 5000 });
    expect(searchPrices).toHaveBeenCalledTimes(2);
    expect((screen.getByLabelText(/Price of one bag of Cement/) as HTMLInputElement).value).toBe('99');
    expect((screen.getByLabelText(/Price of one kg of Nails/) as HTMLInputElement).value).toBe('8');
    expect(screen.getByText(/2 found on shop pages/)).toBeTruthy();
  });

  it('stops when asked and makes no further requests', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => { release = r; });
    const searchPrices = vi.fn(async (req: { items: Array<{ key: string }> }) => { await gate; return req.items.map((i) => ({ key: i.key, status: 'not_found' as const, sources: [] })); });
    await open(withList(), { searchPrices: searchPrices as AiService['searchPrices'] });
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: /^Continue/ }));
    await screen.findByRole('heading', { name: /Prices for Ghana/ });
    await u.click(screen.getByRole('button', { name: /Search for \d+ prices/ }));
    await u.click(await screen.findByRole('button', { name: /Stop/ }));
    release();
    await screen.findByText(/Stopped\./, undefined, { timeout: 5000 });
    expect(searchPrices).toHaveBeenCalledTimes(1);
  });

  it('explains that search is off when the service is not available', async () => {
    await open(withList(), { enabled: false });
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: /^Continue/ }));
    await screen.findByRole('heading', { name: /Prices for Ghana/ });
    expect(screen.getByText(/off in local demo mode/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Search for \d+ prices/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('reading a plan', () => {
  const reading: PlanReading = {
    floorAreaM2: { value: 150, confidence: 'stated', page: 1, evidence: 'TOTAL FLOOR AREA 150 SQM' },
    storeys: { value: 2, confidence: 'stated', page: 1, evidence: 'GROUND FLOOR / FIRST FLOOR' },
    bedrooms: { value: 4, confidence: 'counted', page: 2, evidence: 'Bed 1, Bed 2, Bed 3, Bed 4' },
    windows: { value: 11, confidence: 'estimated', page: 2, evidence: 'Window schedule rows added up' },
    notes: ['No scale shown on page 2'],
  };
  const cement = (b: HTMLElement) => b.textContent;

  it('shows what was found with its evidence, and applies only what the user chooses', async () => {
    const readPlan = vi.fn(async () => reading);
    await open({ documents: [doc] }, { readPlan });
    const u = userEvent.setup();
    await screen.findByRole('heading', { name: /A few quick questions/ });
    await u.click(screen.getByRole('button', { name: 'Read my plan' }));
    const region = await screen.findByRole('region', { name: /What we found on your plan/ });
    expect(readPlan).toHaveBeenCalledWith('doc-1');
    expect(within(region).getByText(/Total floor area: 150 m²/)).toBeTruthy();
    expect(within(region).getByText(/TOTAL FLOOR AREA 150 SQM/)).toBeTruthy();
    expect(within(region).getByText(/No scale shown on page 2/)).toBeTruthy();
    // Written and counted values are ticked; values the model added up are left for the user to opt in.
    const box = (name: RegExp) => within(region).getByRole('checkbox', { name }) as HTMLInputElement;
    expect(box(/Total floor area/).checked).toBe(true);
    expect(box(/Bedrooms/).checked).toBe(true);
    expect(box(/Windows/).checked).toBe(false);
    await u.click(box(/Bedrooms/));
    await u.click(within(region).getByRole('button', { name: /Use 2 selected answers/ }));
    expect((screen.getByLabelText(/How big is it in total/) as HTMLInputElement).value).toBe('150');
    expect((screen.getByLabelText(/How many floors/) as HTMLInputElement).value).toBe('2');
    expect((screen.getByLabelText(/How many bedrooms/) as HTMLInputElement).value).toBe('3');
    await screen.findByText(/2 answers filled in from your plan/);
    expect(cement).toBeTypeOf('function');
  });

  it('records that the area came from the plan', async () => {
    await open({ documents: [doc] }, { readPlan: async () => reading });
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Read my plan' }));
    await u.click(await screen.findByRole('button', { name: /Use \d+ selected answers/ }));
    await u.click(screen.getByRole('button', { name: /Show my materials list/ }));
    await screen.findByRole('heading', { name: 'Your materials list' });
    await u.click(screen.getByText('What we assumed'));
    expect(screen.getByText(/Total floor area: 150 m² over 2 floors \(read from your plan, confirmed by you\)/)).toBeTruthy();
  });

  it('shows a plain message when reading fails, and keeps the questions usable', async () => {
    await open({ documents: [doc] }, { readPlan: async () => { throw new AiError('You reached today\'s limit for plan reading.', 'quota'); } });
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Read my plan' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/limit for plan reading/);
    expect(screen.getByLabelText(/How many bedrooms/)).toBeTruthy();
  });

  it('says so when nothing could be read', async () => {
    await open({ documents: [doc] }, { readPlan: async () => ({ notes: ['The file is a photo with no readable text'] }) });
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Read my plan' }));
    await screen.findByText(/could not read anything with confidence/);
    expect(screen.getByText(/photo with no readable text/)).toBeTruthy();
  });

  it('is hidden when there is no plan', async () => {
    await open();
    await screen.findByRole('heading', { name: /A few quick questions/ });
    expect(screen.queryByRole('button', { name: 'Read my plan' })).toBeNull();
  });
});
