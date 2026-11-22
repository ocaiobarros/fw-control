/* Diff semântico de ruleset/rotas: por objeto (table/chain), regras removidas/adicionadas e reordenações. Nunca JSON cru. */
import type { DriftDiff } from '../../../api/types';

export function DiffView({ diff, mode = 'unified' }: { diff: DriftDiff | null; mode?: 'unified' | 'split' }) {
  if (!diff) {
    return <p className="m-0 rounded-md bg-sunken p-3 text-[12px] text-fg-secondary">BEFORE indisponível: a baseline anterior ao motor de drift guardava apenas o hash. A partir de agora cada mudança guarda o texto canônico e o diff aparece aqui.</p>;
  }
  const objs = Array.from(new Set([...diff.removed_rules, ...diff.added_rules].map((x) => x.object)));
  const empty = !objs.length && !diff.added_objects.length && !diff.removed_objects.length && !diff.reordered_objects.length;
  if (empty) return <p className="m-0 text-[12px] text-fg-tertiary">Sem diferença de objetos.</p>;
  return (
    <div className="space-y-2 font-mono text-[11.5px]">
      {diff.added_objects.map((o) => <div key={`+${o}`} className="rounded px-2 py-1 text-allow" style={{ background: 'var(--allow-bg)' }}>+ objeto criado: {o}</div>)}
      {diff.removed_objects.map((o) => <div key={`-${o}`} className="rounded px-2 py-1 text-drop" style={{ background: 'var(--drop-bg)' }}>− objeto removido: {o}</div>)}
      {diff.reordered_objects.map((o) => <div key={`~${o}`} className="rounded px-2 py-1 text-alert" style={{ background: 'var(--alert-bg)' }}>↕ regras reordenadas em {o} (mesmas regras, outra ordem → avaliação muda)</div>)}
      {objs.map((o) => {
        const rem = diff.removed_rules.filter((x) => x.object === o);
        const add = diff.added_rules.filter((x) => x.object === o);
        return (
          <section key={o} className="overflow-hidden rounded-md shadow-[inset_0_0_0_1px_var(--border-subtle)]">
            <header className="bg-surface-2 px-2 py-1 text-[11px] font-semibold text-fg-strong">{o}</header>
            {mode === 'split' ? (
              <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)]">
                <div>{rem.map((r) => <div key={r.rule} className="px-2 py-0.5 text-drop" style={{ background: 'var(--drop-bg)' }}>− {r.rule}</div>)}{!rem.length && <div className="px-2 py-0.5 text-fg-tertiary">(nada removido)</div>}</div>
                <div>{add.map((r) => <div key={r.rule} className="px-2 py-0.5 text-allow" style={{ background: 'var(--allow-bg)' }}>+ {r.rule}</div>)}{!add.length && <div className="px-2 py-0.5 text-fg-tertiary">(nada adicionado)</div>}</div>
              </div>
            ) : (
              <div>
                {rem.map((r) => <div key={`-${r.rule}`} className="break-all px-2 py-0.5 text-drop" style={{ background: 'var(--drop-bg)' }}>− {r.rule}</div>)}
                {add.map((r) => <div key={`+${r.rule}`} className="break-all px-2 py-0.5 text-allow" style={{ background: 'var(--allow-bg)' }}>+ {r.rule}</div>)}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
