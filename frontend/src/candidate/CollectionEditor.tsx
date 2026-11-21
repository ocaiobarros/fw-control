// Generic CRUD editor for a candidate collection (/configs/{id}/items/{collection}).
// Edits merge the form into the original item so fields the form does not know are preserved.
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { api, errorMessage, itemsOf } from '../api/client';
import type { CollectionName, Finding, PortRange } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { COLLECTION_WRITE_PERM } from '../nav';
import { Badge, Empty, ErrorBox, Loading, Modal } from '../components/ui';

export type Item = Record<string, unknown>;
export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'bool'
  | 'select'
  | 'ref'
  | 'list'
  | 'multiselect'
  | 'ports'
  | 'ratelimit';

export interface Option {
  value: string;
  label: string;
}

export interface FieldSpec {
  /** Dot path, e.g. "dhcp.enabled". */
  key: string;
  label: string;
  type: FieldType;
  options?: Option[];
  required?: boolean;
  placeholder?: string;
  help?: string;
  min?: number;
  max?: number;
  /** Shown in the table (default true). */
  table?: boolean;
  /** Field only shown (and only written) when this returns true for the current item. */
  showIf?: (item: Item) => boolean;
  /** Value written when the field is hidden by showIf (undefined = keep original). */
  hiddenValue?: unknown;
  /** Default for new items. */
  defaultValue?: unknown;
  /** For 'select': write the value as a number. */
  numeric?: boolean;
  /** For 'text': write null instead of an empty string. */
  nullable?: boolean;
  render?: (item: Item) => ReactNode;
}

type FormValue = string | boolean | string[] | Record<string, string>;
type FormState = Record<string, FormValue>;

/* ------------------------------------------------------------------ path helpers */
export function getPath(obj: Item, path: string): unknown {
  let cur: unknown = obj;
  for (const p of path.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

function setPath(obj: Item, path: string, value: unknown): Item {
  const parts = path.split('.');
  const out: Item = { ...obj };
  let cur: Record<string, unknown> = out;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const prev = cur[parts[i]];
    const next: Record<string, unknown> = prev && typeof prev === 'object' && !Array.isArray(prev) ? { ...(prev as Record<string, unknown>) } : {};
    cur[parts[i]] = next;
    cur = next;
  }
  cur[parts[parts.length - 1]] = value;
  return out;
}

/* ------------------------------------------------------------------ conversions */
export function formatPorts(v: unknown): string {
  if (!Array.isArray(v)) return '';
  return (v as PortRange[]).map((r) => (r.start === r.end ? String(r.start) : `${r.start}-${r.end}`)).join(', ');
}

function parsePorts(s: string): PortRange[] {
  const out: PortRange[] = [];
  for (const raw of s.split(/[,\s]+/)) {
    const t = raw.trim();
    if (!t) continue;
    const m = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(t);
    if (!m) throw new Error(`Porta inválida: ${t}`);
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : start;
    if (start > 65535 || end > 65535 || start > end) throw new Error(`Faixa de portas inválida: ${t}`);
    out.push({ start, end });
  }
  return out;
}

function toForm(f: FieldSpec, v: unknown): FormValue {
  switch (f.type) {
    case 'bool':
      return Boolean(v);
    case 'multiselect':
      return Array.isArray(v) ? (v as unknown[]).map(String) : [];
    case 'list':
      return Array.isArray(v) ? (v as unknown[]).map(String).join(', ') : '';
    case 'ports':
      return formatPorts(v);
    case 'ratelimit': {
      const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
      return {
        rate: o.rate !== undefined ? String(o.rate) : '',
        per: typeof o.per === 'string' ? o.per : 'second',
        burst: o.burst !== undefined ? String(o.burst) : '5',
      };
    }
    default:
      return v === null || v === undefined ? '' : String(v);
  }
}

function fromForm(f: FieldSpec, v: FormValue): unknown {
  switch (f.type) {
    case 'bool':
      return Boolean(v);
    case 'number': {
      const s = String(v).trim();
      if (s === '') return null;
      const n = Number(s);
      if (Number.isNaN(n)) throw new Error(`${f.label}: número inválido`);
      return n;
    }
    case 'ref':
      return v === '' ? null : v;
    case 'select':
      if (f.numeric) return v === '' ? null : Number(v);
      return String(v);
    case 'multiselect':
      return Array.isArray(v) ? v : [];
    case 'list':
      return String(v)
        .split(/[,\n]/)
        .map((x) => x.trim())
        .filter(Boolean);
    case 'ports':
      return parsePorts(String(v));
    case 'ratelimit': {
      const o = v as Record<string, string>;
      if (!o.rate) return null;
      return { rate: Number(o.rate), per: o.per || 'second', burst: Number(o.burst || '5') };
    }
    default:
      if (f.nullable && String(v).trim() === '') return null;
      return String(v);
  }
}

export function itemKey(item: Item, index: number): string {
  return typeof item.id === 'string' && item.id ? item.id : String(index);
}

function labelFor(options: Option[] | undefined, v: string): string {
  return options?.find((o) => o.value === v)?.label ?? v;
}

export function displayValue(f: FieldSpec, item: Item): ReactNode {
  if (f.render) return f.render(item);
  const v = getPath(item, f.key);
  if (v === null || v === undefined || v === '') return <span className="muted">—</span>;
  if (f.type === 'bool') return v ? 'Sim' : 'Não';
  if (f.type === 'ports') return formatPorts(v) || 'qualquer';
  if (Array.isArray(v)) {
    if (v.length === 0) return <span className="muted">qualquer</span>;
    return v.map((x) => labelFor(f.options, String(x))).join(', ');
  }
  if (f.type === 'ratelimit' && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `${String(o.rate)}/${String(o.per)} (burst ${String(o.burst)})`;
  }
  if (typeof v === 'object') return JSON.stringify(v);
  return labelFor(f.options, String(v));
}

/* ------------------------------------------------------------------ field widget */
function FieldInput({
  f,
  value,
  onChange,
}: {
  f: FieldSpec;
  value: FormValue;
  onChange: (v: FormValue) => void;
}) {
  const label = (
    <span>
      {f.label}
      {f.required ? <abbr title="obrigatório"> *</abbr> : null}
    </span>
  );
  const help = f.help ? <small className="help">{f.help}</small> : null;
  switch (f.type) {
    case 'bool':
      return (
        <label className="field field-check">
          <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
          {label}
          {help}
        </label>
      );
    case 'textarea':
      return (
        <label className="field field-wide">
          {label}
          <textarea rows={3} value={String(value)} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
          {help}
        </label>
      );
    case 'select':
    case 'ref':
      return (
        <label className="field">
          {label}
          <select value={String(value)} required={f.required} onChange={(e) => onChange(e.target.value)}>
            {(f.type === 'ref' || !f.required) && <option value="">—</option>}
            {(f.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {help}
        </label>
      );
    case 'multiselect': {
      const sel = Array.isArray(value) ? value : [];
      return (
        <fieldset className="field field-wide multiselect">
          <legend>
            {f.label} <small className="muted">(nenhum selecionado = qualquer)</small>
          </legend>
          {(f.options ?? []).length === 0 ? (
            <span className="muted">Nenhuma opção disponível nesta versão.</span>
          ) : (
            <div className="multiselect-options">
              {(f.options ?? []).map((o) => (
                <label key={o.value} className="chip-check">
                  <input
                    type="checkbox"
                    checked={sel.includes(o.value)}
                    onChange={(e) =>
                      onChange(e.target.checked ? [...sel, o.value] : sel.filter((x) => x !== o.value))
                    }
                  />
                  {o.label}
                </label>
              ))}
            </div>
          )}
          {help}
        </fieldset>
      );
    }
    case 'ratelimit': {
      const o = (typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
      return (
        <fieldset className="field field-wide">
          <legend>{f.label}</legend>
          <div className="row">
            <label className="field">
              <span>Taxa</span>
              <input type="number" min={1} value={o.rate ?? ''} onChange={(e) => onChange({ ...o, rate: e.target.value })} />
            </label>
            <label className="field">
              <span>Por</span>
              <select value={o.per ?? 'second'} onChange={(e) => onChange({ ...o, per: e.target.value })}>
                <option value="second">segundo</option>
                <option value="minute">minuto</option>
                <option value="hour">hora</option>
              </select>
            </label>
            <label className="field">
              <span>Burst</span>
              <input type="number" min={1} value={o.burst ?? '5'} onChange={(e) => onChange({ ...o, burst: e.target.value })} />
            </label>
          </div>
          {help}
        </fieldset>
      );
    }
    default:
      return (
        <label className="field">
          {label}
          <input
            type={f.type === 'number' ? 'number' : 'text'}
            min={f.min}
            max={f.max}
            required={f.required}
            placeholder={f.placeholder ?? (f.type === 'list' ? 'separados por vírgula' : f.type === 'ports' ? 'ex.: 80, 443, 1000-2000' : undefined)}
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
          />
          {help}
        </label>
      );
  }
}

/* ------------------------------------------------------------------ item form (modal) */
export function ItemForm({
  title,
  fields,
  initial,
  onCancel,
  onSave,
  validate,
}: {
  title: string;
  fields: FieldSpec[];
  initial: Item;
  onCancel: () => void;
  onSave: (item: Item) => Promise<void>;
  /** Client-side check before saving; return a message to block. The server remains authoritative. */
  validate?: (item: Item) => string | null;
}) {
  const [form, setForm] = useState<FormState>(() => {
    const s: FormState = {};
    for (const f of fields) s[f.key] = toForm(f, getPath(initial, f.key) ?? f.defaultValue);
    return s;
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // preview item used by showIf
  const preview = (): Item => {
    let it: Item = { ...initial };
    for (const f of fields) {
      try {
        it = setPath(it, f.key, fromForm(f, form[f.key]));
      } catch {
        /* incomplete input while typing */
      }
    }
    return it;
  };
  const current = preview();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    let out: Item = { ...initial };
    try {
      for (const f of fields) {
        if (f.showIf && !f.showIf(current)) {
          if (f.hiddenValue !== undefined) out = setPath(out, f.key, f.hiddenValue);
          continue;
        }
        out = setPath(out, f.key, fromForm(f, form[f.key]));
      }
    } catch (e2) {
      setErr(errorMessage(e2));
      return;
    }
    const problem = validate?.(out);
    if (problem) {
      setErr(problem);
      return;
    }
    setBusy(true);
    try {
      await onSave(out);
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onCancel}>
      <form className="form form-grid" onSubmit={submit}>
        {fields
          .filter((f) => !f.showIf || f.showIf(current))
          .map((f) => (
            <FieldInput key={f.key} f={f} value={form[f.key]} onChange={(v) => setForm((s) => ({ ...s, [f.key]: v }))} />
          ))}
        {err && (
          <div className="state state-error field-wide" role="alert">
            {err}
          </div>
        )}
        <div className="form-actions field-wide">
          <span className="muted">Salvo apenas na versão candidata — nada é aplicado à produção.</span>
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ editor */
const HIGHLIGHT_CODES = new Set(['SHADOWED', 'DUPLICATE', 'MANAGEMENT_LOCKOUT']);

export function CollectionEditor({
  configId,
  collection,
  title,
  fields,
  newItem,
  reorderable,
  numbered,
  enabledToggle,
  findings,
  onChanged,
  refreshKey,
  emptyText,
  onAdd,
  addLabel,
  validate,
}: {
  configId: string;
  collection: CollectionName;
  title: string;
  fields: FieldSpec[];
  newItem?: Item;
  reorderable?: boolean;
  numbered?: boolean;
  enabledToggle?: boolean;
  findings?: Finding[];
  onChanged?: () => void;
  /** Changing it forces a reload (e.g. after another editor changed references). */
  refreshKey?: number;
  emptyText?: string;
  /** Replace the default add modal (e.g. with a wizard). */
  onAdd?: () => void;
  addLabel?: string;
  validate?: (item: Item) => string | null;
}) {
  const { can } = useAuth();
  const writable = can(COLLECTION_WRITE_PERM[collection] ?? '__none__');
  const path = `/configs/${encodeURIComponent(configId)}/items/${collection}`;
  const state = useApi<unknown>(path);
  const [items, setItems] = useState<Item[]>([]);
  const [editing, setEditing] = useState<{ item: Item; key: string | null } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const { reload } = state;
  useEffect(() => {
    if (state.data !== undefined) setItems(itemsOf<Item>(state.data));
  }, [state.data]);
  const mountedKey = useRef(refreshKey);
  useEffect(() => {
    if (refreshKey !== undefined && refreshKey !== mountedKey.current) reload();
  }, [refreshKey, reload]);

  const changed = () => {
    reload();
    onChanged?.();
  };

  const run = async (fn: () => Promise<unknown>) => {
    setActionErr(null);
    try {
      await fn();
      changed();
    } catch (e) {
      setActionErr(errorMessage(e));
      reload();
    }
  };

  const save = async (item: Item) => {
    if (editing?.key === null) {
      const body = { ...item };
      if (!body.id) delete body.id;
      await api.post(path, body);
    } else if (editing) {
      await api.put(`${path}/${encodeURIComponent(editing.key)}`, item);
    }
    setEditing(null);
    changed();
  };

  const reorder = (keys: string[]) => {
    const byKey = new Map(items.map((it, i) => [itemKey(it, i), it]));
    setItems(keys.map((k) => byKey.get(k)).filter((x): x is Item => Boolean(x)));
    void run(() => api.post(`${path}/reorder`, { ids: keys }));
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const keys = items.map((it, i) => itemKey(it, i));
    const [k] = keys.splice(from, 1);
    keys.splice(to, 0, k);
    reorder(keys);
  };

  const onDrop = (e: DragEvent, targetKey: string) => {
    e.preventDefault();
    setOverKey(null);
    const src = dragKey ?? e.dataTransfer.getData('text/plain');
    setDragKey(null);
    if (!src || src === targetKey) return;
    const keys = items.map((it, i) => itemKey(it, i));
    const from = keys.indexOf(src);
    const to = keys.indexOf(targetKey);
    if (from < 0 || to < 0) return;
    keys.splice(from, 1);
    keys.splice(to, 0, src);
    reorder(keys);
  };

  const tableFields = fields.filter((f) => f.table !== false);
  const findingsFor = (id: string) => (findings ?? []).filter((f) => f.object_id === id);
  const canDrag = Boolean(reorderable && writable);

  return (
    <section className="collection" aria-label={title}>
      <div className="collection-head">
        <h3>
          {title} <span className="muted">({items.length})</span>
        </h3>
        {writable ? (
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => (onAdd ? onAdd() : setEditing({ item: { ...(newItem ?? {}) }, key: null }))}
          >
            {addLabel ?? '+ Adicionar'}
          </button>
        ) : (
          <span className="muted" title="Requer permissão de escrita">
            somente leitura
          </span>
        )}
      </div>
      {canDrag && (
        <p className="muted small">Arraste as linhas (ou use ▲▼) para reordenar. A ordem define a precedência.</p>
      )}
      {actionErr && (
        <div className="state state-error" role="alert">
          {actionErr}
        </div>
      )}
      {state.error && state.data === undefined ? (
        <ErrorBox error={state.error} onRetry={reload} />
      ) : state.loading && state.data === undefined ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty>{emptyText ?? 'Nenhum item nesta versão candidata.'}</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {numbered && <th scope="col">#</th>}
                {enabledToggle && <th scope="col">Ativa</th>}
                {tableFields.map((f) => (
                  <th key={f.key} scope="col">
                    {f.label}
                  </th>
                ))}
                {findings && <th scope="col">Achados</th>}
                <th scope="col" className="actions-col">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => {
                const k = itemKey(it, idx);
                const fs = findingsFor(k);
                const hl = fs.some((f) => HIGHLIGHT_CODES.has(f.code));
                return (
                  <tr
                    key={k}
                    className={`${hl ? 'row-flagged' : ''} ${overKey === k ? 'row-dragover' : ''} ${it.enabled === false ? 'row-disabled' : ''}`}
                    draggable={canDrag}
                    onDragStart={(e) => {
                      setDragKey(k);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', k);
                    }}
                    onDragOver={(e) => {
                      if (!canDrag) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      setOverKey(k);
                    }}
                    onDragLeave={() => setOverKey((o) => (o === k ? null : o))}
                    onDrop={(e) => canDrag && onDrop(e, k)}
                    onDragEnd={() => {
                      setDragKey(null);
                      setOverKey(null);
                    }}
                  >
                    {numbered && (
                      <td className="num">
                        {canDrag && <span className="drag-handle" aria-hidden="true">⋮⋮</span>}
                        {idx + 1}
                      </td>
                    )}
                    {enabledToggle && (
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Ativar ${String(it.name ?? k)}`}
                          checked={it.enabled !== false}
                          disabled={!writable}
                          onChange={(e) =>
                            void run(() => api.put(`${path}/${encodeURIComponent(k)}`, { ...it, enabled: e.target.checked }))
                          }
                        />
                      </td>
                    )}
                    {tableFields.map((f) => (
                      <td key={f.key}>{displayValue(f, it)}</td>
                    ))}
                    {findings && (
                      <td>
                        {fs.length === 0 ? (
                          <span className="muted">—</span>
                        ) : (
                          fs.map((f, i) => (
                            <Badge
                              key={i}
                              tone={f.severity === 'ERROR' ? 'crit' : f.severity === 'WARNING' ? 'warn' : 'info'}
                              title={f.message}
                            >
                              {f.code}
                            </Badge>
                          ))
                        )}
                      </td>
                    )}
                    <td className="actions-col">
                      {writable && (
                        <div className="btn-row">
                          {reorderable && (
                            <>
                              <button
                                type="button"
                                className="btn btn-small btn-ghost"
                                aria-label="Mover para cima"
                                disabled={idx === 0}
                                onClick={() => move(idx, idx - 1)}
                              >
                                ▲
                              </button>
                              <button
                                type="button"
                                className="btn btn-small btn-ghost"
                                aria-label="Mover para baixo"
                                disabled={idx === items.length - 1}
                                onClick={() => move(idx, idx + 1)}
                              >
                                ▼
                              </button>
                            </>
                          )}
                          <button type="button" className="btn btn-small" onClick={() => setEditing({ item: it, key: k })}>
                            Editar
                          </button>
                          {confirmDelete === k ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-small btn-danger"
                                onClick={() => {
                                  setConfirmDelete(null);
                                  void run(() => api.del(`${path}/${encodeURIComponent(k)}`));
                                }}
                              >
                                Confirmar exclusão
                              </button>
                              <button type="button" className="btn btn-small" onClick={() => setConfirmDelete(null)}>
                                Cancelar
                              </button>
                            </>
                          ) : (
                            <button type="button" className="btn btn-small" onClick={() => setConfirmDelete(k)}>
                              Excluir
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <ItemForm
          title={editing.key === null ? `Adicionar — ${title}` : `Editar — ${title}`}
          fields={fields}
          initial={editing.item}
          onCancel={() => setEditing(null)}
          onSave={save}
          validate={validate}
        />
      )}
    </section>
  );
}
