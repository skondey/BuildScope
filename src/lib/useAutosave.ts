// Debounced, serialised autosave with optimistic-concurrency conflict detection.
// "saved" is only reported after the server acknowledges the write.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SaveState } from '../components/TopBar';
import type { ProjectDraft, ProjectStatus, Repository } from './repository';

const DEBOUNCE_MS = 1500;

export function useAutosave(repo: Repository, projectId: string, initial: { version: number; draft: ProjectDraft }, draft: ProjectDraft, status: ProjectStatus) {
  const [state, setState] = useState<SaveState>('idle');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const version = useRef(initial.version);
  const lastSaved = useRef(JSON.stringify(initial.draft));
  const latest = useRef({ draft, status });
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const alive = useRef(true);
  latest.current = { draft, status };

  const flush = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) return false;
    const snapshot = JSON.stringify(latest.current.draft);
    if (snapshot === lastSaved.current) return true;
    if (!navigator.onLine) { setState('offline'); return false; }
    inFlight.current = true; setState('saving');
    try {
      const outcome = await repo.saveDraft(projectId, version.current, latest.current.draft, latest.current.status);
      if (!alive.current) return false;
      if (outcome.kind === 'conflict') { setState('conflict'); return false; }
      version.current = outcome.version; lastSaved.current = snapshot; setSavedAt(outcome.updatedAt);
      // Edits made while saving need another round trip.
      const more = JSON.stringify(latest.current.draft) !== lastSaved.current;
      setState(more ? 'unsaved' : 'saved');
      return !more;
    } catch { if (alive.current) setState('error'); return false; }
    finally { inFlight.current = false; }
  }, [repo, projectId]);

  useEffect(() => {
    if (JSON.stringify(draft) === lastSaved.current) return;
    setState((s) => (s === 'conflict' ? s : 'unsaved'));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, DEBOUNCE_MS);
    return () => clearTimeout(timer.current);
  }, [draft, status, flush]);

  useEffect(() => {
    alive.current = true;
    const online = () => { setState((s) => (s === 'offline' ? 'unsaved' : s)); void flush(); };
    const offline = () => setState('offline');
    const beforeUnload = (event: BeforeUnloadEvent) => { if (JSON.stringify(latest.current.draft) !== lastSaved.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('online', online); window.addEventListener('offline', offline); window.addEventListener('beforeunload', beforeUnload);
    return () => { alive.current = false; window.removeEventListener('online', online); window.removeEventListener('offline', offline); window.removeEventListener('beforeunload', beforeUnload); };
  }, [flush]);

  /** Saves immediately and waits for any in-flight save. Returns true when the server holds the latest edits. */
  const saveNow = useCallback(async () => {
    clearTimeout(timer.current);
    for (let attempt = 0; attempt < 3; attempt++) { if (inFlight.current) { await new Promise((r) => setTimeout(r, 200)); continue; } if (await flush()) return true; }
    return JSON.stringify(latest.current.draft) === lastSaved.current;
  }, [flush]);

  /** Adopt a version fetched after a conflict, then optionally overwrite with local edits. */
  const adopt = useCallback((next: { version: number; draft: ProjectDraft }) => { version.current = next.version; lastSaved.current = JSON.stringify(next.draft); setState('saved'); }, []);
  const rebase = useCallback((nextVersion: number) => { version.current = nextVersion; setState('unsaved'); void flush(); }, [flush]);
  const hasUnsaved = () => JSON.stringify(latest.current.draft) !== lastSaved.current;

  return { state, savedAt, saveNow, retry: () => { void flush(); }, adopt, rebase, hasUnsaved };
}
