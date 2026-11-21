import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? (
        <span className="error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="hint">{hint}</span>
      ) : null}
    </div>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: ReactNode; error?: string };
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, hint, error, id, className = '', ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  const el = <input ref={ref} id={fid} className={`input ${className}`} aria-invalid={error ? true : undefined} {...rest} />;
  return label ? (
    <Field label={label} hint={hint} error={error} htmlFor={fid}>
      {el}
    </Field>
  ) : (
    el
  );
});

type AreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string };
export const TextArea = forwardRef<HTMLTextAreaElement, AreaProps>(function TextArea({ label, error, id, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  const el = <textarea ref={ref} id={fid} className="input" rows={3} aria-invalid={error ? true : undefined} {...rest} />;
  return label ? (
    <Field label={label} error={error} htmlFor={fid}>
      {el}
    </Field>
  ) : (
    el
  );
});

export interface Option {
  value: string;
  label: string;
}
type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label?: string; hint?: ReactNode; error?: string; options: Option[]; placeholder?: string };
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ label, hint, error, options, placeholder, id, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  const el = (
    <select ref={ref} id={fid} className="select" aria-invalid={error ? true : undefined} {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  return label ? (
    <Field label={label} hint={hint} error={error} htmlFor={fid}>
      {el}
    </Field>
  ) : (
    el
  );
});

export const Switch = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string }>(function Switch({ label, ...rest }, ref) {
  return (
    <label className="switch">
      <input ref={ref} type="checkbox" role="switch" {...rest} />
      <span>{label}</span>
    </label>
  );
});

export const Checkbox = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string }>(function Checkbox({ label, ...rest }, ref) {
  return (
    <label className="check">
      <input ref={ref} type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
});

export function RadioGroup({ name, value, options, onChange, label }: { name: string; value: string; options: Option[]; onChange: (v: string) => void; label: string }) {
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="small muted">{label}</legend>
      <div className="row">
        {options.map((o) => (
          <label key={o.value} className="check">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, unit = '' }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string }) {
  const id = useId();
  return (
    <Field label={`${label}: ${value}${unit}`} htmlFor={id}>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </Field>
  );
}
