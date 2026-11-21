import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';

export interface Command {
  id: string;
  label: string;
  hint?: string;
  keywords?: string;
  run: () => void;
}

/** Ctrl+K global command palette (§339). Commands navigate/open UIs; none mutates the host. */
export function CommandPalette({ commands, open, onClose, dynamic }: { commands: Command[]; open: boolean; onClose: () => void; dynamic?: (q: string) => Command[] }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (open) {
      setQ('');
      setActive(0);
    }
  }, [open]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const extra = dynamic && q.trim() ? dynamic(q.trim()) : [];
    return [...extra, ...commands.filter((c) => !s || `${c.label} ${c.keywords ?? ''}`.toLowerCase().includes(s))].slice(0, 30);
  }, [commands, q, dynamic]);
  if (!open) return null;
  const run = (c: Command) => {
    onClose();
    c.run();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, list.length - 1));
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    }
    if (e.key === 'Enter' && list[active]) run(list[active]);
  };
  return (
    <div className="palette" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette-box" role="dialog" aria-modal="true" aria-label="Paleta de comandos" onKeyDown={onKey}>
        <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} placeholder="Buscar ação, página, IP… (Esc para fechar)" aria-label="Buscar comando" />
        <ul className="palette-list" role="listbox">
          {list.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => run(c)}>
              <span>{c.label}</span>
              {c.hint && <span className="subtle small">{c.hint}</span>}
            </li>
          ))}
          {!list.length && <li aria-selected={false} className="muted">Nenhum comando.</li>}
        </ul>
      </div>
    </div>
  );
}
