// @vitest-environment jsdom
// Drives the real App through login, project creation, autosave, navigation and deletion.
// Uses the in-memory repository (dev "demo" mode); the Supabase paths are covered by rls.test.ts.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function mountApp() {
  vi.resetModules();
  const { default: App } = await import('./App');
  return render(<App />);
}

beforeEach(() => { window.history.replaceState(null, '', '/login'); sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('configuration', () => {
  it('fails closed with no sign-in form when Supabase is not configured', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', ''); vi.stubEnv('VITE_SUPABASE_ANON_KEY', ''); vi.stubEnv('VITE_APP_MODE', '');
    await mountApp();
    expect(screen.getByRole('heading', { name: /not configured/i })).toBeTruthy();
    expect(screen.queryByLabelText(/password/i)).toBeNull();
    expect(screen.queryByText(/explore demo/i)).toBeNull();
  });
  it('refuses a service_role key in the browser', async () => {
    const jwt = `x.${btoa(JSON.stringify({ role: 'service_role' })).replace(/=+$/, '')}.y`;
    vi.stubEnv('VITE_SUPABASE_URL', 'https://abc.supabase.co'); vi.stubEnv('VITE_SUPABASE_ANON_KEY', jwt);
    await mountApp();
    expect(screen.getByRole('alert').textContent).toMatch(/secret|service_role/i);
    expect(screen.queryByLabelText(/password/i)).toBeNull();
  });
});

describe('signed-in journey (development demo mode)', () => {
  beforeEach(() => { vi.stubEnv('VITE_SUPABASE_URL', ''); vi.stubEnv('VITE_SUPABASE_ANON_KEY', ''); vi.stubEnv('VITE_APP_MODE', 'demo'); });

  it('validates the login form and explains each problem', async () => {
    const user = userEvent.setup();
    await mountApp();
    await screen.findByRole('heading', { name: 'Welcome back' });
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/valid email/i)).toBeTruthy();
    expect(within(alert).getByText(/enter your password/i)).toBeTruthy();
  });

  it('enforces the password policy on sign-up', async () => {
    const user = userEvent.setup();
    await mountApp();
    await user.click(await screen.findByRole('button', { name: 'Create an account' }));
    await user.type(screen.getByLabelText('Full name'), 'Sam Builder');
    await user.type(screen.getByLabelText('Email address'), 'sam@example.com');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/at least 12 characters/i);
  });

  it('accepts a valid sign-up and shows the email verification screen', async () => {
    const user = userEvent.setup();
    await mountApp();
    await user.click(await screen.findByRole('button', { name: 'Create an account' }));
    await user.type(screen.getByLabelText('Full name'), 'Sam Builder');
    await user.type(screen.getByLabelText('Email address'), 'sam@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery staple');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await screen.findByRole('heading', { name: 'Verify your email' });
    expect(screen.queryByText(/cannot reach the server/i)).toBeNull();
  });

  it('goes from questions to a priced estimate, and remembers prices for the next project', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true); // jsdom has no dialogs; the app asks before leaving unsaved work
    const user = userEvent.setup();
    await mountApp();
    await user.click(await screen.findByRole('button', { name: 'Explore demo workspace' }));
    await user.click(await screen.findByRole('button', { name: 'New project' }));

    // Step 1: pick any country. Ghana suggests cedi and block walls.
    await user.type(await screen.findByLabelText(/Project name/), 'Accra family house');
    await user.selectOptions(screen.getByLabelText(/Where will you build/), 'GH');
    expect((screen.getByLabelText(/Currency for prices/) as HTMLSelectElement).value).toBe('GHS');
    expect(within(screen.getByLabelText(/Where will you build/)).getAllByRole('option').length).toBeGreaterThan(230);
    await user.click(screen.getByRole('button', { name: /Continue/ }));

    // Step 2: the plan is optional.
    await screen.findByRole('heading', { name: /Do you have an architectural plan/ });
    await user.click(screen.getByRole('button', { name: "I don't have a plan" }));

    // Step 3: plain questions with defaults.
    await screen.findByRole('heading', { name: /A few quick questions/ });
    expect((screen.getByRole('radio', { name: /Concrete blocks/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: /Metal sheets/ }) as HTMLInputElement).checked).toBe(true);
    await user.type(screen.getByLabelText(/How big is it in total/), '120');
    await user.click(screen.getByRole('button', { name: /Show my materials list/ }));

    // Step 4: a long list of named materials.
    await screen.findByRole('heading', { name: 'Your materials list' });
    for (const name of ['Cement', 'Sand', 'Blocks', 'Reinforcement steel bars', 'Roofing sheets', 'Light bulbs', 'Windows', 'Nails']) expect(screen.getAllByText(name, { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getByText(/items still to confirm/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'I have checked the list' }));
    expect(screen.getByText(/items confirmed/)).toBeTruthy();

    // Step 5: no price means no total, never a free item.
    await user.click(screen.getByRole('button', { name: /Continue/ }));
    await screen.findByRole('heading', { name: /Prices for Ghana/ });
    expect(screen.getByText(/items have no price yet/)).toBeTruthy();
    const cementPrice = screen.getByLabelText(/Price of one bag of Cement in GHS/);
    await user.type(cementPrice, '95');
    expect((cementPrice as HTMLInputElement).value).toBe('95');
    expect(screen.getByText(/Provisional|Incomplete/)).toBeTruthy();
    await user.click(screen.getAllByRole('button', { name: /^My projects$/ })[0]);

    // A second project in Ghana starts with the remembered cement price.
    await user.click(await screen.findByRole('button', { name: 'New project' }));
    await user.type(await screen.findByLabelText(/Project name/), 'Second house');
    await user.selectOptions(screen.getByLabelText(/Where will you build/), 'GH');
    await user.click(screen.getByRole('button', { name: /Continue/ }));
    await user.click(await screen.findByRole('button', { name: "I don't have a plan" }));
    await user.click(await screen.findByRole('button', { name: /Show my materials list/ }));
    await screen.findByRole('heading', { name: 'Your materials list' });
    expect(screen.getByText(/filled in from what you saved before/)).toBeTruthy();
  }, 30000);

  it('creates, autosaves, reopens and deletes a project, then signs out', async () => {
    const user = userEvent.setup();
    await mountApp();
    await user.click(await screen.findByRole('button', { name: 'Explore demo workspace' }));
    await screen.findByRole('heading', { name: /Hello, Jamie/ });
    expect(screen.getByText('Create your first project')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'New project' }));
    await screen.findByRole('heading', { name: 'Untitled project', level: 1 });
    expect(window.location.pathname).toMatch(/^\/projects\/[0-9a-f-]{36}$/);

    const name = screen.getByLabelText(/Project name/);
    await user.clear(name); await user.type(name, 'Lakeside house');
    expect(await screen.findByText('Unsaved changes')).toBeTruthy();
    expect(await screen.findByText(/^Saved at/, undefined, { timeout: 5000 })).toBeTruthy();

    await user.click(screen.getAllByRole('button', { name: /my projects/i })[0]);
    const continueButton = await screen.findByRole('button', { name: 'Continue project Lakeside house' });
    expect(screen.getByText(/No estimate saved yet/)).toBeTruthy();

    await user.click(continueButton);
    await screen.findByRole('heading', { name: 'Lakeside house', level: 1 });
    await user.click(screen.getAllByRole('button', { name: /my projects/i })[0]);

    await user.click(await screen.findByRole('button', { name: 'Delete project Lakeside house' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/permanently deletes/i)).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }));
    await waitFor(() => expect(screen.queryByText('Lakeside house')).toBeNull());
    expect(screen.getByText('Create your first project')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { name: /know your build/i }); // signed-out visitors land on the public page
    expect(window.location.pathname).toBe('/');
  }, 20000);
});
