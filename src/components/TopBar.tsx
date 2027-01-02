// Shared application header: logo, optional context, save status, user and sign out.
import { LogOut, LockKeyhole, Menu, Users } from 'lucide-react';
import { useContext } from 'react';
import type { SessionUser } from '../lib/auth';
import { AccountChrome } from './AccountChrome';
import { Logo } from './Logo';

export type SaveState = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error' | 'conflict' | 'offline';

export function SaveBadge({ state, savedAt, onRetry }: { state: SaveState; savedAt: string | null; onRetry: () => void }) {
  if (state === 'idle') return null;
  const time = savedAt ? new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  const text = { unsaved: 'Unsaved changes', saving: 'Saving…', saved: `Saved at ${time}`, error: 'Couldn’t save', conflict: 'Newer version exists', offline: 'Offline. Changes are not saved' }[state];
  const tone = state === 'saved' ? 'reviewed' : state === 'saving' || state === 'unsaved' ? 'neutral' : 'error';
  return (
    <span className="save-status" role="status" aria-live="polite">
      <span className={`badge ${tone}`}>{text}</span>
      {state === 'error' && <button type="button" className="link-button save-retry" onClick={onRetry}>Retry</button>}
    </span>
  );
}

interface Props { user: SessionUser; onSignOut: () => void; title?: string; eyebrow?: string; onHome?: () => void; navOpen?: boolean; onToggleNav?: () => void; save?: React.ReactNode; onAdmin?: () => void }

/** The person's picture, or their initials when there is none. */
export function Avatar({ name, url, size = 36 }: { name: string; url: string | null; size?: number }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'U';
  return <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">{url ? <img src={url} alt="" /> : initials}</span>;
}
export function TopBar({ user, onSignOut, title, eyebrow = 'Current project', onHome, navOpen, onToggleNav, save, onAdmin }: Props) {
  const { avatarUrl, onAccount } = useContext(AccountChrome);
  return (
    <>
      <header className="topbar">
        {onToggleNav && <button className="menu-button" aria-expanded={navOpen} aria-controls="side-nav" onClick={onToggleNav}><Menu size={18} aria-hidden="true" /><span>Menu</span></button>}
        <button className="brand brand-button" onClick={onHome} aria-label="BuildScope, go to my projects" disabled={!onHome}><Logo size={38} /></button>
        {title && <div className="topbar-title"><span className="eyebrow">{eyebrow}</span><strong>{title}</strong></div>}
        <div className="topbar-meta">
          {save}
          {user.demo ? <span className="demo-pill">Demo mode</span> : <span className="privacy"><LockKeyhole size={14} aria-hidden="true" /> Private to your account</span>}
          {onAdmin && <button className="button secondary admin-link" onClick={onAdmin} aria-label="Admin: people and access"><Users size={16} aria-hidden="true" /><span className="signout-label">Admin</span></button>}
          {onAccount
            ? <button type="button" className="user-chip user-chip-button" onClick={onAccount} aria-label={`Account settings for ${user.name}`}><Avatar name={user.name} url={avatarUrl} /><span className="user-name">{user.name}</span></button>
            : <span className="user-chip"><Avatar name={user.name} url={avatarUrl} /><span className="user-name">{user.name}</span></span>}
          <button className="button secondary signout" onClick={onSignOut} aria-label="Sign out"><LogOut size={16} aria-hidden="true" /><span className="signout-label">Sign out</span></button>
        </div>
      </header>
      {user.demo && <div className="demo-strip" role="note">Local development mode · nothing is saved to a database</div>}
    </>
  );
}
