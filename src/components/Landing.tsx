// Public landing page. Everything here is marketing copy and a clearly labelled example table:
// no live prices, customer logos, testimonials or accuracy claims.
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, FileText, Globe2, Home, Menu, MessageSquare, ShieldCheck, Upload, X } from 'lucide-react';
import { countriesByRegion, getCountry } from '../estimator/countries';
import type { SessionUser } from '../lib/auth';
import { RetailerSource, retailersFor, START_COUNTRY_KEY, START_PLACE_KEY } from '../landing/retailers';
import type { SourcesService } from '../lib/sources';
import { Avatar } from './TopBar';
import { Logo } from './Logo';
interface Props { user: SessionUser | null; avatarUrl: string | null; navigate: (path: string) => void; supportEmail: string | null; sources: SourcesService }
const STATUS_LABEL: Record<RetailerSource['status'], string> = { 'directory-only': 'Directory example · not connected', pending: 'Directory example · connection pending', connected: 'Authorized source', blocked: 'Directory example · not connected' };
const SAMPLE_ROWS: Array<[string, string, string]> = [['Cement', '100 bags', '11,000'], ['Concrete blocks', '500 units', '4,500'], ['Reinforcement', '20 sample lengths', '2,400'], ['Roof covering', '40 m²', '6,000']];
const FAQS: Array<[string, string]> = [
  ['Do I need architectural drawings?', 'No. Start with guided questions for a preliminary planning estimate, or upload drawings (PDF, PNG or JPEG) and confirm the sizes that are read from them. Unknown sizes and assumptions stay visible.'],
  ['Where do material prices come from?', 'You can type prices, import your own price list, or search online where that feature is switched on. A price found online is shown with its source page and date. If no comparable price is found, the item stays unpriced and the estimate is marked incomplete. Nothing is filled in with a guess.'],
  ['Can I include furniture and appliances?', 'Yes. Furnishing is optional and has its own subtotal, so you can compare a construction-only budget with a furnished one.'],
  ['Can I save my project and return later?', 'Yes. Projects belong to your account and are private to you. You can return to them from any device and save numbered revisions of an estimate.'],
  ['Is the estimate a supplier quote?', 'No. It is a planning estimate with the scope, assumptions and evidence shown for review. Confirm important quantities, rates and exclusions with the right professionals before you commit to construction.'],
];
const stored = (key: string) => { try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; } };
export const storedStartCountry = () => stored(START_COUNTRY_KEY);
export const storedStartPlace = () => stored(START_PLACE_KEY).slice(0, 80);
export function Landing({ user, avatarUrl, navigate, supportEmail, sources }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [path, setPath] = useState<'plans' | 'ideas'>('plans');
  const [country, setCountry] = useState(() => (getCountry(storedStartCountry()) ? storedStartCountry() : 'GH'));
  const [place, setPlace] = useState(storedStartPlace);
  const [directory, setDirectory] = useState<RetailerSource[] | null>(null);
  const groups = useMemo(() => countriesByRegion(), []);
  useEffect(() => { let alive = true; sources.list().then((list) => { if (alive) setDirectory(list); }).catch(() => { if (alive) setDirectory([]); }); return () => { alive = false; }; }, [sources]);
  const retailers = retailersFor(directory ?? [], country);
  const countryName = getCountry(country)?.name ?? country;
  const go = (to: string) => (event: React.MouseEvent) => { event.preventDefault(); setMenuOpen(false); navigate(to); };
  const link = (to: string, label: React.ReactNode, className?: string) => <a href={to} className={className} onClick={go(to)}>{label}</a>;
  const pickCountry = (code: string) => { setCountry(code); try { sessionStorage.setItem(START_COUNTRY_KEY, code); } catch { /* storage unavailable */ } };
  const pickPlace = (value: string) => { const v = value.slice(0, 80); setPlace(v); try { if (v.trim()) sessionStorage.setItem(START_PLACE_KEY, v.trim()); else sessionStorage.removeItem(START_PLACE_KEY); } catch { /* storage unavailable */ } };
  const start = user ? '/projects' : '/signup';
  return (
    <div className="landing">
      <a className="skip-link" href="#main">Skip to main content</a>
      <header className="lp-wrap lp-header">
        <a href="/" className="lp-brand" aria-label="BuildScope home" onClick={go('/')}><Logo size={40} /></a>
        <nav id="lp-nav" className={`lp-nav${menuOpen ? ' open' : ''}`} aria-label="Main navigation">
          <a href="#how" onClick={() => setMenuOpen(false)}>How it works</a>
          <a href="#suppliers" onClick={() => setMenuOpen(false)}>Retailer prices</a>
          <a href="#inside" onClick={() => setMenuOpen(false)}>Why BuildScope</a>
          <a href="#faq" onClick={() => setMenuOpen(false)}>FAQs</a>
          {supportEmail && <a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a>}
        </nav>
        <div className="lp-actions">
          {user ? <>
            {link('/projects', 'My projects', 'lp-button ghost')}
            <a href="/settings/profile" className="lp-chip" aria-label={`Account settings for ${user.name}`} onClick={go('/settings/profile')}><Avatar name={user.name} url={avatarUrl} size={32} /><span className="lp-chip-name">{user.name.split(' ')[0]}</span></a>
          </> : <>
            {link('/login', 'Log in', 'lp-button ghost')}
            {link('/signup', <>Start an estimate <ArrowRight size={16} aria-hidden="true" /></>, 'lp-button primary lp-hide-small')}
          </>}
          <button type="button" className="lp-button ghost lp-menu" aria-expanded={menuOpen} aria-controls="lp-nav" onClick={() => setMenuOpen((o) => !o)}>{menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}<span className="sr-only">Menu</span></button>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <section className="lp-wrap lp-hero">
          <div className="lp-hero-copy">
            <span className="lp-eyebrow">From first plan to final finish</span>
            <h1>Know your build.<br /><em>Before you build.</em></h1>
            <p>Bring your plans, or start with a few simple answers. Build a material breakdown, research familiar suppliers in your project’s country, and keep every assumption in view.</p>
            <div className="lp-hero-buttons">
              {link(start, <>Start your estimate <ArrowRight size={16} aria-hidden="true" /></>, 'lp-button primary')}
              <a href="#inside" className="lp-button outline">Explore a sample <FileText size={16} aria-hidden="true" /></a>
            </div>
            <ul className="lp-trust"><li><ShieldCheck size={14} aria-hidden="true" /> Private workspace</li><li><Globe2 size={14} aria-hidden="true" /> Country-specific sources</li><li><FileText size={14} aria-hidden="true" /> Reviewable estimates</li></ul>
            <p className="lp-note"><Check size={14} aria-hidden="true" /> Drawings optional. No technical background needed.</p>
          </div>
          <div className="lp-hero-art">
            <img src="/hero-residence.jpg" width="1280" height="853" alt="Illustrative contemporary home model resting on an architectural plan" />
            <span className="lp-image-tag">Illustrative architectural concept</span>
            <div className="lp-float" aria-label="Example of the material breakdown">
              <div className="lp-float-head"><span>Your material breakdown</span><b className="lp-pill amber">Example</b></div>
              <strong>Every detail, in view.</strong>
              <div><span>Cement &amp; aggregates</span><span className="lp-ok"><Check size={12} aria-hidden="true" /> Itemized</span></div>
              <div><span>Roofing &amp; finishes</span><span className="lp-ok"><Check size={12} aria-hidden="true" /> Reviewable</span></div>
              <div><span>Room furnishing</span><b className="lp-pill">Optional</b></div>
            </div>
          </div>
        </section>
        <div className="lp-wrap lp-audience"><span>Made for the people behind every build.</span><span><Home size={16} aria-hidden="true" /> Homeowners</span><span><FileText size={16} aria-hidden="true" /> Building professionals</span><span><Globe2 size={16} aria-hidden="true" /> Property developers</span></div>

        <section id="suppliers" className="lp-wrap lp-suppliers" aria-labelledby="suppliers-title">
          <div className="lp-split">
            <div><span className="lp-eyebrow">Familiar suppliers. Clearer evidence.</span><h2 id="suppliers-title">Your country.<br />Your building-material stores.</h2></div>
            <p>Start with established retailers and reputable local merchants. Compare the right material specification, local store and purchase unit, with the source kept in view.</p>
          </div>
          <div className="lp-panel">
            <div className="lp-controls">
            <div className="lp-field">
              <label htmlFor="lp-country">Where is your project?</label>
              <select id="lp-country" value={country} onChange={(e) => pickCountry(e.target.value)}>
                {groups.map((g) => <optgroup key={g.region} label={g.region}>{g.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>)}
              </select>
            </div>
            <div className="lp-field">
              <label htmlFor="lp-place">City or town <span className="lp-hint">(optional)</span></label>
              <input id="lp-place" value={place} onChange={(e) => pickPlace(e.target.value)} maxLength={80} placeholder="e.g. Accra" autoComplete="address-level2" />
              <span className="lp-hint">We remember both for your first project. You can change them there.</span>
            </div>
            </div>
            <div aria-live="polite" className="lp-results">
              <div className="lp-results-head"><h3>{countryName}</h3>{directory && <b className="lp-pill">{retailers.length} {retailers.length === 1 ? 'source' : 'sources'} listed</b>}</div>
              {directory === null && <p className="lp-gap" role="status">Loading sources…</p>}
              {directory !== null && retailers.length > 0
                ? <ul className="lp-cards">{retailers.map((r) => (
                  <li key={r.id}><span className="lp-mono" aria-hidden="true">{r.monogram}</span><h4>{r.name}</h4><p>{r.note}</p>
                    <a href={r.url} target="_blank" rel="noopener noreferrer">Visit official retailer<span className="sr-only"> ({r.name}, opens in a new tab)</span> <ArrowRight size={14} aria-hidden="true" /></a>
                    <b className="lp-pill amber">{STATUS_LABEL[r.status]}</b></li>
                ))}</ul>
                : directory !== null && <p className="lp-gap">No curated retailer is listed for {countryName} yet. BuildScope looks for reputable local construction merchants and shows the source and date of any price it finds. A missing catalog is never filled in with a guess.</p>}
            </div>
            <ul className="lp-flow"><li><Check size={14} aria-hidden="true" /> Match the specification</li><li><Check size={14} aria-hidden="true" /> Confirm the local store</li><li><Check size={14} aria-hidden="true" /> Show source and date</li><li><Check size={14} aria-hidden="true" /> Flag missing prices</li></ul>
            <p className="lp-fine">Listing a retailer here does not make it a partner. Only a source marked “Authorized source” has an approved connection, and no prices are shown on this page. Country, store, seller, pack size, tax and delivery all affect whether two prices are comparable. Price coverage is being validated starting with Ghana.</p>
          </div>
        </section>

        <section id="how" className="lp-wrap lp-section" aria-labelledby="how-title">
          <div className="lp-heading"><span className="lp-eyebrow">A simpler starting point</span><h2 id="how-title">Big plans.<br />Three clear steps.</h2><p>Turn what you know about your project into a budget you can understand and refine.</p></div>
          <ol className="lp-steps">
            <li><span className="lp-step-no">01 / Describe</span><h3>Tell us what you’re building.</h3><p>Choose your country, answer a few straightforward questions, and upload plans if you have them.</p><small>Guided questions or a professional form</small></li>
            <li><span className="lp-step-no">02 / Discover</span><h3>See what goes into it.</h3><p>Review a material breakdown and location-aware price research, with assumptions and missing rates made visible.</p><small>Materials, quantities, price evidence</small></li>
            <li><span className="lp-step-no">03 / Refine</span><h3>Make the budget yours.</h3><p>Adjust the scope, include furnishing if you wish, and save a revision to return to when your plans evolve.</p><small>Saved projects and clear exports</small></li>
          </ol>
        </section>

        <section id="inside" className="lp-wrap lp-inside" aria-labelledby="inside-title">
          <div>
            <span className="lp-eyebrow">Clarity in every line</span>
            <h2 id="inside-title">A budget you can<br />look into.</h2>
            <p>No unexplained lump sum. See the quantities, assumptions and price evidence behind each part of your build.</p>
            <ul className="lp-checks"><li><Check size={16} aria-hidden="true" /> Local materials and construction systems</li><li><Check size={16} aria-hidden="true" /> Sources, dates and editable prices</li><li><Check size={16} aria-hidden="true" /> Missing information stays visible</li><li><Check size={16} aria-hidden="true" /> Furnishing kept separate and optional</li></ul>
            {link(start, <>Start your estimate <ArrowRight size={16} aria-hidden="true" /></>, 'lp-button primary')}
          </div>
          <div className="lp-sample">
            <div className="lp-sample-head"><div><small>Accra, Ghana · example</small><h3>Selected materials</h3></div><b className="lp-pill amber">Synthetic rates</b></div>
            <div className="lp-table-wrap" role="region" aria-label="Example selected material costs" tabIndex={0}>
              <table><thead><tr><th scope="col">Material</th><th scope="col">Quantity</th><th scope="col" className="num">Cost (GHS)</th></tr></thead>
                <tbody>{SAMPLE_ROWS.map(([name, qty, cost]) => <tr key={name}><th scope="row">{name}</th><td>{qty}</td><td className="num">{cost}</td></tr>)}</tbody></table>
            </div>
            <div className="lp-sample-foot"><div><small>Illustrative materials subtotal</small><strong className="num">GHS 23,900</strong></div><b className="lp-pill">Example only</b></div>
            <p className="lp-fine">Synthetic example. Not live market prices and not a complete building budget. Labor, delivery and taxes are excluded.</p>
          </div>
        </section>

        <section className="lp-wrap lp-paths" aria-labelledby="paths-title">
          <div className="lp-path-box">
            <span className="lp-eyebrow">Start where you are</span>
            <div className="lp-toggle" role="group" aria-label="Choose how you want to start">
              <button type="button" aria-pressed={path === 'plans'} onClick={() => setPath('plans')}><FileText size={16} aria-hidden="true" /> I have drawings</button>
              <button type="button" aria-pressed={path === 'ideas'} onClick={() => setPath('ideas')}><MessageSquare size={16} aria-hidden="true" /> I have an idea</button>
            </div>
            <div className="lp-path-preview" aria-live="polite">
              {path === 'plans'
                ? <><Upload size={22} aria-hidden="true" /><h3>Bring your drawings.</h3><p>PDF, PNG or JPEG. Review the sizes read from them, and the assumptions, before relying on quantities.</p><b className="lp-pill">Plans + simple questions</b></>
                : <><MessageSquare size={22} aria-hidden="true" /><h3>“A three-bedroom home in Accra.”</h3><p>Start with your country, approximate size, number of floors and finish preferences.</p><b className="lp-pill">Questions first · drawings optional</b></>}
            </div>
          </div>
          <div>
            <span className="lp-eyebrow">Plans in hand? Or just a possibility?</span>
            <h2 id="paths-title">There’s a way<br />to begin.</h2>
            <p>Upload your architectural design or work through a short set of questions. Use the guided view for a simple start, or open the detailed forms when you have more information.</p>
            {link(start, <>Find your starting point <ArrowRight size={16} aria-hidden="true" /></>, 'lp-link')}
          </div>
        </section>

        <section id="faq" className="lp-wrap lp-faq" aria-labelledby="faq-title">
          <div><span className="lp-eyebrow">A little more clarity</span><h2 id="faq-title">Before you<br />break ground.</h2>
            {supportEmail && <><p className="lp-muted">Have another question?</p><a className="lp-link" href="#contact">Get in touch <ArrowRight size={14} aria-hidden="true" /></a></>}</div>
          <div className="lp-faq-list">{FAQS.map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </section>

        <section className="lp-wrap lp-section">
          <div className="lp-cta"><span className="lp-eyebrow">A clearer next step</span><h2>Your next build starts with clarity.</h2><p>Give your plans a place to grow, and your budget a basis you can understand.</p>
            {link(start, <>Let’s explore your project <ArrowRight size={16} aria-hidden="true" /></>, 'lp-button primary')}</div>
        </section>
      </main>
      <footer className="lp-wrap lp-footer">
        <div className="lp-footer-row">
          <a href="/" aria-label="BuildScope home" onClick={go('/')}><Logo size={34} /></a>
          <div className="lp-footer-links" id="contact">
            {supportEmail && <a href={`mailto:${supportEmail}`}>Contact us: {supportEmail}</a>}
            {user ? link('/settings/profile', 'My account') : link('/login', 'Log in')}
          </div>
        </div>
        <p>BuildScope. From blueprint to building budget. Planning estimates require professional review.</p>
      </footer>
    </div>
  );
}
