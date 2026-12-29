// "Read my plan": shows what was found on the drawing and lets the user choose what to use.
import { useEffect, useState } from 'react';
import { FileSearch, Loader2 } from 'lucide-react';
import type { PlanReading } from '../../supabase/functions/_shared/planReading.ts';
import type { DrawingDocument } from '../domain/types';
import { SQM_TO_SQFT } from './common';

export type PlanFieldKey = 'floorAreaM2' | 'storeys' | 'bedrooms' | 'bathrooms' | 'windows' | 'doors' | 'lengthM' | 'widthM' | 'walls' | 'roof' | 'use';
const ORDER: PlanFieldKey[] = ['floorAreaM2', 'storeys', 'bedrooms', 'bathrooms', 'windows', 'doors', 'lengthM', 'widthM', 'walls', 'roof', 'use'];
const LABEL: Record<PlanFieldKey, string> = { floorAreaM2: 'Total floor area', storeys: 'Floors', bedrooms: 'Bedrooms', bathrooms: 'Bathrooms and toilets', windows: 'Windows', doors: 'Doors', lengthM: 'Building length', widthM: 'Building width', walls: 'Walls', roof: 'Roof', use: 'Type of building' };
const WORDS: Record<string, string> = { blocks: 'Concrete blocks', bricks: 'Clay bricks', timber: 'Timber frame', metal: 'Metal sheets', tiles: 'Roof tiles', shingles: 'Shingles', slab: 'Flat concrete roof', house: 'A house', apartments: 'An apartment building', commercial: 'A shop or office' };
const HOW = { stated: 'written on the plan', counted: 'counted on the plan', estimated: 'added up from written sizes, check it' } as const;

interface Props { documents: DrawingDocument[]; enabled: boolean; imperial: boolean; reading: PlanReading | null; busy: boolean; error: string; onRead: (documentId: string) => void; onApply: (keys: PlanFieldKey[]) => void }

export function PlanReadingPanel({ documents, enabled, imperial, reading, busy, error, onRead, onApply }: Props) {
  const [picked, setPicked] = useState<Set<PlanFieldKey>>(new Set());
  const [docId, setDocId] = useState(documents[0]?.id ?? '');
  const found = reading ? ORDER.filter((k) => reading[k]) : [];
  // Anything written or counted is ticked by default. Values added up by the model are left for the user to opt in.
  useEffect(() => { setPicked(new Set(found.filter((k) => reading?.[k]?.confidence !== 'estimated'))); }, [reading]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!documents.some((d) => d.id === docId)) setDocId(documents[0]?.id ?? ''); }, [documents, docId]);
  if (documents.length === 0) return null;

  const show = (k: PlanFieldKey): string => {
    const v = reading?.[k]?.value;
    if (typeof v === 'number') return k === 'floorAreaM2' ? (imperial ? `${Math.round(v * SQM_TO_SQFT)} ft²` : `${v} m²`) : k === 'lengthM' || k === 'widthM' ? `${v} m` : String(v);
    return typeof v === 'string' ? WORDS[v] ?? v : '';
  };
  return (
    <div className="plan-panel">
      <div className="search-panel-head">
        <div>
          <h3><FileSearch size={16} aria-hidden="true" /> Read my plan</h3>
          <p className="muted small">{enabled ? 'We read the numbers written on your plan and suggest answers. Nothing changes until you choose. Sizes are never worked out by eye.' : 'Plan reading is off in local demo mode. It runs on your Supabase project once the functions are set up.'}</p>
        </div>
        <div className="plan-actions">
          {documents.length > 1 && <select value={docId} onChange={(e) => setDocId(e.target.value)} aria-label="Which plan to read">{documents.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
          <button className="button primary" onClick={() => onRead(docId)} disabled={!enabled || busy || !docId}>{busy ? <><Loader2 size={14} className="spin" aria-hidden="true" /> Reading…</> : reading ? 'Read again' : 'Read my plan'}</button>
        </div>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      {reading && (
        <div role="region" aria-label="What we found on your plan">
          {found.length === 0 ? <p className="muted">We could not read anything with confidence. Answer the questions yourself.</p> : (
            <>
              <ul className="plan-found">
                {found.map((k) => {
                  const f = reading[k]!;
                  return (
                    <li key={k}>
                      <label>
                        <input type="checkbox" checked={picked.has(k)} onChange={(e) => setPicked((cur) => { const n = new Set(cur); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />
                        <span><strong>{LABEL[k]}: {show(k)}</strong> <span className="muted small">({HOW[f.confidence]}{f.page ? `, page ${f.page}` : ''})</span><br /><span className="small muted">"{f.evidence}"</span></span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <button className="button primary" onClick={() => onApply(Array.from(picked))} disabled={picked.size === 0}>Use {picked.size} selected answer{picked.size === 1 ? '' : 's'}</button>
            </>
          )}
          {reading.notes.length > 0 && <ul className="plan-notes">{reading.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        </div>
      )}
    </div>
  );
}
