// Step 1: name, country, currency. Any country in the world can be chosen.
import { Info } from 'lucide-react';
import { ALL_COUNTRIES, countriesByRegion, getCountry } from '../estimator/countries';
import type { Project } from '../domain/types';
import { Field, Note } from './common';

const CURRENCIES = Array.from(new Set(ALL_COUNTRIES.map((c) => c.currency))).sort();
const groups = countriesByRegion();

interface Props { project: Project; savedPrices: number; onCountry: (code: string) => void; update: (patch: Partial<Project>) => void }

export function AboutStep({ project, savedPrices, onCountry, update }: Props) {
  const country = getCountry(project.country);
  return (
    <section className="card">
      <div className="section-heading">
        <div>
          <h2>Tell us about your project</h2>
          <p className="muted">Just the basics. The country decides which building materials and styles we suggest.</p>
        </div>
        <span className="required-note">* Required</span>
      </div>
      <div className="form-grid">
        <Field label="Project name" required><input value={project.name} onChange={(e) => update({ name: e.target.value })} placeholder="e.g. Family home in Kumasi" maxLength={120} /></Field>
        <Field label="Where will you build?" required hint="Pick the country. Islands and territories are included.">
          <select value={project.country} onChange={(e) => onCountry(e.target.value)}>
            <option value="">Select a country</option>
            {groups.map((g) => <optgroup key={g.region} label={g.region}>{g.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>)}
          </select>
        </Field>
        <Field label="Town or city (optional)"><input value={project.region} onChange={(e) => update({ region: e.target.value })} placeholder="e.g. Kumasi" maxLength={120} /></Field>
        <Field label="Currency for prices" hint={country ? `Suggested for ${country.name}: ${country.currency}` : undefined}>
          <select value={project.currency} onChange={(e) => update({ currency: e.target.value })}>
            {Array.from(new Set([project.currency, ...CURRENCIES])).sort().map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Quality of finish" hint="Affects the description of doors, windows and fittings.">
          <select value={project.quality} onChange={(e) => update({ quality: e.target.value as Project['quality'] })}>
            <option value="basic">Basic</option><option value="standard">Standard</option><option value="premium">Premium</option>
          </select>
        </Field>
        <Field label="Measure sizes in" hint="Chosen automatically from the country. You can change it.">
          <select value={project.units} onChange={(e) => update({ units: e.target.value as Project['units'] })}>
            <option value="metric">Metres and square metres</option><option value="imperial">Feet and square feet</option>
          </select>
        </Field>
      </div>
      {country && (
        <Note tone="info">
          <Info size={18} aria-hidden="true" />
          <div>
            <strong>{country.name}</strong>
            <p>{savedPrices > 0 ? `You have ${savedPrices} saved price${savedPrices === 1 ? '' : 's'} for ${country.name}. They are filled in for you.` : `No prices saved for ${country.name} yet. You can type them in, upload a price sheet, and the app remembers them for next time.`}</p>
          </div>
        </Note>
      )}
    </section>
  );
}
