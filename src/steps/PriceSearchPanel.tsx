// "Find prices online": runs the search in small batches with progress, and can be cancelled.
import { Globe, Loader2, Square } from 'lucide-react';

export interface SearchState { running: boolean; done: number; total: number; found: number; message: string }
interface Props { enabled: boolean; missing: number; state: SearchState; countryName: string; onStart: () => void; onCancel: () => void }

export function PriceSearchPanel({ enabled, missing, state, countryName, onStart, onCancel }: Props) {
  const pct = state.total ? Math.round((state.done / state.total) * 100) : 0;
  return (
    <div className="search-panel">
      <div className="search-panel-head">
        <div>
          <h3><Globe size={16} aria-hidden="true" /> Find prices online</h3>
          <p className="muted small">
            {enabled
              ? `We search shop and price pages in ${countryName || 'your country'} and show the source for every price. Where no page gives a price, we give an AI estimate for the country, clearly marked, with a range. Check estimates with a local supplier.`
              : 'Online price search is off in local demo mode. It runs on your Supabase project once the search functions are set up.'}
          </p>
        </div>
        {state.running
          ? <button className="button secondary" onClick={onCancel}><Square size={14} aria-hidden="true" />Stop</button>
          : <button className="button primary" onClick={onStart} disabled={!enabled || missing === 0}>{missing === 0 ? 'All items have prices' : `Search for ${missing} price${missing === 1 ? '' : 's'}`}</button>}
      </div>
      {state.running && (
        <div className="progress">
          <progress value={state.done} max={Math.max(1, state.total)} aria-label="Price search progress">{pct}%</progress>
          <p className="muted small"><Loader2 size={14} className="spin" aria-hidden="true" /> Searched {state.done} of {state.total}. Found {state.found} so far. This can take a few minutes.</p>
        </div>
      )}
      {!state.running && state.message && <p className="search-result" role="status">{state.message}</p>}
    </div>
  );
}
