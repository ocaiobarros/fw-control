import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { Option } from './Field';

/** Searchable multi-select with chips. `onCreate` enables inline "+ Criar …" (§367). */
export function MultiSelect({
  label, options, value, onChange, placeholder = 'Buscar…', onCreate, createLabel = '+ Criar objeto', emptyMeansAny = true,
}: {
  label: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; placeholder?: string;
  onCreate?: (query: string) => void; createLabel?: string; emptyMeansAny?: boolean;
}) {
  const id = useId();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const byValue = useMemo(() => new Map(options.map((o) => [o.value, o.label])), [options]);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return options.filter((o) => !value.includes(o.value) && (!s || o.label.toLowerCase().includes(s))).slice(0, 50);
  }, [options, value, q]);
  const pick = (v: string) => {
    onChange([...value, v]);
    setQ('');
    setActive(0);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && open && matches[active]) {
      e.preventDefault();
      pick(matches[active].value);
    } else if (e.key === 'Backspace' && !q && value.length) {
      onChange(value.slice(0, -1));
    } else if (e.key === 'Escape') setOpen(false);
  };
  return (
    <div className="field" style={{ position: 'relative' }}>
      <label htmlFor={id}>{label}</label>
      <div className="chips" aria-live="polite">
        {value.length === 0 && emptyMeansAny && <span className="chip">qualquer</span>}
        {value.map((v) => (
          <span key={v} className="chip">
            {byValue.get(v) ?? v}
            <button type="button" aria-label={`Remover ${byValue.get(v) ?? v}`} onClick={() => onChange(value.filter((x) => x !== v))}>
              ×
            </button>
          </span>
        ))}
      </div>
      <input
        id={id}
        className="input"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        value={q}
        placeholder={placeholder}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
      />
      {open && (matches.length > 0 || (onCreate && q.trim())) && (
        <ul id={`${id}-list`} role="listbox" className="popover palette-list" style={{ top: '100%', left: 0, right: 0 }}>
          {matches.map((o, i) => (
            <li key={o.value} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o.value)}>
              {o.label}
            </li>
          ))}
          {onCreate && q.trim() && (
            <li role="option" aria-selected={false} onMouseDown={(e) => e.preventDefault()} onClick={() => onCreate(q.trim())}>
              <strong>{createLabel}</strong> “{q.trim()}”
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Single-value combobox built on MultiSelect semantics. */
export function Combobox({ label, options, value, onChange, placeholder }: { label: string; options: Option[]; value: string | null; onChange: (v: string | null) => void; placeholder?: string }) {
  return (
    <MultiSelect
      label={label}
      options={options}
      value={value ? [value] : []}
      onChange={(v) => onChange(v.length ? v[v.length - 1] : null)}
      placeholder={placeholder}
      emptyMeansAny={false}
    />
  );
}
