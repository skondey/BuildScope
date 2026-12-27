// One project's workflow: loads from and autosaves to the repository.
import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Info, LayoutDashboard, X } from 'lucide-react';
import { SummaryRail } from './components/SummaryRail';
import { SaveBadge, TopBar } from './components/TopBar';
import { calculateRevision } from './domain/calculations';
import { downloadCsv, downloadPdf } from './domain/exports';
import { sampleDocument, samplePrice, sampleQuantities, sampleWallPrice } from './domain/fixtures';
import { parsePriceCsv } from './domain/parsing';
import { validatePlanFile } from './domain/uploads';
import type { DrawingDocument, EstimateRevision, PriceRecord, Project, QuantityLine } from './domain/types';
import type { SessionUser } from './lib/auth';
import { LoadedProject, Repository, statusForDraft } from './lib/repository';
import { useAutosave } from './lib/useAutosave';
import { CalculateStep, countries, ExportStep, PlansStep, PricesStep, ProjectStep, steps, TakeoffStep } from './steps';
import { ImportDialog } from './components/ImportDialog';

interface Props { repo: Repository; user: SessionUser; initial: LoadedProject; onBack: () => void; onSignOut: () => void }

export function Workspace({ repo, user, initial, onBack, onSignOut }: Props) {
  const [step, setStep] = useState(0);
  const [project, setProject] = useState<Project>(initial.draft.project);
  const [documents, setDocuments] = useState<DrawingDocument[]>(initial.draft.documents);
  const [quantities, setQuantities] = useState<QuantityLine[]>(initial.draft.quantities);
  const [settings, setSettings] = useState(initial.draft.settings);
  const [prices, setPrices] = useState<PriceRecord[]>([]);
  const [revision, setRevision] = useState<EstimateRevision | null>(null);
  const [revisionCount, setRevisionCount] = useState(0);
  const [notice, setNotice] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [showImporter, setShowImporter] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  const draft = useMemo(() => ({ project, documents, quantities, settings }), [project, documents, quantities, settings]);
  const totals = useMemo(() => calculateRevision({ id: 'preview', projectId: project.id, revisionNumber: 1, createdAt: new Date().toISOString(), project, documents, quantities, prices, settings }).totals, [project, documents, quantities, prices, settings]);
  const save = useAutosave(repo, initial.id, initial, draft, statusForDraft(totals.complete, quantities.length > 0));

  useEffect(() => {
    let cancelled = false;
    repo.loadPrices().then((loaded) => { if (!cancelled) setPrices(loaded); }).catch(() => setNotice('We could not load your saved price list. Imported prices will be unavailable until you retry.'));
    repo.listRevisions(initial.id).then((list) => { if (!cancelled) setRevisionCount(list.length); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [repo, initial.id]);

  const selectedCountry = countries.find((country) => country.code === project.country);
  const updateProject = (patch: Partial<Project>) => setProject((current) => ({ ...current, ...patch, updatedAt: new Date().toISOString() }));
  const canProceed = step === 0 ? Boolean(project.name.trim() && project.country) : step === 1 ? documents.length > 0 : true;
  const next = () => { if (!canProceed) { setNotice(step === 0 ? 'Project name and country are required before continuing.' : 'Upload at least one architectural plan before continuing.'); return; } setNotice(''); setStep(Math.min(5, step + 1)); };
  const goToStep = (index: number) => { if (index <= step) { setStep(index); setNavOpen(false); } };
  const updateQuantity = (id: string, patch: Partial<QuantityLine>) => setQuantities((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
  const assignPrice = (id: string, priceId: string) => updateQuantity(id, { priceId, price: prices.find((price) => price.id === priceId) });

  const loadSample = async () => {
    setBusy(true); setNotice('Loaded the labeled offline sample. This is not analysis of an arbitrary uploaded plan.');
    setProject((c) => ({ ...c, name: c.name || 'Sample two-storey residence', country: c.country || 'GH', region: c.region || 'Greater Accra', structuralSystem: c.structuralSystem || 'Reinforced concrete frame' }));
    setDocuments([sampleDocument]); setQuantities(sampleQuantities);
    setPrices((current) => [samplePrice, sampleWallPrice, ...current.filter((p) => p.id !== samplePrice.id && p.id !== sampleWallPrice.id)]);
    setBusy(false); setStep(2);
  };
  const onFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []); event.target.value = '';
    const rejected = files.flatMap((file) => validatePlanFile(file).map((error) => `${file.name}: ${error}`));
    if (rejected.length) { setNotice(rejected.join(' ')); return; }
    setBusy(true); setNotice('Uploading to your private storage…');
    const failed: string[] = [];
    for (const file of files) {
      try { const doc = await repo.uploadDrawing(initial.id, file); setDocuments((current) => [...current, doc]); }
      catch (e) { failed.push((e as Error).message); }
    }
    setBusy(false);
    setNotice(failed.length ? `${failed.join(' ')} Uploaded files were kept. Select the failed files again to retry.` : 'Files uploaded privately. No quantity extraction is configured for arbitrary uploads; use the offline sample or connect the server adapter.');
  };
  const onRemove = async (doc: DrawingDocument) => {
    setBusy(true);
    try { await repo.removeDrawing(initial.id, doc); setDocuments((current) => current.filter((d) => d.id !== doc.id)); setNotice(`${doc.name} was removed.`); }
    catch { setNotice(`We could not remove ${doc.name}. Try again.`); } finally { setBusy(false); }
  };
  const importCsv = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setImportErrors(['Price lists must be 2 MB or smaller.']); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      const result = parsePriceCsv(String(reader.result), { importedBy: 'user import' });
      setImportErrors(result.errors);
      if (!result.records.length) return;
      try { await repo.savePrices(result.records); setPrices((current) => [...result.records, ...current.filter((p) => !result.records.some((r) => r.id === p.id))]); setNotice(`${result.records.length} price row${result.records.length === 1 ? '' : 's'} imported. Imported prices are user supplied, not independently verified.`); setShowImporter(false); }
      catch { setImportErrors(['We could not save the imported prices. Your previous prices are unchanged. Try again.']); }
    };
    reader.readAsText(file);
  };
  const buildRevision = (id: string, number: number): EstimateRevision => calculateRevision({ id, projectId: initial.id, revisionNumber: number, createdAt: new Date().toISOString(), project: structuredClone(project), documents: structuredClone(documents), quantities: structuredClone(quantities), prices: structuredClone(prices), settings: structuredClone(settings) });
  const createEstimatePreview = () => { setRevision(buildRevision('preview', revisionCount + 1)); setNotice('Calculation updated from the current inputs. Save a revision to make it immutable.'); };
  const saveCurrentRevision = async () => {
    if (!totals.complete) { setNotice('Resolve required quantities, prices, and review flags before saving a complete revision.'); return; }
    setBusy(true);
    try {
      if (!(await save.saveNow())) { setNotice('Your latest edits are not saved yet, so the revision was not created. Try again.'); return; }
      const saved = await repo.saveRevision(initial.id, buildRevision(crypto.randomUUID(), revisionCount + 1));
      setRevision(saved); setRevisionCount(saved.revisionNumber); setStep(5);
      setNotice(`Revision ${saved.revisionNumber} saved. Its quantities and prices are now immutable.`);
    } catch (e) { setNotice((e as Error).message || 'We could not save the revision. Nothing was changed, try again.'); } finally { setBusy(false); }
  };
  const reloadLatest = async () => {
    try { const fresh = await repo.loadProject(initial.id); setProject(fresh.draft.project); setDocuments(fresh.draft.documents); setQuantities(fresh.draft.quantities); setSettings(fresh.draft.settings); save.adopt(fresh); setNotice('Loaded the latest saved version. Your unsaved edits on this screen were replaced.'); }
    catch { setNotice('We could not load the latest version. Try again.'); }
  };
  const keepMine = async () => {
    try { const fresh = await repo.loadProject(initial.id); save.rebase(fresh.version); setNotice('Your version will replace the newer one.'); }
    catch { setNotice('We could not reach the server. Try again.'); }
  };
  const leave = (action: () => void) => () => { if (save.hasUnsaved() && !window.confirm('You have changes that are not saved yet. Leave anyway?')) return; action(); };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to main content</a>
      <TopBar user={user} onSignOut={leave(onSignOut)} title={project.name || 'Untitled project'} onHome={leave(onBack)} navOpen={navOpen} onToggleNav={() => setNavOpen((open) => !open)} save={<SaveBadge state={save.state} savedAt={save.savedAt} onRetry={save.retry} />} />
      <div className="shell-body">
        <nav id="side-nav" className={`side-nav ${navOpen ? 'open' : ''}`} aria-label="Estimate progress">
          <p className="nav-heading">Estimate steps</p>
          <ol>{steps.map(({ label, short, Icon }, index) => (
            <li key={label}><button className={`nav-item ${index === step ? 'active' : ''} ${index < step ? 'complete' : ''}`} onClick={() => goToStep(index)} disabled={index > step} aria-current={index === step ? 'step' : undefined}>
              <span className="nav-icon">{index < step ? <Check size={16} aria-hidden="true" /> : <Icon size={16} aria-hidden="true" />}</span>
              <span className="nav-label"><span className="sr-only">Step {index + 1}: </span>{label}</span><span className="nav-short" aria-hidden="true">{short}</span>
            </button></li>
          ))}</ol>
          <button className="nav-back" onClick={leave(onBack)}><ArrowLeft size={16} aria-hidden="true" /><span className="nav-label">My projects</span></button>
          <div className="nav-foot"><p>Quantities and prices stay provisional until reviewed. Saved revisions never change.</p></div>
        </nav>
        <main id="main" className="workspace" tabIndex={-1}>
          <div className="page-heading">
            <div><p className="eyebrow">Step {step + 1} of {steps.length} · {steps[step].label}</p><h1>{project.name || 'Create a project'}</h1><p className="muted">Turn reviewed plan quantities and documented prices into a reproducible estimate.</p></div>
            <button className="button secondary" onClick={loadSample} disabled={busy}><LayoutDashboard size={16} aria-hidden="true" />Try sample workflow</button>
          </div>
          {save.state === 'conflict' && (
            <div className="error-summary" role="alert"><div><strong>This project was changed somewhere else (another tab or device).</strong><p>Choose which version to keep. Nothing was overwritten.</p>
              <div className="inline-actions"><button className="button secondary" onClick={reloadLatest}>Load the newer version</button><button className="button secondary" onClick={keepMine}>Keep my version</button></div></div></div>
          )}
          {notice && <div className="notice" role="status"><Info size={17} aria-hidden="true" /><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={15} aria-hidden="true" /></button></div>}
          <div className="workspace-grid">
            <div className="workspace-main">
              {step === 0 && <ProjectStep project={project} updateProject={updateProject} selectedCountry={selectedCountry} />}
              {step === 1 && <PlansStep documents={documents} onFiles={onFiles} onSample={loadSample} onRemove={onRemove} busy={busy} />}
              {step === 2 && <TakeoffStep quantities={quantities} documents={documents} updateQuantity={updateQuantity} />}
              {step === 3 && <PricesStep prices={prices} quantities={quantities} assignPrice={assignPrice} onImport={() => setShowImporter(true)} selectedCountry={selectedCountry} />}
              {step === 4 && <CalculateStep project={project} updateProject={updateProject} totals={totals} settings={settings} setSettings={setSettings} onCalculate={createEstimatePreview} />}
              {step === 5 && <ExportStep revision={revision} totals={totals} project={project} onSave={saveCurrentRevision} onCsv={() => revision && downloadCsv(revision)} onPdf={() => revision && downloadPdf(revision)} />}
              <footer className="workflow-actions">
                <button className="button secondary" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}><ArrowLeft size={16} aria-hidden="true" />Back</button>
                <span className="action-hint">{step === 0 ? 'Required fields are marked. Changes save automatically.' : step === 5 ? 'Save a revision before exporting.' : 'You can return and edit before saving a revision.'}</span>
                {step < 4 && <button className="button primary" onClick={next}>Continue <ArrowRight size={16} aria-hidden="true" /></button>}
                {step === 4 && <button className="button primary" onClick={() => { createEstimatePreview(); setStep(5); }}>Review estimate <ArrowRight size={16} aria-hidden="true" /></button>}
              </footer>
            </div>
            <SummaryRail project={project} quantities={quantities} totals={totals} />
          </div>
        </main>
      </div>
      {showImporter && <ImportDialog errors={importErrors} onImport={importCsv} onClose={() => setShowImporter(false)} />}
    </div>
  );
}
