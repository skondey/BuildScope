// A number box that keeps what the person is typing ("1.", "0.5", "") instead of re-formatting it on every key.
import { InputHTMLAttributes, useEffect, useRef, useState } from 'react';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number | null | undefined;
  /** Called with a finite number, or null when the box is empty or not a valid number. */
  onValue: (value: number | null) => void;
  /** Treat an empty box and 0 as the same value (for percentages), so clearing the box does not snap back to "0". */
  emptyIsZero?: boolean;
}

const parse = (text: string): number | null => {
  if (text.trim() === '') return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
};

export function NumberInput({ value, onValue, emptyIsZero = false, ...rest }: Props) {
  const norm = (v: number | null | undefined) => (v == null ? (emptyIsZero ? 0 : null) : v);
  const [text, setText] = useState(value == null ? '' : String(value));
  const reported = useRef<number | null>(norm(value));
  // Only a change that did not come from this box (for example a remembered price being filled in) replaces the text.
  useEffect(() => {
    if (norm(value) !== reported.current) { reported.current = norm(value); setText(value == null ? '' : String(value)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input {...rest} type="number" inputMode="decimal" value={text} onChange={(e) => {
      const parsed = parse(e.target.value);
      setText(e.target.value); reported.current = norm(parsed); onValue(parsed);
    }} />
  );
}
