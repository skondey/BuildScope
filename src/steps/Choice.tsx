// A group of large radio options. Native radios keep keyboard and screen reader behaviour.
import type { ReactNode } from 'react';

interface Option<T extends string> { value: T; label: string; hint?: string; art?: ReactNode }
interface Props<T extends string> { legend: string; help?: string; name: string; value: T; options: Option<T>[]; onChange: (value: T) => void }

export function Choice<T extends string>({ legend, help, name, value, options, onChange }: Props<T>) {
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      {help && <p className="field-hint">{help}</p>}
      <div className="choice-grid">
        {options.map((o) => (
          <label key={o.value} className={`choice-card ${o.value === value ? 'selected' : ''}`}>
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.art && <span className="choice-art" aria-hidden="true">{o.art}</span>}
            <span className="choice-label">{o.label}</span>
            {o.hint && <span className="choice-hint">{o.hint}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
