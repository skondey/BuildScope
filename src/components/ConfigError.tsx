// Shown instead of any sign-in UI when the backend is not configured. Fails closed.
import { AlertTriangle } from 'lucide-react';
import { Logo } from './Logo';

export function ConfigError({ reason }: { reason: string }) {
  return (
    <main className="splash" id="main">
      <Logo size={48} />
      <div className="config-card" role="alert">
        <AlertTriangle size={22} aria-hidden="true" />
        <div>
          <h1>BuildScope is not configured</h1>
          <p>{reason || 'The backend connection settings are missing.'}</p>
          <p className="muted small">Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (the public key only) and rebuild. See DEPLOYMENT.md.</p>
        </div>
      </div>
    </main>
  );
}
