/* Address Lists (sets nftables observados) e Serviços (portas referenciadas pelas regras observadas). */
import { Info, List, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { FirewallView } from '../../../api/types';
import { num } from '../../../lib/format';
import { cn, Tip } from '../../../ui/primitives';
import { managerShort } from './shared';

export function AddressLists({ view }: { view: FirewallView }) {
  const nav = useNavigate();
  const [sel, setSel] = useState(0);
  const sets = view.sets;
  const cur = sets[sel];
  return (
    <div className="grid min-h-[420px] gap-3 md:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="rounded-[10px] bg-surface-1 p-2 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-tertiary">Listas ({sets.length})</span>
          <Tip content="Cria no CANDIDATO (objetos de endereço). Nada é aplicado ao kernel.">
            <button type="button" onClick={() => nav('/objetos')} className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] text-fg-secondary hover:bg-[var(--hover)] hover:text-fg"><Plus className="size-3" /> Nova lista</button>
          </Tip>
        </div>
        {sets.length === 0 ? (
          <p className="m-0 px-1 text-[12px] text-fg-tertiary">Nenhuma lista.</p>
        ) : (
          <ul className="space-y-px">
            {sets.map((s, i) => (
              <li key={`${s.table}/${s.name}`}>
                <button type="button" onClick={() => setSel(i)} aria-current={sel === i}
                  className={cn('relative flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[12px]', sel === i ? 'text-fg-strong' : 'text-fg-secondary hover:bg-[var(--hover)]')}>
                  {sel === i && <motion.span layoutId="al-sel" className="absolute inset-0 rounded-md bg-[var(--active)]" />}
                  <List className="relative size-3.5" /><span className="relative truncate">{s.name}</span>
                  <span className="relative ml-auto text-[10.5px] text-fg-tertiary">{num(s.count)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <section className="rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
        {!cur ? (
          <div className="flex items-start gap-3 p-6">
            <Info className="mt-0.5 size-5 text-fg-tertiary" />
            <div>
              <div className="text-[13px] font-medium text-fg-strong">Nenhuma address list (set nftables) foi identificada no ruleset atual</div>
              <div className="text-[12px] text-fg-secondary">As regras do host usam endereços literais (ex.: <code>172.16.0.0/23</code>) em vez de listas nomeadas. {view.ipset === 'not_loaded' ? 'ipset também não está em uso: o módulo ip_set não está carregado no kernel.' : view.ipset === 'in_use' ? 'O módulo ip_set está carregado: conjuntos ipset existem, mas ainda não são listados aqui.' : 'Uso de ipset não observado.'}</div>
              <div className="mt-0.5 text-[12px] text-fg-tertiary">Para organizar endereços reutilizáveis, crie objetos no candidato (Objetos) — nada é aplicado enquanto o gate estiver fechado.</div>
            </div>
          </div>
        ) : (
          <>
            <header className="flex flex-wrap items-center gap-3 border-b border-subtle px-3 py-2 text-[12px]">
              <span className="font-mono font-semibold text-fg-strong">{cur.family} {cur.table} / {cur.name}</span>
              <span className="font-mono text-fg-tertiary">tipo {Array.isArray(cur.type) ? cur.type.join(' . ') : cur.type ?? '?'}</span>
              {cur.timeout != null && <span className="font-mono text-fg-tertiary">timeout {cur.timeout}s</span>}
              {cur.flags.length > 0 && <span className="font-mono text-fg-tertiary">flags {cur.flags.join(',')}</span>}
              <span className="flex-1" />
              <span className="font-mono text-fg-tertiary">{managerShort(cur.manager)}</span>
            </header>
            <div className="grid grid-cols-[minmax(0,1fr)_120px_160px] gap-2 border-b border-subtle bg-surface-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-fg-tertiary">
              <span>Endereço</span><span>Timeout</span><span>Origem</span>
            </div>
            <ul className="max-h-[60vh] overflow-auto">
              {cur.elements.map((e) => (
                <li key={e} className="grid grid-cols-[minmax(0,1fr)_120px_160px] gap-2 border-b border-subtle px-3 py-1 font-mono text-[12px]">
                  <span className="truncate text-fg">{e}</span><span className="text-fg-tertiary">{cur.timeout != null ? `${cur.timeout}s` : '—'}</span><span className="text-fg-tertiary">kernel (set)</span>
                </li>
              ))}
              {cur.elements.length === 0 && <li className="px-3 py-4 text-[12px] text-fg-tertiary">Set vazio no snapshot atual.</li>}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

// Nomes IANA bem conhecidos (rótulo apenas; a porta observada é o dado).
const WELL_KNOWN: Record<string, string> = {
  '20': 'FTP-DATA', '21': 'FTP', '22': 'SSH', '25': 'SMTP', '53': 'DNS', '67': 'DHCP', '68': 'DHCP', '80': 'HTTP', '123': 'NTP', '143': 'IMAP',
  '161': 'SNMP', '443': 'HTTPS', '465': 'SMTPS', '500': 'IKE', '587': 'SUBMISSION', '993': 'IMAPS', '1194': 'OpenVPN', '1701': 'L2TP',
  '3389': 'RDP', '4500': 'IPsec NAT-T', '5060': 'SIP', '8080': 'HTTP-ALT', '8443': 'HTTPS-ALT', '41641': 'Tailscale',
};

export function ServicesTab({ view, onFilter }: { view: FirewallView; onFilter: (port: string) => void }) {
  const rows = useMemo(() => {
    const m = new Map<string, { port: string; protos: Set<string>; rules: number; allow: number; block: number; nat: number }>();
    for (const r of view.rules) {
      for (const p of r.dport) {
        const key = p.replace(/^!/, '');
        const e = m.get(key) ?? { port: key, protos: new Set(), rules: 0, allow: 0, block: 0, nat: 0 };
        e.rules += 1;
        (r.proto ?? 'any').split(',').forEach((x) => e.protos.add(x));
        if (r.action === 'ALLOW') e.allow += 1;
        if (r.action === 'DROP' || r.action === 'REJECT') e.block += 1;
        if (r.kind === 'nat') e.nat += 1;
        m.set(key, e);
      }
    }
    return [...m.values()].sort((a, b) => b.rules - a.rules);
  }, [view]);
  return (
    <section className="rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
      <header className="flex items-center gap-2 border-b border-subtle px-3 py-2 text-[12px] text-fg-secondary">
        Serviços (portas de destino) referenciados pelas regras observadas. O host não define objetos de serviço nomeados; o nome é o rótulo IANA.
      </header>
      {rows.length === 0 ? <p className="m-0 p-4 text-[12px] text-fg-tertiary">Nenhuma regra observada referencia porta de destino.</p> : (
        <div className="overflow-auto">
          <div className="grid min-w-[640px] grid-cols-[110px_140px_110px_70px_70px_70px_70px] gap-2 border-b border-subtle bg-surface-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-fg-tertiary">
            <span>Porta</span><span>Serviço</span><span>Proto</span><span className="text-right">Regras</span><span className="text-right">Allow</span><span className="text-right">Block</span><span className="text-right">NAT</span>
          </div>
          {rows.map((s) => (
            <button key={s.port} type="button" onClick={() => onFilter(s.port.split(/[-,]/)[0])}
              className="grid w-full min-w-[640px] grid-cols-[110px_140px_110px_70px_70px_70px_70px] gap-2 border-b border-subtle px-3 py-1 text-left font-mono text-[12px] hover:bg-[var(--hover)]" title="Ver regras desta porta">
              <span className="text-fg-strong">{s.port}</span><span className="text-fg">{WELL_KNOWN[s.port] ?? <span className="text-fg-tertiary">custom</span>}</span>
              <span className="uppercase text-fg-secondary">{[...s.protos].join('/')}</span><span className="text-right">{s.rules}</span>
              <span className="text-right text-allow">{s.allow || ''}</span><span className="text-right text-drop">{s.block || ''}</span><span className="text-right text-inspect">{s.nat || ''}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
