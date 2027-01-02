// Account settings: profile, contact details, security, preferences and data controls.
// Each panel saves to the server and reports Saved only after the server accepts the change.
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Database, Lock, Phone, ShieldCheck, SlidersHorizontal, Trash2, Upload, User } from 'lucide-react';
import { ALL_COUNTRIES, countriesByRegion } from '../estimator/countries';
import { AccountService, accountMessage, PROFESSIONAL_ROLES, Profile, ProfilePatch } from '../lib/account';
import type { SessionUser } from '../lib/auth';
import { AvatarError, prepareAvatar } from '../lib/avatar';
import { cleanName } from '../lib/authErrors';
import type { SettingsSection } from '../lib/routes';
import { Field, PHONE_PATTERN, SaveLine, useSaveStatus, useUnsavedWarning } from './SettingsShared';
import { DataPanel, SecurityPanel } from './SettingsSecurity';
import { Avatar, TopBar } from './TopBar';
interface Props {
  account: AccountService; user: SessionUser; avatarUrl: string | null; section: SettingsSection;
  onSection: (section: SettingsSection) => void; onAvatarChanged: () => void; onHome: () => void; onSignOut: () => void; onAdmin?: () => void;
}
const NAV: Array<{ id: SettingsSection; label: string; icon: typeof User }> = [
  { id: 'profile', label: 'Personal profile', icon: User }, { id: 'contact', label: 'Contact details', icon: Phone },
  { id: 'security', label: 'Email & password', icon: Lock }, { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal }, { id: 'data', label: 'Data & account', icon: Database },
];
const CURRENCIES = [...new Set(ALL_COUNTRIES.map((c) => c.currency))].sort();
export function SettingsScreen({ account, user, avatarUrl, section, onSection, onAvatarChanged, onHome, onSignOut, onAdmin }: Props) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const load = useCallback(async () => {
    setLoadError(''); setProfile(null);
    try { setProfile(await account.loadProfile()); } catch (e) { setLoadError(accountMessage(e)); }
  }, [account]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { heading.current?.focus(); }, [section]);
  const current = NAV.find((n) => n.id === section) ?? NAV[0];
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to main content</a>
      <TopBar user={user} onSignOut={onSignOut} onHome={onHome} onAdmin={onAdmin} />
      <main id="main" className="projects-main" tabIndex={-1}>
        <div className="page-heading">
          <div><button type="button" className="link-button with-icon" onClick={onHome}><ArrowLeft size={16} aria-hidden="true" />Back to my projects</button>
            <h1>Your account, your details.</h1><p className="muted">Manage your profile, contact information and workspace preferences.</p></div>
        </div>
        <div className="settings-layout">
          <nav className="settings-nav" aria-label="Account settings">
            <div className="settings-identity"><Avatar name={user.name} url={avatarUrl} size={48} /><div><strong>{user.name}</strong><span>{user.email}</span></div></div>
            <ul>{NAV.map(({ id, label, icon: Icon }) => (
              <li key={id}><a href={`/settings/${id}`} aria-current={id === section ? 'page' : undefined} onClick={(e) => { e.preventDefault(); onSection(id); }}><Icon size={18} aria-hidden="true" />{label}</a></li>
            ))}
              {onAdmin && <li><a href="/admin/users" onClick={(e) => { e.preventDefault(); onAdmin(); }}><ShieldCheck size={18} aria-hidden="true" />Administration</a></li>}
            </ul>
          </nav>
          <section className="card settings-panel" aria-labelledby="panel-title">
            <h2 id="panel-title" ref={heading} tabIndex={-1}>{current.label}</h2>
            {loadError && <div className="error-summary" role="alert"><div><strong>{loadError}</strong><div><button className="link-button" onClick={() => void load()}>Try again</button></div></div></div>}
            {!loadError && !profile && <p className="muted" role="status">Loading…</p>}
            {profile && section === 'profile' && <ProfilePanel account={account} user={user} profile={profile} avatarUrl={avatarUrl} onSaved={setProfile} onAvatarChanged={onAvatarChanged} />}
            {profile && section === 'contact' && <ContactPanel account={account} profile={profile} onSaved={setProfile} />}
            {profile && section === 'security' && <SecurityPanel account={account} user={user} />}
            {profile && section === 'preferences' && <PreferencesPanel account={account} profile={profile} onSaved={setProfile} />}
            {profile && section === 'data' && <DataPanel account={account} onSignOut={onSignOut} />}
          </section>
        </div>
      </main>
    </div>
  );
}
function ProfilePanel({ account, user, profile, avatarUrl, onSaved, onAvatarChanged }: { account: AccountService; user: SessionUser; profile: Profile; avatarUrl: string | null; onSaved: (p: Profile) => void; onAvatarChanged: () => void }) {
  const [name, setName] = useState(user.name);
  const [savedName, setSavedName] = useState(user.name);
  const [role, setRole] = useState(profile.professionalRole);
  const [company, setCompany] = useState(profile.company);
  const [nameError, setNameError] = useState('');
  const { status, run } = useSaveStatus();
  const picture = useSaveStatus();
  const dirty = cleanName(name) !== savedName || role !== profile.professionalRole || company.trim() !== profile.company;
  useUnsavedWarning(dirty);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!cleanName(name)) { setNameError('Enter your name.'); return; }
    setNameError('');
    await run(async () => {
      if (cleanName(name) !== savedName) { await account.saveName(name); setSavedName(cleanName(name)); }
      onSaved(await account.saveProfile({ professionalRole: role, company: company.trim() }));
    });
  };
  const choose = async (file: File | undefined, input: HTMLInputElement) => {
    if (!file) return;
    await picture.run(async () => {
      try { const { blob, type } = await prepareAvatar(file); await account.setAvatar(blob, type); onSaved(await account.loadProfile()); onAvatarChanged(); }
      catch (e) { throw e instanceof AvatarError ? e : new Error(accountMessage(e)); }
    });
    input.value = '';
  };
  const remove = () => void picture.run(async () => { await account.removeAvatar(); onSaved(await account.loadProfile()); onAvatarChanged(); });
  return (
    <>
      <div className="profile-hero">
        <Avatar name={user.name} url={avatarUrl} size={72} />
        <div><strong>{user.name}</strong><p className="muted small">{avatarUrl ? 'Your picture is private to your account.' : 'Your initials are shown until you add a picture.'}</p></div>
      </div>
      <div className="photo-actions">
        <span className="file-wrap">
          <input id="profile-photo" className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" disabled={picture.status.state === 'saving'} onChange={(e) => void choose(e.target.files?.[0], e.target)} />
          <label className="button secondary file-button" htmlFor="profile-photo"><Upload size={16} aria-hidden="true" />{avatarUrl ? 'Change picture' : 'Upload profile picture'}</label>
        </span>
        <button type="button" className="button secondary" onClick={remove} disabled={!avatarUrl || picture.status.state === 'saving'}><Trash2 size={16} aria-hidden="true" />Remove picture</button>
      </div>
      <p className="field-hint">PNG, JPEG or WebP, up to 4 MB, at least 64 × 64 pixels. The picture is cropped to a square and re-saved, which removes location and camera data.</p>
      <SaveLine status={picture.status} />
      <form onSubmit={submit} noValidate className="settings-form">
        <Field id="full-name" label="Full name" value={name} onChange={setName} autoComplete="name" maxLength={80} error={nameError} />
        <div className="form-grid">
          <div className="field">
            <label className="field-label" htmlFor="pro-role">I’m building as a…<span className="optional"> (optional)</span></label>
            <select id="pro-role" value={role} onChange={(e) => setRole(e.target.value)} aria-describedby="pro-role-hint">{PROFESSIONAL_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
            <span id="pro-role-hint" className="field-hint">This describes you. It does not give access to anything.</span>
          </div>
          <Field id="company" label="Company" optional value={company} onChange={setCompany} autoComplete="organization" maxLength={120} />
        </div>
        <div className="form-footer"><SaveLine status={status} /><button type="submit" className="button primary" disabled={status.state === 'saving' || !dirty}>{status.state === 'saving' ? 'Saving…' : 'Save profile'}</button></div>
      </form>
    </>
  );
}
function ContactPanel({ account, profile, onSaved }: { account: AccountService; profile: Profile; onSaved: (p: Profile) => void }) {
  const [v, setV] = useState({ phone: profile.phone, addressLine: profile.addressLine, city: profile.city, region: profile.region, postalCode: profile.postalCode, country: profile.country });
  const [phoneError, setPhoneError] = useState('');
  const { status, run } = useSaveStatus();
  const set = (key: keyof typeof v) => (value: string) => setV((cur) => ({ ...cur, [key]: value }));
  const dirty = (Object.keys(v) as Array<keyof typeof v>).some((k) => v[k].trim() !== profile[k]);
  useUnsavedWarning(dirty);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const phone = v.phone.trim();
    if (phone && !PHONE_PATTERN.test(phone)) { setPhoneError('Use digits, spaces and + ( ) - . only, for example +233 24 000 0000.'); return; }
    setPhoneError('');
    await run(async () => { const patch: ProfilePatch = { phone, addressLine: v.addressLine.trim(), city: v.city.trim(), region: v.region.trim(), postalCode: v.postalCode.trim(), country: v.country }; onSaved(await account.saveProfile(patch)); });
  };
  return (
    <form onSubmit={submit} noValidate className="settings-form">
      <p className="muted">Everything here is optional. Your contact details are never shared with other people or added to exports unless you choose to.</p>
      <Field id="phone" label="Phone number" optional type="tel" inputMode="tel" autoComplete="tel" maxLength={40} value={v.phone} onChange={set('phone')} error={phoneError} hint="Include the country code if you like. Lengths differ between countries." />
      <div className="field">
        <label className="field-label" htmlFor="contact-country">Country or territory<span className="optional"> (optional)</span></label>
        <select id="contact-country" value={v.country} onChange={(e) => set('country')(e.target.value)} autoComplete="country">
          <option value="">Not specified</option>
          {countriesByRegion().map((g) => <optgroup key={g.region} label={g.region}>{g.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>)}
        </select>
        <span className="field-hint">This is where you can be reached. It does not change the location of any project.</span>
      </div>
      <Field id="address" label="Address" optional value={v.addressLine} onChange={set('addressLine')} autoComplete="street-address" maxLength={160} />
      <div className="form-grid">
        <Field id="city" label="City or town" optional value={v.city} onChange={set('city')} autoComplete="address-level2" maxLength={80} />
        <Field id="region" label="Region, state or province" optional value={v.region} onChange={set('region')} autoComplete="address-level1" maxLength={80} />
      </div>
      <Field id="postal" label="Postal or ZIP code" optional value={v.postalCode} onChange={set('postalCode')} autoComplete="postal-code" maxLength={20} />
      <div className="form-footer"><SaveLine status={status} /><button type="submit" className="button primary" disabled={status.state === 'saving' || !dirty}>{status.state === 'saving' ? 'Saving…' : 'Save contact details'}</button></div>
    </form>
  );
}
function PreferencesPanel({ account, profile, onSaved }: { account: AccountService; profile: Profile; onSaved: (p: Profile) => void }) {
  const [currency, setCurrency] = useState(profile.defaultCurrency);
  const [units, setUnits] = useState(profile.defaultUnits);
  const [updates, setUpdates] = useState(profile.marketingUpdates);
  const { status, run } = useSaveStatus();
  const dirty = currency !== profile.defaultCurrency || units !== profile.defaultUnits || updates !== profile.marketingUpdates;
  useUnsavedWarning(dirty);
  const submit = async (event: FormEvent) => { event.preventDefault(); await run(async () => { onSaved(await account.saveProfile({ defaultCurrency: currency, defaultUnits: units, marketingUpdates: updates })); }); };
  return (
    <form onSubmit={submit} className="settings-form">
      <p className="muted">These are starting points for <strong>new</strong> projects. Existing projects, saved estimates and their prices are never converted or changed.</p>
      <div className="field">
        <label className="field-label" htmlFor="pref-currency">Currency for new projects</label>
        <select id="pref-currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
          <option value="">Use the project country’s currency</option>
          {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <fieldset className="radio-group"><legend className="field-label">Units for new projects</legend>
        <label><input type="radio" name="units" checked={units === 'metric'} onChange={() => setUnits('metric')} /> Metric (metres, kilograms)</label>
        <label><input type="radio" name="units" checked={units === 'imperial'} onChange={() => setUnits('imperial')} /> Imperial (feet, pounds)</label>
      </fieldset>
      <label className="check-row"><input type="checkbox" checked={updates} onChange={(e) => setUpdates(e.target.checked)} /><span><strong>Product updates by email</strong><span className="field-hint">Off unless you turn it on. Account and security emails are always sent, because the service needs them.</span></span></label>
      <div className="form-footer"><SaveLine status={status} /><button type="submit" className="button primary" disabled={status.state === 'saving' || !dirty}>{status.state === 'saving' ? 'Saving…' : 'Save preferences'}</button></div>
    </form>
  );
}
