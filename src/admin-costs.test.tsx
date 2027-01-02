// @vitest-environment jsdom
// Admin page and the optional labour and equipment costs, driven through the real screens.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateRevision, calculateTotals } from './domain/calculations';
import { revisionCsv } from './domain/exports';
import { makeUserPrice } from './domain/priceMemory';
import { defaultAnswers, generateMaterials } from './estimator/engine';
import { blankProject, initialSettings } from './estimator/project';
import { createMemoryRepository } from './lib/memoryRepository';
import { Workspace } from './Workspace';
// @ts-expect-error plain JavaScript script without types
import { judge } from '../scripts/check-email-dns.mjs';

beforeEach(() => { window.scrollTo = () => undefined; window.history.replaceState(null, '', '/login'); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.doUnmock('./lib/admin'); vi.restoreAllMocks(); });

const GH = { country: 'GH', region: '', currency: 'GHS' };
const priced = () => generateMaterials({ ...defaultAnswers('GH'), floorAreaM2: 120 }).map((l) => ({ ...l, price: makeUserPrice(l, 10, GH), reviewStatus: 'reviewed' as const }));
const withCharges = (extra: object) => { const s = initialSettings('2026-01-01'); return { ...s, charges: { ...s.charges, contingencyPercent: 0, ...extra } }; };

describe('labour and equipment amounts', () => {
  const lines = priced();
  const none = calculateTotals(lines, withCharges({}), 0, 'GHS');
  it('are not included when left empty', () => { expect(none.labor).toBe(0); expect(none.equipment).toBe(0); expect(none.total).toBe(none.materials); expect(none.complete).toBe(true); });
  it('are added to the total, and a labour amount replaces the percentage', () => {
    const t = calculateTotals(lines, withCharges({ laborAmount: 5000.5, laborPercent: 40, equipmentAmount: 1200 }), 0, 'GHS');
    expect(t.labor).toBe(5000.5); expect(t.equipment).toBe(1200);
    expect(t.total).toBeCloseTo(none.materials + 6200.5, 2);
    expect(calculateTotals(lines, withCharges({ laborPercent: 10 }), 0, 'GHS').labor).toBeCloseTo(none.materials / 10, 1);
  });
  it('are part of what delivery and tax are charged on', () => {
    const t = calculateTotals(lines, withCharges({ laborAmount: 1000, equipmentAmount: 500, deliveryPercent: 10 }), 0, 'GHS');
    expect(t.delivery).toBeCloseTo((none.materials + 1500) / 10, 1);
  });
  it('ignore corrupt stored values', () => { for (const bad of [-5, NaN, Infinity, '900', null]) expect(calculateTotals(lines, withCharges({ laborAmount: bad, equipmentAmount: bad }), 0, 'GHS').total).toBe(none.total); });
  it('appear in the spreadsheet, with empty costs marked as not included', () => {
    const csv = revisionCsv(calculateRevision({ id: 'r', projectId: 'p', revisionNumber: 1, createdAt: '', project: { ...blankProject(), currency: 'GHS' }, documents: [], quantities: lines, prices: [], settings: withCharges({ laborAmount: 5000 }) }));
    expect(csv).toMatch(/"Labour".*"5000\.00"/); expect(csv).toMatch(/"Equipment".*"Not included"/);
  });
  it('start empty on screen, update the summary, and are emptied when the currency changes', async () => {
    const repo = createMemoryRepository();
    const created = await repo.createProject({ project: { ...blankProject(), name: 'Cost house', country: 'GH', currency: 'GHS' }, documents: [], quantities: priced(), settings: initialSettings(), answers: defaultAnswers('GH') });
    render(<Workspace repo={repo} ai={{ enabled: false, searchPrices: async () => [], readPlan: async () => ({ notes: [] }) }} user={{ id: 'u', name: 'J', email: 'j@example.com', demo: true }} initial={created} onBack={() => undefined} onSignOut={() => undefined} />);
    const u = userEvent.setup();
    const go = () => u.click(screen.getByRole('button', { name: /^Continue/ }));
    await go(); await go();
    const labour = await screen.findByLabelText(/Labour cost \(GHS\)/) as HTMLInputElement;
    const equipment = screen.getByLabelText(/Equipment cost \(GHS\)/) as HTMLInputElement;
    const percent = screen.getByLabelText(/Or labour as a %/) as HTMLInputElement;
    expect([labour.value, equipment.value, percent.value]).toEqual(['', '', '']);
    const row = (name: string) => within(screen.getByRole('complementary')).getByText(name).parentElement!.textContent;
    expect(row('Labour')).toMatch(/Not included/); expect(row('Equipment')).toMatch(/Not included/);
    await u.type(labour, '8000'); await u.type(equipment, '1500');
    expect(row('Labour')).toMatch(/8,000/); expect(row('Equipment')).toMatch(/1,500/); expect(percent.disabled).toBe(true);
    await u.clear(labour);
    expect(row('Labour')).toMatch(/Not included/); expect(percent.disabled).toBe(false);
    await u.type(labour, '8000');
    await u.click(screen.getByRole('button', { name: /Step 1:\s*About/ }));
    await u.selectOptions(screen.getByLabelText(/Currency for prices/), 'USD');
    expect(await screen.findByText(/labour and equipment costs were in GHS, so they were emptied/)).toBeTruthy();
    await u.click(screen.getByRole('button', { name: /Step 6:\s*Estimate/ }));
    expect((screen.getByLabelText(/Labour cost \(USD\)/) as HTMLInputElement).value).toBe('');
  }, 30000);
});

describe('admin page', () => {
  const mount = async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', ''); vi.stubEnv('VITE_SUPABASE_ANON_KEY', ''); vi.stubEnv('VITE_APP_MODE', 'demo');
    const { default: App } = await import('./App');
    render(<App />);
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Explore demo workspace' }));
    return u;
  };
  it('lets an admin see accounts, search, and change a role after confirming', async () => {
    const u = await mount();
    await u.click(await screen.findByRole('button', { name: /^Admin/ }));
    await screen.findByRole('heading', { name: 'People and access' });
    expect(window.location.pathname).toBe('/admin/users');
    expect(await screen.findByText('This is you')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Make admin: Luis/ })).toBeNull(); // not verified
    await u.click(screen.getByRole('button', { name: /Resend verification email to Luis/ }));
    expect(await screen.findByText(/verification email was requested for luis/)).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Make admin: Ama Mensah' }));
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Make admin' }));
    expect(await screen.findByRole('button', { name: /Remove admin access from Ama/ })).toBeTruthy();
    await u.type(screen.getByRole('searchbox'), 'luis{Enter}');
    await waitFor(() => expect(screen.queryByText('Ama Mensah')).toBeNull());
    await u.click(screen.getByRole('button', { name: 'My projects' }));
    await screen.findByRole('heading', { name: /Hello, Jamie/ });
  }, 20000);
  it.each([['is not an admin', async () => false], ['cannot be checked', async () => { throw new Error('offline'); }]])('stays hidden when the user %s, even at /admin', async (_name, isAdmin) => {
    vi.doMock('./lib/admin', async (original) => { const real = await original<typeof import('./lib/admin')>(); return { ...real, createDemoAdmin: () => ({ ...real.createDemoAdmin(), isAdmin }) }; });
    window.history.replaceState(null, '', '/admin');
    await mount();
    await screen.findByRole('heading', { name: /Hello, Jamie/ });
    expect(screen.queryByRole('button', { name: /^Admin/ })).toBeNull();
    expect(screen.queryByText('People and access')).toBeNull();
  });
});

describe('email DNS check', () => {
  const good = { root: ['v=spf1 include:mail.example.com ~all'], dmarc: ['v=DMARC1; p=none; rua=mailto:a@example.com'], dkim: [{ selector: 's1', records: ['v=DKIM1; k=rsa; p=MIIB'] }] };
  const bad = (patch: object) => judge({ ...good, ...patch }).filter((r: { ok: boolean }) => !r.ok).map((r: { name: string }) => r.name);
  it('passes a complete setup', () => expect(bad({})).toEqual([]));
  it('finds each problem', () => {
    expect(bad({ root: [] })).toEqual(['SPF']);
    expect(bad({ root: [good.root[0], good.root[0]] })).toEqual(['SPF']);
    expect(bad({ root: ['v=spf1 +all'] })).toEqual(['SPF']);
    expect(bad({ dmarc: [] })).toEqual(['DMARC']);
    expect(bad({ dmarc: ['v=DMARC1; sp=reject'] })).toEqual(['DMARC']);
    expect(bad({ dkim: [{ selector: 's1', records: ['v=DKIM1; p='] }] })).toEqual(['DKIM (s1)']);
    expect(bad({ dkim: [] })).toEqual(['DKIM']);
  });
});
