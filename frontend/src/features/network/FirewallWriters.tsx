/* Quem escreve no firewall, por PROCESSO (kernel NETFILTER_CFG via auditd) — com a inferência por nome lado a lado. */
import { Cpu, PenLine } from 'lucide-react';
import { motion } from 'motion/react';
import { useNfWriters } from '../../api/observed';
import { ErrorState } from '../../design-system';
import { EmptyNote, Kpis, Panel } from '../../ui/page';
import { SemBadge, Shimmer } from '../../ui/primitives';

const when = (s: number | null | undefined) => (s ? new Date(s * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }) : '—');
const LAUNCH: Record<string, { sem: 'info' | 'alert' | 'unknown'; label: string }> = {
  service: { sem: 'info', label: 'serviço' }, 'login-session': { sem: 'alert', label: 'sessão de login' }, UNKNOWN: { sem: 'unknown', label: 'origem desconhecida' },
};

export function FirewallWriters() {
  const q = useNfWriters();
  if (q.isLoading) return <Shimmer className="h-48" />;
  if (q.error) return <ErrorState error={q.error} what="ler escritores do firewall" />;
  const d = q.data!;
  if (d.source !== 'OBSERVED') return <EmptyNote title="Escritores por processo: NOT OBSERVED" why={d.note} next="O coletor lê a auditoria do kernel a cada 5 minutos." />;
  const changed = d.tables.filter((t) => t.observed_change);
  const humans = changed.flatMap((t) => t.writers).filter((w) => w.launched_by === 'login-session').reduce((a, w) => a + w.changes, 0);
  return (
    <div className="space-y-3">
      <Kpis items={[
        { label: 'alterações no firewall de produção', value: d.events ?? 0, hint: `janela ${when(d.window_start_ts)} → ${when(d.window_end_ts)}` },
        { label: 'tabelas alteradas', value: `${changed.length}/${d.tables.length}` },
        { label: 'feitas em sessão de login', value: humans, sem: humans ? 'alert' : undefined, hint: 'comandos manuais/scripts executados por uma pessoa' },
        { label: 'processos com socket netfilter', value: d.netlink_holders.length },
      ]} />
      <Panel title="Quem alterou cada tabela (kernel)" icon={PenLine} right={<span className="font-mono text-[11px] text-fg-tertiary">fonte NETFILTER_CFG · auditd</span>}>
        <p className="m-0 mb-2 text-[12px] text-fg-secondary">{d.note}</p>
        {(d.isolated_netns_events ?? 0) > 0 && (
          <p className="m-0 mb-2 text-[12px] text-fg-tertiary">
            {d.isolated_netns_events} alteração(ões) ignorada(s): ocorreram em namespace de rede isolado (<code>unshare --net</code>, ex.: testes automatizados), não no firewall de produção. Última: {when(d.isolated_netns_last_ts)}.
          </p>
        )}
        <div className="overflow-auto">
          <div className="grid min-w-[760px] grid-cols-[150px_minmax(200px,1fr)_130px_110px_70px_150px] gap-2 border-b border-subtle pb-1 font-mono text-[10px] uppercase tracking-[0.08em] text-fg-tertiary">
            <span>Tabela</span><span>Processo (pai)</span><span>Lançado por</span><span>Usuário</span><span className="text-right">Alter.</span><span>Última</span>
          </div>
          {d.tables.map((t, k) => (
            <motion.div key={t.table} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: k * 0.03 }} className="min-w-[760px] border-b border-subtle py-1">
              {t.writers.length === 0 ? (
                <div className="grid grid-cols-[150px_minmax(200px,1fr)] gap-2 font-mono text-[12px]">
                  <span className="text-fg-strong">{t.table}</span>
                  <span className="text-fg-tertiary">sem alteração na janela do audit · {t.inferred ? <>inferido: <span className="text-fg-secondary">{t.inferred.manager}</span> (pelo nome)</> : 'sem inferência'}</span>
                </div>
              ) : t.writers.map((w, n) => (
                <div key={n} className="grid grid-cols-[150px_minmax(200px,1fr)_130px_110px_70px_150px] items-center gap-2 font-mono text-[12px]">
                  <span className="text-fg-strong">{n === 0 ? t.table : ''}</span>
                  <span className="truncate text-fg" title={Object.entries(w.ops).map(([a, b]) => `${a}×${b}`).join(' ')}>{w.exe ?? w.comm ?? '?'}{w.parent_exe ? <span className="text-fg-tertiary"> ← {w.parent_exe}</span> : null}</span>
                  <span><SemBadge sem={LAUNCH[w.launched_by ?? 'UNKNOWN'].sem}>{LAUNCH[w.launched_by ?? 'UNKNOWN'].label}</SemBadge></span>
                  <span className="text-fg-secondary">{w.login_user ?? (w.launched_by === 'service' ? 'systemd' : '—')}</span>
                  <span className="text-right">{w.changes}</span><span className="text-fg-tertiary">{when(w.last_ts)}</span>
                </div>
              ))}
            </motion.div>
          ))}
        </div>
      </Panel>
      <Panel title="Processos com socket netfilter aberto agora" icon={Cpu}>
        {d.netlink_holders.length === 0 ? <p className="m-0 text-[12px] text-fg-tertiary">Nenhum processo com socket NETLINK_NETFILTER aberto neste momento.</p> : (
          <ul className="m-0 grid list-none gap-1 p-0 font-mono text-[12px]">
            {d.netlink_holders.map((h) => (
              <li key={h.pid} className="flex flex-wrap gap-3"><span className="w-20 text-fg-tertiary">pid {h.pid}</span><span className="text-fg-strong">{h.comm ?? '?'}</span><span className="text-fg-secondary">{h.unit ?? 'fora de unit systemd'}</span><span className="text-fg-tertiary">{h.sockets} socket(s)</span></li>
            ))}
          </ul>
        )}
        <p className="m-0 mt-2 text-[11.5px] text-fg-tertiary">Ter o socket aberto não prova escrita (ex.: <code>conntrack -E</code> só lê eventos); a prova de escrita é a tabela acima.</p>
      </Panel>
    </div>
  );
}
