// Step 3: a few plain questions. Every answer has a default, so "I'm not sure" always works.
import { ArrowRight, Building2, Home, Info, Store } from 'lucide-react';
import { getCountry } from '../estimator/countries';
import { EstimateAnswers } from '../estimator/geometry';
import { Choice } from './Choice';
import { Field, Note, SQM_TO_SQFT } from './common';
import { NumberInput } from './NumberInput';
import { PlanReadingPanel, PlanFieldKey } from './PlanReadingPanel';
import type { PlanReading } from '../../supabase/functions/_shared/planReading.ts';
import type { DrawingDocument } from '../domain/types';

interface Props { answers: EstimateAnswers; imperial: boolean; hasPlan: boolean; hasList: boolean; documents: DrawingDocument[]; aiEnabled: boolean; reading: PlanReading | null; reading_busy: boolean; readingError: string; onChange: (patch: Partial<EstimateAnswers>) => void; onBuild: () => void; onRead: (documentId: string) => void; onApplyReading: (keys: PlanFieldKey[]) => void }

const toDisplay = (m2: number | null, imperial: boolean) => (m2 === null ? '' : String(Math.round(imperial ? m2 * SQM_TO_SQFT : m2)));
const fromDisplay = (text: string, imperial: boolean): number | null => {
  const n = Number(text);
  return text.trim() === '' || !Number.isFinite(n) || n <= 0 ? null : imperial ? n / SQM_TO_SQFT : n;
};
const count = (text: string): number => { const n = Math.floor(Number(text)); return Number.isFinite(n) && n >= 0 ? n : 0; };
const optionalCount = (text: string): number | null => (text.trim() === '' ? null : count(text));

export function QuestionsStep({ answers: a, imperial, hasPlan, hasList, documents, aiEnabled, reading, reading_busy, readingError, onChange, onBuild, onRead, onApplyReading }: Props) {
  const country = getCountry(a.country);
  const unit = imperial ? 'square feet' : 'square metres';
  return (
    <section className="card">
      <div className="section-heading">
        <div>
          <h2>A few quick questions</h2>
          <p className="muted">{hasPlan ? 'Use your plan to answer these. The floor area matters most.' : 'No plan? No problem. Answer as best you can. Anything you skip is estimated for you.'}</p>
        </div>
      </div>

      <PlanReadingPanel documents={documents} enabled={aiEnabled} imperial={imperial} reading={reading} busy={reading_busy} error={readingError} onRead={onRead} onApply={onApplyReading} />

      <Choice legend="What are you building?" name="use" value={a.use} onChange={(use) => onChange({ use })} options={[{ value: 'house', label: 'A house', art: <Home size={26} /> }, { value: 'apartments', label: 'An apartment building', art: <Building2 size={26} /> }, { value: 'commercial', label: 'A shop or office', art: <Store size={26} /> }]} />

      <div className="form-grid question-grid">
        <Field label={`How big is it in total? (${unit})`} hint={a.floorAreaM2 === null ? 'Not sure? Leave empty and we estimate from the bedrooms.' : 'Add up every floor.'}>
          <NumberInput min="0" value={a.floorAreaM2 === null ? null : Math.round(imperial ? a.floorAreaM2 * SQM_TO_SQFT : a.floorAreaM2)} onValue={(v) => onChange({ floorAreaM2: v === null || v <= 0 ? null : imperial ? v / SQM_TO_SQFT : v })} placeholder="I'm not sure" />
        </Field>
        <Field label="How many floors?"><NumberInput min="1" max="10" value={a.storeys} onValue={(v) => onChange({ storeys: Math.max(1, Math.floor(v ?? 1)) })} /></Field>
        <Field label="How many bedrooms?"><NumberInput min="0" max="60" emptyIsZero value={a.bedrooms} onValue={(v) => onChange({ bedrooms: Math.max(0, Math.floor(v ?? 0)) })} /></Field>
        <Field label="How many bathrooms or toilets?"><NumberInput min="0" max="60" emptyIsZero value={a.bathrooms} onValue={(v) => onChange({ bathrooms: Math.max(0, Math.floor(v ?? 0)) })} /></Field>
      </div>

      <Choice legend="What will the walls be made of?" help={country ? `Usual choice in ${country.name} is preselected.` : undefined} name="walls" value={a.walls} onChange={(walls) => onChange({ walls })}
        options={[{ value: 'blocks', label: 'Concrete blocks', hint: 'Cement, sand, blocks', art: <i className="swatch swatch-blocks" /> }, { value: 'bricks', label: 'Clay bricks', hint: 'Fired bricks and mortar', art: <i className="swatch swatch-bricks" /> }, { value: 'timber', label: 'Timber frame', hint: 'Wood studs, drywall', art: <i className="swatch swatch-studs" /> }]} />
      <Choice legend="What kind of roof?" name="roof" value={a.roof} onChange={(roof) => onChange({ roof })}
        options={[{ value: 'metal', label: 'Metal sheets', art: <i className="swatch swatch-metal" /> }, { value: 'tiles', label: 'Roof tiles', art: <i className="swatch swatch-rooftiles" /> }, { value: 'shingles', label: 'Shingles', art: <i className="swatch swatch-shingles" /> }, { value: 'slab', label: 'Flat concrete roof', art: <i className="swatch swatch-concrete" /> }]} />
      <Choice legend="How will the floors be finished?" name="floor" value={a.floorFinish} onChange={(floorFinish) => onChange({ floorFinish })}
        options={[{ value: 'tiles', label: 'Tiles', art: <i className="swatch swatch-tiles" /> }, { value: 'wood', label: 'Wood or laminate', art: <i className="swatch swatch-wood" /> }, { value: 'concrete', label: 'Plain smooth concrete', art: <i className="swatch swatch-concrete" /> }]} />
      <Choice legend="Do you want ceilings?" name="ceiling" value={a.ceiling ? 'yes' : 'no'} onChange={(v) => onChange({ ceiling: v === 'yes' })}
        options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No, open roof' }]} />

      <details className="more-details">
        <summary>More details (optional)</summary>
        <div className="form-grid question-grid">
          <Field label="Building length (metres)" hint="The longest outside side. Gives a truer wall length than a guess."><NumberInput min="2" step="any" value={a.lengthM ?? null} onValue={(v) => onChange({ lengthM: v !== null && v >= 2 ? v : null })} placeholder="Work it out for me" /></Field>
          <Field label="Building width (metres)" hint="The shorter outside side."><NumberInput min="2" step="any" value={a.widthM ?? null} onValue={(v) => onChange({ widthM: v !== null && v >= 2 ? v : null })} placeholder="Work it out for me" /></Field>
          <Field label="Number of windows" hint="Leave empty and we work it out from the rooms."><NumberInput min="0" value={a.windows} onValue={(v) => onChange({ windows: v === null ? null : Math.max(0, Math.floor(v)) })} placeholder="Work it out for me" /></Field>
          <Field label="Number of doors" hint="Include front and back doors."><NumberInput min="1" value={a.doors} onValue={(v) => onChange({ doors: v === null ? null : Math.max(1, Math.floor(v)) })} placeholder="Work it out for me" /></Field>
        </div>
      </details>

      <Note tone="info"><Info size={18} aria-hidden="true" /><span>This gives a planning estimate of the materials you will need. It is not a quote or a structural design. Have a local builder or engineer check the final list.</span></Note>
      <div className="step-cta"><button className="button primary" onClick={onBuild}>{hasList ? 'Update my materials list' : 'Show my materials list'} <ArrowRight size={16} aria-hidden="true" /></button></div>
    </section>
  );
}
