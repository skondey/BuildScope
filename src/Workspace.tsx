// One project's workflow: About, Plan (optional), Questions, Materials, Prices, Estimate, Export.
// Loads from and autosaves to the repository.
import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Info, X } from 'lucide-react';
import { ImportDialog } from './components/ImportDialog';
import { SummaryRail } from './components/SummaryRail';
import { SaveBadge, TopBar } from './components/TopBar';
import { calculateRevision } from './domain/calculations';
import { downloadCsv, downloadPdf } from './domain/exports';
import { parsePriceCsv } from './domain/parsing';
import { applyRememberedPrices, buildPriceSheetCsv, dropMismatchedPrices, makeUserPrice, priceFitsProject } from './domain/priceMemory';
import { validatePlanFile } from './domain/uploads';
import type { DrawingDocument, EstimateRevision, PriceRecord, Project, QuantityLine } from './domain/types';
import { defaultAnswers, generateMaterials } from './estimator/engine';
import { getCountry } from './estimator/countries';
import { EstimateAnswers } from './estimator/geometry';
import type { SessionUser } from './lib/auth';
import { LoadedProject, Repository, statusForDraft } from './lib/repository';
import { useAutosave } from './lib/useAutosave';
import { AboutStep } from './steps/AboutStep';
import { STEP, STEPS } from './steps/common';
import { EstimateStep } from './steps/EstimateStep';
import { ExportStep } from './steps/ExportStep';
import { MaterialsStep } from './steps/MaterialsStep';
import { PlanStep } from './steps/PlanStep';
import { PricesStep } from './steps/PricesStep';
import { QuestionsStep } from './steps/QuestionsStep';
import { PlanFieldKey } from './steps/PlanReadingPanel';
import type { SearchState } from './steps/PriceSearchPanel';
import { applyWebPrices, chunk, itemsToSearch, WebPriceResult } from './domain/webPrices';
import { checkQuantities, listAssumptions } from './estimator/sanity';
import { deriveGeometry } from './estimator/geometry';
import { AiError, AiService } from './lib/ai';
import type { PlanReading } from '../supabase/functions/_shared/planReading.ts';

interface Props { repo: Repository; ai: AiService; user: SessionUser; initial: LoadedProject; onBack: () => void; onSignOut: () => void }
const BATCH = 6;
const IDLE: SearchState = { running: false, done: 0, total: 0, found: 0, message: '' };
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function Workspace({ repo, ai, user, initial, onBack, onSignOut }: Props) {
  const d = initial.draft;
  const startStep = !d.project.country || (d.project.name === 'Untitled project' && !d.quantities.length) ? STEP.about : d.quantities.length ? STEP.materials : STEP.questions;
  const [step, setStep] = useState<number>(startStep);
  const [maxStep, setMaxStep] = useState<number>(startStep);
  const [project, setProject] = useState<Project>(d.project);
  const [documents, setDocuments] = useState<DrawingDocument[]>(d.documents);
  const [quantities, setQuantities] = useState<QuantityLine[]>(d.quantities);
  const [settings, setSettings] = useState(d.settings);
  const [answers, setAnswers] = useState<EstimateAnswers>(d.answers ?? defaultAnswers(d.project.country));
  const [prices, setPrices] = useState<PriceRecord[]>([]);
  const [pricesLoaded, setPricesLoaded] = useState(false);
  const [revision, setRevision] = useState<EstimateRevision | null>(null);
  const [revisionCount, setRevisionCount] = useState(0);
  const [notice, setNotice] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [showImporter, setShowImporter] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [reading, setReading] = useState<PlanReading | null>(d.planReading ?? null);
  const [readingBusy, setReadingBusy] = useState(false);
  const [readingError, setReadingError] = useState('');
  const [search, setSearch] = useState<SearchState>(IDLE);
  const cancelSearch = useRef(false);
  const pending = useRef(new Map<string, PriceRecord>());
  const flushTimer = useRef<ReturnType<typeof setTimeout>>();

  const draft = useMemo(() => ({ project, documents, quantities, settings, answers, planReading: reading ?? undefined }), [project, documents, quantities, settings, answers, reading]);
  const geometry = useMemo(() => deriveGeometry({ ...answers, country: project.country }), [answers, project.country]);
  const warnings = useMemo(() => checkQuantities(quantities, geometry.area, answers.walls), [quantities, geometry.area, answers.walls]);
  const assumptions = useMemo(() => listAssumptions({ ...answers, country: project.country }), [answers, project.country]);
  const totals = useMemo(() => calculateRevision({ id: 'preview', projectId: project.id, revisionNumber: 1, createdAt: new Date().toISOString(), project, documents, quantities, prices: [], settings }).totals, [project, documents, quantities, settings]);
  const save = useAutosave(repo, initial.id, initial, draft, statusForDraft(totals.complete, quantities.length > 0));
  const country = getCountry(project.country);
  const savedPriceCount = prices.filter((p) => p.country === project.country && p.currency === project.currency && p.materialKey).length;

  // ---- price memory ------------------------------------------------------------------------------------------
  const flushPrices = useCallback(async () => {
    clearTimeout(flushTimer.current);
    const batch = Array.from(pending.current.values()); pending.current.clear();
    if (!batch.length) return;
    try { await repo.savePrices(batch); } catch { batch.forEach((p) => pending.current.set(p.id, p)); setNotice('We could not remember your latest prices. They are still in this estimate. We will try again.'); flushTimer.current = setTimeout(() => { void flushPrices(); }, 5000); }
  }, [repo]);
  const queuePrice = (record: PriceRecord) => { pending.current.set(record.id, record); clearTimeout(flushTimer.current); flushTimer.current = setTimeout(() => { void flushPrices(); }, 800); };
  useEffect(() => () => { clearTimeout(flushTimer.current); void flushPrices(); }, [flushPrices]);

  useEffect(() => {
    let cancelled = false;
    repo.loadPrices().then((loaded) => { if (!cancelled) { setPrices(loaded); setPricesLoaded(true); } }).catch(() => { if (!cancelled) setNotice('We could not load your saved prices. You can still enter prices by hand.'); });
    repo.listRevisions(initial.id).then((list) => { if (!cancelled) setRevisionCount(list.length); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [repo, initial.id]);

  // Prices belong to one country and currency. Whenever either changes (and when a saved project opens), remove prices
  // from somewhere else, then fill in any saved prices for this country. Without this, last country's prices stay on the list.
  const lastPlace = useRef<string | null>(null);
  const amountNote = useRef('');
  useEffect(() => {
    if (!pricesLoaded) return;
    const place = `${project.country}|${project.currency}`;
    const first = lastPlace.current === null;
    lastPlace.current = place;
    const dropped = dropMismatchedPrices(quantities, project);
    const filled = applyRememberedPrices(dropped.lines, prices, project);
    const removed = dropped.removed, applied = filled.applied;
    if (removed || applied) setQuantities(filled.lines);
    const where = country?.name ?? 'this country';
    const also = amountNote.current; amountNote.current = '';
    if (removed > 0) setNotice(`${removed} price${removed === 1 ? ' was' : 's were'} removed because ${removed === 1 ? 'it was' : 'they were'} for a different country or currency.${applied > 0 ? ` ${applied} saved price${applied === 1 ? ' was' : 's were'} filled in for ${where}.` : ''} Use "Find prices online" or enter prices for ${where}.${also}`);
    else if (!first && applied > 0) setNotice(`${applied} saved price${applied === 1 ? ' was' : 's were'} filled in for ${where}.${also}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricesLoaded, project.country, project.currency]);

  // ---- project and answers -----------------------------------------------------------------------------------
  const updateProject = (patch: Partial<Project>) => setProject((c) => ({ ...c, ...patch, updatedAt: new Date().toISOString() }));
  // Labour and equipment amounts are in the project currency. Keeping the number under a new currency would be wrong, so empty them.
  const clearAmounts = (currency: string) => {
    if (currency === project.currency || (settings.charges.laborAmount === undefined && settings.charges.equipmentAmount === undefined)) return;
    setSettings((s) => ({ ...s, charges: { ...s.charges, laborAmount: undefined, equipmentAmount: undefined } }));
    amountNote.current = ` Your labour and equipment costs were in ${project.currency}, so they were emptied. Enter them again in ${currency}.`;
    setNotice(amountNote.current.trim());
  };
  const changeAbout = (patch: Partial<Project>) => { if (patch.currency) clearAmounts(patch.currency); updateProject(patch); };
  const changeCountry = (code: string) => {
    const c = getCountry(code);
    if (!c) { updateProject({ country: '' }); return; }
    clearAmounts(c.currency);
    updateProject({ country: code, currency: c.currency, units: c.units });
    setAnswers((a) => ({ ...a, country: code, walls: c.walls, roof: c.roof, floorFinish: c.walls === 'timber' ? 'wood' : 'tiles' }));
    if (quantities.length) setNotice(`Country changed to ${c.name}. Go to Questions and press "Update my materials list" so the list matches the new building style.${amountNote.current}`);
  };
  const changeAnswers = (patch: Partial<EstimateAnswers>) => {
    setAnswers((a) => ({ ...a, ...patch }));
    if (patch.floorAreaM2 !== undefined || patch.storeys !== undefined || patch.use !== undefined) {
      updateProject({ ...(patch.floorAreaM2 !== undefined ? { floorArea: patch.floorAreaM2 === null ? null : Math.round(patch.floorAreaM2) } : {}), ...(patch.storeys !== undefined ? { floors: patch.storeys } : {}), ...(patch.use !== undefined ? { buildingUse: { house: 'Residential', apartments: 'Residential', commercial: 'Commercial' }[patch.use] } : {}) });
    }
  };

  // ---- materials ---------------------------------------------------------------------------------------------
  const buildMaterials = () => {
    if (!project.country) { setNotice('Choose the country first.'); setStep(STEP.about); return; }
    if (quantities.some((l) => l.quantityOrigin === 'user-entered') && !window.confirm('Updating the list replaces any quantities you changed by hand. Prices you entered are kept. Continue?')) return;
    const previous = new Map(quantities.map((l) => [l.materialKey, l]));
    const fresh = generateMaterials({ ...answers, country: project.country, quality: project.quality }).map((l) => { const old = previous.get(l.materialKey); return old ? { ...l, excluded: old.excluded, ...(priceFitsProject(old.price, project) ? { price: old.price, priceId: old.priceId } : {}) } : l; });
    const { lines, applied } = applyRememberedPrices(fresh, prices, project);
    setQuantities(lines); setRevision(null);
    setNotice(applied > 0 ? `${lines.length} materials listed. ${applied} price${applied === 1 ? ' was' : 's were'} filled in from what you saved before.` : `${lines.length} materials listed for ${country?.name ?? 'your project'}.`);
    go(STEP.materials);
  };
  const updateQuantity = (id: string, patch: Partial<QuantityLine>) => setQuantities((cur) => cur.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const confirmAll = () => setQuantities((cur) => cur.map((l) => (l.excluded ? l : { ...l, reviewStatus: 'reviewed' as const })));

  // ---- prices ------------------------------------------------------------------------------------------------
  const setPrice = (id: string, rate: number | null) => {
    const line = quantities.find((l) => l.id === id);
    if (!line) return;
    if (rate === null) { updateQuantity(id, { price: undefined, priceId: undefined }); return; }
    if (!line.materialKey) { setNotice('This item cannot be priced by hand.'); return; }
    const record = makeUserPrice(line, rate, project);
    updateQuantity(id, { price: record, priceId: record.id });
    setPrices((cur) => [record, ...cur.filter((p) => p.id !== record.id)]);
    queuePrice(record);
  };
  const downloadSheet = () => {
    const blob = new Blob([buildPriceSheetCsv(quantities, project)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `buildscope-price-sheet-${project.country || 'project'}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const importSheet = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setImportErrors(['Price sheets must be 2 MB or smaller.']); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const result = parsePriceCsv(String(reader.result), { importedBy: 'your price sheet' });
      const problems = [...result.errors];
      const byName = new Map(quantities.map((l) => [norm(l.description), l]));
      const byKey = new Map(quantities.map((l) => [l.materialKey, l]));
      const matched = new Map<string, PriceRecord>(); let unmatched = 0;
      for (const r of result.records) {
        const line = (r.materialKey ? byKey.get(r.materialKey) : undefined) ?? byName.get(norm(r.description));
        if (!line || !line.materialKey) { unmatched++; continue; }
        if (r.purchaseUnit !== line.unit) { problems.push(`${r.description}: the price is per ${r.purchaseUnit} but the list needs it per ${line.unit}.`); continue; }
        if (r.currency !== project.currency) { problems.push(`${r.description}: the price is in ${r.currency} but this project uses ${project.currency}.`); continue; }
        matched.set(line.id, { ...makeUserPrice(line, r.rate, project), sourceReference: r.sourceReference, effectiveDate: r.effectiveDate, taxIncluded: r.taxIncluded, deliveryIncluded: r.deliveryIncluded, packSize: r.packSize, minOrder: r.minOrder, grade: r.grade });
      }
      if (unmatched) problems.push(`${unmatched} row${unmatched === 1 ? '' : 's'} did not match any item in your list and ${unmatched === 1 ? 'was' : 'were'} skipped.`);
      setImportErrors(problems);
      if (!matched.size) return;
      const records = Array.from(matched.values());
      setQuantities((cur) => cur.map((l) => { const r = matched.get(l.id); return r ? { ...l, price: r, priceId: r.id } : l; }));
      setPrices((cur) => [...records, ...cur.filter((p) => !records.some((r) => r.id === p.id))]);
      records.forEach(queuePrice);
      setNotice(`${records.length} price${records.length === 1 ? '' : 's'} added and remembered for next time.${result.skippedBlank ? ` ${result.skippedBlank} rows had no price and were left empty.` : ''}`);
      if (!problems.length) setShowImporter(false);
    };
    reader.readAsText(file);
  };

  // ---- online price search ---------------------------------------------------------------------------------------
  const startSearch = async () => {
    const items = itemsToSearch(quantities);
    if (!items.length || search.running) return;
    cancelSearch.current = false;
    let done = 0, found = 0, working = quantities, applied = 0;
    setSearch({ running: true, done: 0, total: items.length, found: 0, message: '' });
    let stopped = '';
    let estimated = 0;
    const take = (results: WebPriceResult[]) => { const r = applyWebPrices(working, results, project); working = r.lines; applied += r.applied; found += r.applied; estimated += results.filter((x) => x.basis === 'estimate' && x.status === 'found').length; setQuantities((cur) => applyWebPrices(cur, results, project).lines); };
    try {
      for (const batch of chunk(items, BATCH)) {
        if (cancelSearch.current) { stopped = 'Stopped.'; break; }
        try { const results = await ai.searchPrices({ country: project.country, currency: project.currency, items: batch }); take(results); }
        catch (e) {
          if (e instanceof AiError && e.partial.length) take(e.partial);
          throw e;
        }
        done += batch.length;
        setSearch((s) => ({ ...s, done, found }));
      }
    } catch (e) { stopped = e instanceof AiError ? e.message : 'The search stopped because of a problem. Try again.'; }
    const left = itemsToSearch(working).length;
    setSearch({ running: false, done, total: items.length, found, message: `${stopped ? stopped + ' ' : ''}${applied - estimated} found on shop pages, ${estimated} estimated by AI for ${country?.name ?? 'your country'}. Estimates are marked and should be checked with local suppliers. ${left > 0 ? `${left} item${left === 1 ? ' has' : 's have'} no price. Enter ${left === 1 ? 'it' : 'them'} yourself, or upload a price sheet.` : 'Every item now has a price. Check the sources before you rely on them.'}` });
  };
  const stopSearch = () => { cancelSearch.current = true; };

  // ---- plan reading ----------------------------------------------------------------------------------------------
  const readPlan = async (documentId: string) => {
    setReadingBusy(true); setReadingError('');
    try { setReading(await ai.readPlan(documentId)); }
    catch (e) { setReadingError(e instanceof AiError ? e.message : 'We could not read the plan. Try again.'); }
    finally { setReadingBusy(false); }
  };
  const applyReading = (keys: PlanFieldKey[]) => {
    if (!reading) return;
    const patch: Partial<EstimateAnswers> = {};
    for (const k of keys) {
      const f = reading[k];
      if (!f) continue;
      (patch as Record<string, unknown>)[k] = f.value;
    }
    if (patch.floorAreaM2 !== undefined) patch.areaSource = 'plan';
    changeAnswers(patch);
    setNotice(`${keys.length} answer${keys.length === 1 ? '' : 's'} filled in from your plan. Check them below, then build the list.`);
  };

  // ---- plan files --------------------------------------------------------------------------------------------
  const onFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []); event.target.value = '';
    const rejected = files.flatMap((f) => validatePlanFile(f).map((e) => `${f.name}: ${e}`));
    if (rejected.length) { setNotice(rejected.join(' ')); return; }
    setBusy(true); setNotice('Uploading to your private storage…');
    const failed: string[] = [];
    for (const file of files) {
      try { const doc = await repo.uploadDrawing(initial.id, file); setDocuments((cur) => [...cur, doc]); }
      catch (e) { failed.push((e as Error).message); }
    }
    setBusy(false);
    setNotice(failed.length ? `${failed.join(' ')} Files that worked were kept. Choose the others again to retry.` : 'Plan saved privately. Now answer a few questions about the building, using the plan to help.');
  };
  const onRemove = async (doc: DrawingDocument) => {
    setBusy(true);
    try { await repo.removeDrawing(initial.id, doc); setDocuments((cur) => cur.filter((x) => x.id !== doc.id)); setNotice(`${doc.name} was removed.`); }
    catch { setNotice(`We could not remove ${doc.name}. Try again.`); } finally { setBusy(false); }
  };

  // ---- revisions ---------------------------------------------------------------------------------------------
  const buildRevision = (id: string, number: number): EstimateRevision => {
    const used = Array.from(new Map(quantities.filter((l) => !l.excluded && l.price).map((l) => [l.price!.id, l.price!])).values());
    return calculateRevision({ id, projectId: initial.id, revisionNumber: number, createdAt: new Date().toISOString(), project: structuredClone(project), documents: structuredClone(documents), quantities: structuredClone(quantities), prices: structuredClone(used), settings: structuredClone(settings) });
  };
  const saveRevision = async () => {
    if (!totals.complete) { setNotice('Every item needs a checked quantity and a price, or be unticked, before you can save.'); return; }
    setBusy(true);
    try {
      await flushPrices();
      if (!(await save.saveNow())) { setNotice('Your latest changes are not saved yet, so the estimate was not saved. Try again.'); return; }
      const saved = await repo.saveRevision(initial.id, buildRevision(crypto.randomUUID(), revisionCount + 1));
      setRevision(saved); setRevisionCount(saved.revisionNumber);
      setNotice(`Estimate version ${saved.revisionNumber} saved. It will not change if prices change later.`);
    } catch (e) { setNotice((e as Error).message || 'We could not save the estimate. Nothing was changed, try again.'); } finally { setBusy(false); }
  };

  // ---- navigation and conflicts ------------------------------------------------------------------------------
  const go = (index: number) => { setStep(index); setMaxStep((m) => Math.max(m, index)); setNavOpen(false); window.scrollTo?.({ top: 0 }); };
  const canContinue = step === STEP.about ? Boolean(project.name.trim() && project.country) : step === STEP.materials ? quantities.length > 0 : true;
  const hint: Record<number, string> = { [STEP.about]: 'Give it a name and pick the country.', [STEP.materials]: 'Add up what you need, then set prices.', [STEP.prices]: 'Items without a price are left out of the total.' };
  const next = () => {
    if (!canContinue) { setNotice(step === STEP.about ? 'Please give the project a name and choose the country.' : 'Answer the questions first to build your materials list.'); return; }
    setNotice('');
    if (step === STEP.questions) { buildMaterials(); return; }
    if (step === STEP.estimate) setRevision((r) => r);
    go(Math.min(STEP.export, step + 1));
  };
  const reloadLatest = async () => {
    try { const f = await repo.loadProject(initial.id); setProject(f.draft.project); setDocuments(f.draft.documents); setQuantities(f.draft.quantities); setSettings(f.draft.settings); setAnswers(f.draft.answers ?? defaultAnswers(f.draft.project.country)); save.adopt(f); setNotice('Loaded the latest saved version. Your unsaved changes on this screen were replaced.'); }
    catch { setNotice('We could not load the latest version. Try again.'); }
  };
  const keepMine = async () => { try { const f = await repo.loadProject(initial.id); save.rebase(f.version); setNotice('Your version will replace the newer one.'); } catch { setNotice('We could not reach the server. Try again.'); } };
  const leave = (action: () => void) => () => { if (save.hasUnsaved() && !window.confirm('You have changes that are not saved yet. Leave anyway?')) return; void flushPrices(); action(); };

  const heading = project.name || 'New project';
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to main content</a>
      <TopBar user={user} onSignOut={leave(onSignOut)} title={heading} onHome={leave(onBack)} navOpen={navOpen} onToggleNav={() => setNavOpen((o) => !o)} save={<SaveBadge state={save.state} savedAt={save.savedAt} onRetry={save.retry} />} />
      <div className="shell-body">
        <nav id="side-nav" className={`side-nav ${navOpen ? 'open' : ''}`} aria-label="Estimate steps">
          <p className="nav-heading">Your estimate</p>
          <ol>{STEPS.map(({ label, short, Icon }, index) => (
            <li key={label}><button className={`nav-item ${index === step ? 'active' : ''} ${index < step ? 'complete' : ''}`} onClick={() => go(index)} disabled={index > maxStep} aria-current={index === step ? 'step' : undefined}>
              <span className="nav-icon">{index < step ? <Check size={16} aria-hidden="true" /> : <Icon size={16} aria-hidden="true" />}</span>
              <span className="nav-label"><span className="sr-only">Step {index + 1}: </span>{label}</span><span className="nav-short" aria-hidden="true">{short}</span>
            </button></li>
          ))}</ol>
          <button className="nav-back" onClick={leave(onBack)}><ArrowLeft size={16} aria-hidden="true" /><span className="nav-label">My projects</span></button>
          <div className="nav-foot"><p>Planning estimates only. Check the final list with a local builder or engineer.</p></div>
        </nav>
        <main id="main" className="workspace" tabIndex={-1}>
          <div className="page-heading"><div><p className="eyebrow">Step {step + 1} of {STEPS.length} · {STEPS[step].label}</p><h1>{heading}</h1></div></div>
          {save.state === 'conflict' && (
            <div className="error-summary" role="alert"><div><strong>This project was changed somewhere else (another tab or device).</strong><p>Choose which version to keep. Nothing was overwritten.</p>
              <div className="inline-actions"><button className="button secondary" onClick={reloadLatest}>Load the newer version</button><button className="button secondary" onClick={keepMine}>Keep my version</button></div></div></div>
          )}
          {notice && <div className="notice" role="status"><Info size={17} aria-hidden="true" /><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={15} aria-hidden="true" /></button></div>}
          <div className="workspace-grid">
            <div className="workspace-main">
              {step === STEP.about && <AboutStep project={project} savedPrices={savedPriceCount} onCountry={changeCountry} update={changeAbout} />}
              {step === STEP.plan && <PlanStep documents={documents} busy={busy} onFiles={onFiles} onRemove={onRemove} onSkip={() => go(STEP.questions)} />}
              {step === STEP.questions && <QuestionsStep answers={answers} imperial={project.units === 'imperial'} hasPlan={documents.length > 0} hasList={quantities.length > 0} documents={documents} aiEnabled={ai.enabled} reading={reading} reading_busy={readingBusy} readingError={readingError} onChange={changeAnswers} onBuild={buildMaterials} onRead={readPlan} onApplyReading={applyReading} />}
              {step === STEP.materials && <MaterialsStep lines={quantities} warnings={warnings} assumptions={assumptions} onChange={updateQuantity} onConfirmAll={confirmAll} onRegenerate={() => go(STEP.questions)} />}
              {step === STEP.prices && <PricesStep lines={quantities} currency={project.currency} countryName={country?.name ?? ''} search={search} searchEnabled={ai.enabled} onPrice={setPrice} onImport={() => { setImportErrors([]); setShowImporter(true); }} onDownload={downloadSheet} onSearch={startSearch} onCancelSearch={stopSearch} />}
              {step === STEP.estimate && <EstimateStep settings={settings} furnishing={project.includeFurnishing} furnishingAllowance={project.furnishingAllowance} currency={project.currency} onSettings={setSettings} onFurnishing={(p) => updateProject({ ...(p.include !== undefined ? { includeFurnishing: p.include } : {}), ...(p.allowance !== undefined ? { furnishingAllowance: p.allowance } : {}) })} onContinue={() => go(STEP.export)} />}
              {step === STEP.export && <ExportStep revision={revision} totals={totals} currency={project.currency} busy={busy} onSave={saveRevision} onCsv={() => revision && downloadCsv(revision)} onPdf={() => revision && void downloadPdf(revision)} />}
              <footer className="workflow-actions">
                <button className="button secondary" onClick={() => go(Math.max(0, step - 1))} disabled={step === 0}><ArrowLeft size={16} aria-hidden="true" />Back</button>
                <span className="action-hint">{hint[step] ?? 'Changes save automatically.'}</span>
                {step < STEP.export && step !== STEP.estimate && step !== STEP.questions && <button className="button primary" onClick={next}>Continue <ArrowRight size={16} aria-hidden="true" /></button>}
              </footer>
            </div>
            <SummaryRail project={project} quantities={quantities} totals={totals} />
          </div>
        </main>
      </div>
      {showImporter && <ImportDialog errors={importErrors} onImport={importSheet} onClose={() => setShowImporter(false)} />}
    </div>
  );
}
