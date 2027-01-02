// @vitest-environment jsdom
// Landing page, private-route handling, account settings and the admin audit tab, driven through the real App
// in development demo mode. The database rules behind them are covered by db/account.test.ts.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
async function mount(path: string, support = '') {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', ''); vi.stubEnv('VITE_SUPABASE_ANON_KEY', ''); vi.stubEnv('VITE_APP_MODE', 'demo'); vi.stubEnv('VITE_SUPPORT_EMAIL', support);
  window.history.replaceState(null, '', path);
  const { default: App } = await import('./App');
  render(<App />);
  return userEvent.setup();
}
const signInAsDemo = async (user: ReturnType<typeof userEvent.setup>) => { await user.click(await screen.findByRole('button', { name: 'Explore demo workspace' })); };
beforeEach(() => { window.scrollTo = () => undefined; sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
describe('landing page', () => {
  it('is public, says what it is, and labels its sample as synthetic', async () => {
    await mount('/');
    expect(await screen.findByRole('heading', { level: 1, name: /know your build/i })).toBeTruthy();
    expect(screen.getByText('Synthetic rates')).toBeTruthy();
    expect(screen.getByText(/Synthetic example\. Not live market prices/)).toBeTruthy();
    expect(screen.queryByLabelText(/password/i)).toBeNull();
  });
  it('lists example retailers per country and is honest when there are none', async () => {
    const user = await mount('/');
    const select = await screen.findByLabelText('Where is your project?');
    expect(screen.getByRole('heading', { name: 'Ghana' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'K. Ofori' })).toBeTruthy();
    await user.selectOptions(select, 'US');
    expect(screen.getByRole('heading', { name: 'The Home Depot' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Lowe’s' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'K. Ofori' })).toBeNull();
    await user.selectOptions(select, 'KE');
    expect(screen.getByText(/No curated retailer is listed for Kenya/)).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 4 })).toBeNull();
    expect(sessionStorage.getItem('buildscope:start-country')).toBe('KE');
  });
  it('marks every retailer as a directory example, never a partner or a price', async () => {
    await mount('/');
    await screen.findByRole('heading', { name: 'K. Ofori' });
    expect(screen.getByText(/Directory example · not connected/)).toBeTruthy();
    expect(screen.getByText(/does not make it a partner.*no prices are shown on this page/)).toBeTruthy();
  });
  it('shows a contact address only when one is configured', async () => {
    await mount('/');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('link', { name: /contact/i })).toBeNull();
    cleanup();
    await mount('/', 'help@buildscope.example');
    const link = await screen.findByRole('link', { name: /help@buildscope.example/ });
    expect(link.getAttribute('href')).toBe('mailto:help@buildscope.example');
  });
  it('takes a new visitor to sign-up, and a signed-in person to their projects and account', async () => {
    const user = await mount('/');
    await user.click((await screen.findAllByRole('link', { name: /Start your estimate/ }))[0]);
    expect(window.location.pathname).toBe('/signup');
    await screen.findByRole('heading', { name: 'Create your account' });
    await user.click(screen.getByRole('link', { name: /Back to home/ }));
    await user.click((await screen.findAllByRole('link', { name: 'Log in' }))[0]);
    await signInAsDemo(user);
    await screen.findByRole('heading', { name: /Hello, Jamie/ });
    expect(window.location.pathname).toBe('/projects');
    await user.click(screen.getByRole('button', { name: /BuildScope, go to my projects/ }));
    await user.click(screen.getByRole('button', { name: /Account settings for Jamie/ }));
    expect(window.location.pathname).toBe('/settings/profile');
  }, 20000);
});
describe('private routes', () => {
  it('ask a signed-out visitor to log in, then open the same address', async () => {
    const user = await mount('/settings/contact');
    await screen.findByRole('heading', { name: 'Welcome back' });
    await signInAsDemo(user);
    await screen.findByRole('heading', { name: 'Contact details' });
    expect(window.location.pathname).toBe('/settings/contact');
  });
  it('fall back to the landing page for unknown addresses', async () => {
    await mount('/settings/billing');
    expect(await screen.findByRole('heading', { level: 1, name: /know your build/i })).toBeTruthy();
  });
});
describe('account settings', () => {
  const openSettings = async (section = 'profile') => { const user = await mount(`/settings/${section}`); await signInAsDemo(user); return user; };
  it('save a profile only after the server accepts it, and say that the role grants nothing', async () => {
    const user = await openSettings();
    await screen.findByRole('heading', { name: 'Personal profile' });
    expect(screen.getByText(/does not give access to anything/)).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save profile' });
    expect((save as HTMLButtonElement).disabled).toBe(true); // nothing changed yet
    await user.type(screen.getByLabelText(/Company/), 'Mensah Builders');
    await user.selectOptions(screen.getByLabelText(/building as a/), 'contractor');
    await user.click(save);
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
  });
  it('requires a name', async () => {
    const user = await openSettings();
    const name = await screen.findByLabelText('Full name');
    await user.clear(name);
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('Enter your name.')).toBeTruthy();
  });
  it('rejects a picture that is not really an image, without uploading it', async () => {
    const user = await openSettings();
    const input = await screen.findByLabelText(/Upload profile picture/);
    const fake = new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], 'me.png', { type: 'image/png' });
    await user.upload(input, fake);
    expect((await screen.findByRole('alert')).textContent).toMatch(/PNG, JPEG or WebP/);
    expect(screen.getByRole('button', { name: /Remove picture/ }).hasAttribute('disabled')).toBe(true);
  });
  it('validates optional contact details and keeps the country separate from projects', async () => {
    const user = await openSettings('contact');
    await screen.findByRole('heading', { name: 'Contact details' });
    expect(screen.getByText(/does not change the location of any project/)).toBeTruthy();
    await user.type(screen.getByLabelText(/Phone number/), 'call me maybe');
    await user.click(screen.getByRole('button', { name: 'Save contact details' }));
    expect(await screen.findByText(/digits, spaces and \+/)).toBeTruthy();
    await user.clear(screen.getByLabelText(/Phone number/));
    await user.type(screen.getByLabelText(/Phone number/), '+233 24 000 0000');
    await user.selectOptions(screen.getByLabelText(/Country or territory/), 'GH');
    await user.click(screen.getByRole('button', { name: 'Save contact details' }));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
  });
  it('checks email and password forms before anything is sent', async () => {
    const user = await openSettings('security');
    await screen.findByRole('heading', { name: 'Email & password' });
    await user.click(screen.getByRole('button', { name: 'Send confirmation link' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
    await user.type(screen.getByLabelText('New email address'), 'new@example.com');
    await user.type(screen.getByLabelText('Current password', { selector: '#email-password' }), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Send confirmation link' }));
    expect((await screen.findByText(/Waiting for confirmation of/)).textContent).toMatch(/new@example.com/);
    expect(screen.getByText(/you still sign in with demo@buildscope.example/)).toBeTruthy();
    await user.type(screen.getByLabelText('Current password', { selector: '#current-password' }), 'old password value');
    await user.type(screen.getByLabelText('New password'), 'short');
    await user.type(screen.getByLabelText('Confirm new password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Update password' }));
    expect((await screen.findByText(/at least 12 characters/i))).toBeTruthy();
    await user.clear(screen.getByLabelText('New password'));
    await user.type(screen.getByLabelText('New password'), 'a long and unusual passphrase');
    await user.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByText(/do not match/)).toBeTruthy();
  });
  it('explain that preferences only affect new projects, and default marketing to off', async () => {
    const user = await openSettings('preferences');
    await screen.findByRole('heading', { name: 'Preferences' });
    expect(screen.getByText(/never converted or changed/)).toBeTruthy();
    expect((screen.getByLabelText(/Product updates by email/) as HTMLInputElement).checked).toBe(false);
    await user.selectOptions(screen.getByLabelText('Currency for new projects'), 'GHS');
    await user.click(screen.getByLabelText(/Imperial/));
    await user.click(screen.getByRole('button', { name: 'Save preferences' }));
    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
  });
  it('require the password to delete the account, then sign out', async () => {
    const user = await openSettings('data');
    await screen.findByRole('heading', { name: 'Data & account' });
    await user.click(screen.getByRole('button', { name: /Delete my account/ }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/cannot be undone/i)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Delete my account/ }));
    await user.type(screen.getByLabelText('Current password'), 'my password');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete everything' }));
    await screen.findByRole('heading', { level: 1, name: /know your build/i });
  });
  it('download an export without credentials', async () => {
    const user = await openSettings('data');
    const urls: Blob[] = [];
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b) => { urls.push(b); return 'blob:test'; };
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await user.click(await screen.findByRole('button', { name: 'Download my data' }));
    await waitFor(() => expect(urls).toHaveLength(1));
    const text = await urls[0].text();
    const exported = JSON.parse(text);
    expect(exported).toMatchObject({ note: expect.stringContaining('Development demo') });
    expect(Object.keys(exported).filter((k) => /password|token|secret/i.test(k))).toEqual([]);
  });
});
describe('admin audit trail', () => {
  it('records a role change and shows it on its own page', async () => {
    const user = await mount('/login');
    await signInAsDemo(user);
    await user.click(await screen.findByRole('button', { name: /^Admin/ }));
    await user.click(await screen.findByRole('button', { name: 'Make admin: Ama Mensah' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Make admin' }));
    await screen.findByRole('button', { name: /Remove admin access from Ama/ });
    await user.click(screen.getByRole('button', { name: 'Audit trail' }));
    await screen.findByRole('heading', { name: 'Audit trail' });
    expect(window.location.pathname).toBe('/admin/audit');
    const table = await screen.findByRole('table', { name: 'Admin audit trail' });
    expect(within(table).getByText('Admin access granted')).toBeTruthy();
    expect(within(table).getByText('ama@buildscope.example')).toBeTruthy();
  }, 20000);
});
describe('landing city field', () => {
  it('remembers country and city, and puts them into the first new project', async () => {
    const user = await mount('/');
    await user.selectOptions(await screen.findByLabelText('Where is your project?'), 'GH');
    await user.type(screen.getByLabelText(/City or town/), 'Kumasi');
    expect(sessionStorage.getItem('buildscope:start-place')).toBe('Kumasi');
    await user.click((await screen.findAllByRole('link', { name: 'Log in' }))[0]);
    await signInAsDemo(user);
    await user.click(await screen.findByRole('button', { name: /New project/ }));
    await screen.findByRole('button', { name: 'Sign out' });
    expect(window.location.pathname).toMatch(/^\/projects\/[0-9a-f-]{36}$/);
    expect(await screen.findByDisplayValue('Kumasi', {}, { timeout: 4000 })).toBeTruthy();
    expect(sessionStorage.getItem('buildscope:start-place')).toBeNull();
  }, 20000);
});
describe('devices', () => {
  it('lists signed-in devices and signs one out', async () => {
    const user = await mount('/settings/security');
    await signInAsDemo(user);
    await screen.findByRole('heading', { name: 'Devices where you are signed in' });
    expect(await screen.findByText('Chrome on Windows')).toBeTruthy();
    expect(screen.getByText('This device')).toBeTruthy();
    expect(screen.getByText('Safari on iOS')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Sign out Chrome on Windows/ })).toBeNull(); // the current device uses Sign out in the header
    await user.click(screen.getByRole('button', { name: /Sign out Safari on iOS/ }));
    await waitFor(() => expect(screen.queryByText('Safari on iOS')).toBeNull());
    expect(screen.getByText(/Safari on iOS was signed out/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Sign out all other devices' }) as HTMLButtonElement).disabled).toBe(true);
  }, 20000);
});
describe('admin retailer sources', () => {
  const asAdmin = async (path: string) => { const user = await mount(path); await signInAsDemo(user); return user; };
  it('lists the directory, adds a source, rejects a lookalike link, hides a source, and audits each change', async () => {
    const user = await asAdmin('/admin/sources');
    await screen.findByRole('heading', { name: 'Retailer sources' });
    const table = await screen.findByRole('table', { name: 'Retailer sources' });
    expect(within(table).getByText('K. Ofori')).toBeTruthy();
    expect(within(table).getAllByText('Directory only').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: /Add source/ }));
    const dialog = screen.getByRole('alertdialog');
    await user.type(within(dialog).getByLabelText('Name'), 'Buildwise');
    await user.type(within(dialog).getByLabelText('Short mark'), 'BW');
    await user.type(within(dialog).getByLabelText('Official website name'), 'buildwise.com.gh');
    await user.clear(within(dialog).getByLabelText(/Link shown/));
    await user.type(within(dialog).getByLabelText(/Link shown/), 'https://buildwise.com.gh.evil.example/');
    await user.click(within(dialog).getByRole('button', { name: 'Save source' }));
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/own website/);
    await user.clear(within(dialog).getByLabelText(/Link shown/));
    await user.type(within(dialog).getByLabelText(/Link shown/), 'https://www.buildwise.com.gh/cement');
    await user.click(within(dialog).getByRole('button', { name: 'Save source' }));
    await screen.findByText('Buildwise was added.');
    expect(within(screen.getByRole('table', { name: 'Retailer sources' })).getByText('Buildwise')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Hide Buildwise' }));
    await screen.findByText(/Buildwise is now hidden from the public directory/);
    await user.click(screen.getByRole('button', { name: 'Audit trail' }));
    const audit = await screen.findByRole('table', { name: 'Admin audit trail' });
    expect(within(audit).getByText('Retailer source hidden')).toBeTruthy();
    expect(within(audit).getByText('Retailer source added')).toBeTruthy();
  }, 30000);
  it('needs the website, link and short mark', async () => {
    const user = await asAdmin('/admin/sources');
    await user.click(await screen.findByRole('button', { name: /Add source/ }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Save source' }));
    expect((await screen.findByText(/Fill in the name, short mark, website and link/))).toBeTruthy();
  });
});
describe('admin price review', () => {
  const asAdmin = async () => { const user = await mount('/admin/prices'); await signInAsDemo(user); return user; };
  it('shows the evidence, blocks approval of an estimate, and records a rejection reason', async () => {
    const user = await asAdmin();
    await screen.findByRole('heading', { name: 'Price review' });
    expect(await screen.findByText(/Portland cement 50 kg bag GHS 110/)).toBeTruthy();
    expect(screen.getByText('AI estimate, no source')).toBeTruthy();
    const estimateApprove = screen.getByRole('button', { name: /Approve river sand/ }) as HTMLButtonElement;
    expect(estimateApprove.disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: /Reject river sand/ }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Reject price' }));
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/short reason/);
    await user.type(within(dialog).getByLabelText(/Reason/), 'No source to check');
    await user.click(within(dialog).getByRole('button', { name: 'Reject price' }));
    await screen.findByText(/hidden from everyone/);
    await waitFor(() => expect(screen.queryByText('AI estimate, no source')).toBeNull());
  }, 20000);
  it('approves a web price, moves it out of the queue, and audits it', async () => {
    const user = await asAdmin();
    await user.click(await screen.findByRole('button', { name: /Approve cement/ }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Approve' }));
    await screen.findByText(/Price approved/);
    await waitFor(() => expect(screen.queryByText(/Portland cement/)).toBeNull());
    await user.selectOptions(screen.getByRole('combobox'), 'approved');
    expect(await screen.findByText(/Approved by demo@buildscope.example/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Audit trail' }));
    expect(await within(await screen.findByRole('table', { name: 'Admin audit trail' })).findByText('Shared price approved')).toBeTruthy();
  }, 20000);
});