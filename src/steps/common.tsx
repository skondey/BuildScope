// Shared pieces for the step screens.
import type { ReactNode } from 'react';
import { Calculator, ClipboardList, FileText, FolderPlus, HelpCircle, Receipt, Upload } from 'lucide-react';

export const STEPS = [
  { label: 'About', short: 'About', Icon: FolderPlus },
  { label: 'Plan', short: 'Plan', Icon: Upload },
  { label: 'Questions', short: 'Qs', Icon: HelpCircle },
  { label: 'Materials', short: 'List', Icon: ClipboardList },
  { label: 'Prices', short: 'Prices', Icon: Receipt },
  { label: 'Estimate', short: 'Total', Icon: Calculator },
  { label: 'Export', short: 'Export', Icon: FileText },
] as const;

export const STEP = { about: 0, plan: 1, questions: 2, materials: 3, prices: 4, estimate: 5, export: 6 } as const;

export function Field({ label, hint, children, required = false }: { label: string; hint?: string; children: ReactNode; required?: boolean }) {
  return (
    <label className="field">
      <span className="field-label">{label}{required && <b aria-label="required"> *</b>}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Note({ children, tone = 'warning' }: { children: ReactNode; tone?: 'warning' | 'info' }) {
  return <div className={tone === 'warning' ? 'professional-note' : 'coverage-callout'}>{children}</div>;
}

export const SQM_TO_SQFT = 10.7639;

const UNIT_NAMES: Record<string, [string, string]> = { m: ['m', 'm'], m2: ['m²', 'm²'], m3: ['m³', 'm³'], kg: ['kg', 'kg'], t: ['tonne', 'tonnes'], l: ['litre', 'litres'], each: ['piece', 'pieces'], bag: ['bag', 'bags'], hr: ['hour', 'hours'], allowance: ['lump sum', 'lump sums'] };
/** Plain unit label: singular or plural by quantity. Symbols such as m² never get an "s". */
export const unitLabel = (unit: string, qty = 2): string => { const n = UNIT_NAMES[unit]; return n ? (qty === 1 ? n[0] : n[1]) : unit; };
