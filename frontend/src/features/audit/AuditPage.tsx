/* Auditoria: timeline filtrável (usuário, ação, resultado, IP), origem do acesso inferida do IP real e do proxy, verificação da cadeia. */
import * as Dialog from '@radix-ui/react-dialog';
import { CheckCircle2, FileClock, Link2, Search, ShieldAlert, X } from 'lucide-react';
import { motion } from 'motion/react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useAudit, useAuditVerify, type AuditFilter } from '../../api/system';
import type { AuditItem } from '../../api/types';
import { ErrorState } from '../../design-system';
import { ago, when } from '../../lib/format';
import { SemBadge, Shimmer, StatusDot, Tip, type Sem } from '../../ui/primitives';
import { PageShell } from '../../ui/page';

/** Origem do acesso a partir do IP real e do proxy (fatos do registro; rótulo explicado no tooltip). */
export function originOf(r: Pick<AuditItem, 'source_ip' | 'proxy_ip' | 'actor'>): { label: string; sem: Sem; why: string } {
  const ip = r.source_ip ?? '';
  if (!ip) return r.actor.startsWith('cli:') || r.actor === 'bootstrap'
    ? { label: 'CLI local', sem: 'unknown', why: 'Comando fw-control-admin executado no próprio host (sem rede).' }
    : { label: 'sem IP', sem: 'unknown', why: 'Evento registrado antes da correção D-04 (0.1.16), sem IP de origem.' };
  const tail = r.proxy_ip ? ` via proxy ${r.proxy_ip}` : '';
  if ((ip === '127.0.0.1' || ip === '::1') && !r.proxy_ip) return { label: 'local direto', sem: 'unknown', why: 'Conexão direta a 127.0.0.1:8744 (túnel SSH, automação/testes no host); não passou pelo Caddy.' };
  if (ip.startsWith('192.168.50.')) return { label: 'VPN certificado', sem: 'inspect', why: `Cliente da VPN por certificado (192.168.50.0/24)${tail}.` };
  if (ip.startsWith('192.168.51.')) return { label: 'VPN Active Directory', sem: 'inspect', why: `Cliente da VPN com login do Active Directory (192.168.51.0/24)${tail}.` };
  const o = ip.split('.').map(Number);
  if (o[0] === 100 && o[1] >= 64 && o[1] <= 127) return { label: 'Tailscale', sem: 'inspect', why: `Nó da tailnet${tail}.` };
  if (ip === '172.16.0.1') return { label: 'o próprio firewall', sem: 'unknown', why: `Requisição originada no próprio firewall (IP LAN 172.16.0.1) passando pelo Caddy${tail}.` };
  if (o[0] === 172 && o[1] === 16) return { label: 'LAN', sem: 'allow', why: `Estação da LAN${tail}.` };
  return { label: 'outro', sem: 'alert', why: `Endereço fora das redes conhecidas${tail}.` };
}

export default function AuditPage() {
  const [f, setF] = useState<AuditFilter>({ limit: 200, offset: 0 });
  const [draft, setDraft] = useState({ actor: '', action: '', ip: '' });
  useEffect(() => { const t = setTimeout(() => setF((x) => ({ ...x, offset: 0, actor: draft.actor || undefined, action: draft.action || undefined, source_ip: draft.ip || undefined })), 300); return () => clearTimeout(t); }, [draft]);
  const q = useAudit(f);
  const verify = useAuditVerify();
  const runVerify = verify.mutate;
  useEffect(() => { runVerify(); }, [runVerify]);
  const [sel, setSel] = useState<AuditItem | null>(null);
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  return (
    <PageShell icon={FileClock} title="Auditoria" subtitle="Trilha append-only com cadeia de hash: quem fez o quê, de onde (IP real e proxy) e com qual resultado."
      right={verify.data ? (
        <SemBadge sem={verify.data.ok ? 'allow' : 'drop'}>{verify.data.ok ? `cadeia íntegra · ${verify.data.checked} eventos` : `cadeia QUEBRADA no #${verify.data.broken_at}`}</SemBadge>
      ) : verify.isPending ? <Shimmer className="h-6 w-40" /> : <button type="button" onClick={() => runVerify()} className="h-7 rounded-md px-2 text-[12px] text-info shadow-[inset_0_0_0_1px_var(--border-subtle)]">Verificar cadeia</button>}>
      <div className="flex flex-wrap items-center gap-2">
        {([['actor', 'Usuário'], ['action', 'Ação (ex.: auth.login, vpn.ad)'], ['ip', 'IP de origem']] as const).map(([k, ph]) => (
          <label key={k} className="relative flex h-8 min-w-[180px] flex-1 items-center sm:max-w-[260px]">
            <Search className="pointer-events-none absolute left-2.5 size-3.5 text-fg-tertiary" />
            <input value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} placeholder={ph} aria-label={ph} className="h-8 w-full rounded-md bg-surface-2 pl-8 pr-2 font-mono text-[12px] shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]" />
          </label>
        ))}
        {(['', 'SUCCESS', 'FAILURE'] as const).map((r) => (
          <button key={r || 'all'} type="button" aria-pressed={(f.result ?? '') === r} onClick={() => setF({ ...f, offset: 0, result: r || undefined })}
            className={`h-7 rounded-md px-2 font-mono text-[10.5px] font-semibold ${(f.result ?? '') === r ? 'bg-accent text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)]'}`}>{r || 'TODOS'}</button>
        ))}
        <span className="font-mono text-[11px] text-fg-tertiary">{q.data ? `${q.data.total} eventos` : ''}</span>
      </div>
      {q.isLoading && <div className="space-y-1.5">{Array.from({ length: 10 }).map((_, i) => <Shimmer key={i} className="h-9" />)}</div>}
      {q.error && <ErrorState error={q.error} what="ler a auditoria" onRetry={() => void q.refetch()} />}
      <ol className="relative m-0 list-none p-0 pl-5">
        <span className="absolute bottom-2 left-[7px] top-2 w-px bg-[var(--border-strong)]" />
        {items.map((r, i) => {
          const o = originOf(r);
          const fail = r.result !== 'SUCCESS';
          return (
            <motion.li key={r.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 25) * 0.015 }} className="relative pb-1.5">
              <StatusDot sem={fail ? 'drop' : 'allow'} className="absolute -left-[17px] top-3" />
              <button type="button" onClick={() => setSel(r)} className="grid w-full grid-cols-[150px_150px_minmax(160px,1fr)_minmax(120px,0.8fr)_150px_110px] items-center gap-2 rounded-md bg-surface-1 px-3 py-1.5 text-left text-[12px] shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:shadow-[inset_0_0_0_1px_var(--border-strong)] max-lg:grid-cols-2">
                <span className="font-mono text-[11px] text-fg-tertiary" title={r.ts}>{when(r.ts)}</span>
                <span className="truncate font-mono text-fg-strong">{r.actor}</span>
                <span className="truncate font-mono" style={{ color: `var(--${fail ? 'drop' : 'fg-default'})` }}>{r.action}{r.target ? <span className="text-fg-tertiary"> → {r.target}</span> : null}</span>
                <span className="truncate text-fg-secondary" title={r.reason ?? ''}>{r.reason ?? ''}</span>
                <Tip content={o.why}><span className="flex items-center gap-1.5 truncate font-mono text-[11px]"><span className="text-fg">{r.source_ip || '—'}</span>{r.proxy_ip && <Link2 className="size-3 text-fg-tertiary" />}</span></Tip>
                <SemBadge sem={o.sem}>{o.label}</SemBadge>
              </button>
            </motion.li>
          );
        })}
      </ol>
      {q.data && items.length === 0 && <p className="m-0 text-[12px] text-fg-tertiary">Nenhum evento corresponde aos filtros.</p>}
      {q.data && q.data.total > f.offset + f.limit && (
        <button type="button" onClick={() => setF({ ...f, offset: f.offset + f.limit })} className="h-8 self-start rounded-md px-3 text-[12px] text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)]">Próxima página</button>
      )}
      <div className="flex items-start gap-2 rounded-md bg-surface-1 px-3 py-2 text-[11.5px] text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)]">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-fg-tertiary" />
        <span>O IP real só é aceito do proxy local confiável (Caddy envia <code>X-Real-IP</code>; <code>X-Forwarded-For</code> da Internet é ignorado). <b>127.0.0.1</b> sem proxy = acesso direto no host (túnel SSH, testes). <b>172.16.0.1</b> = requisição feita pelo próprio firewall através do Caddy. Eventos de CLI não têm IP.</span>
      </div>
      <Dialog.Root open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/40" />
          <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 right-0 z-[61] w-[min(560px,100vw)] overflow-y-auto border-l border-strong bg-surface-1 p-4 shadow-[var(--shadow-float)] outline-none">
            {sel && (
              <div className="space-y-3 text-[12.5px]">
                <div className="flex items-center gap-2"><Dialog.Title className="m-0 font-mono text-[14px] font-semibold text-fg-strong">#{sel.id} {sel.action}</Dialog.Title><span className="flex-1" /><Dialog.Close aria-label="Fechar" className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)]"><X className="size-4" /></Dialog.Close></div>
                <dl className="m-0 grid grid-cols-[130px_minmax(0,1fr)] gap-y-1.5">
                  {([['Quando', `${when(sel.ts)} (${ago(sel.ts)})`], ['Usuário', sel.actor], ['Resultado', sel.result], ['Alvo', sel.target ?? '—'], ['Motivo', sel.reason ?? '—'],
                    ['IP real', sel.source_ip || '—'], ['Proxy', sel.proxy_ip ?? '—'], ['Origem', originOf(sel).why], ['Sessão', sel.session ?? '—'], ['Aprovador', sel.approver ?? '—']] as [string, string][]).map(([k, v]) => (
                    <Fragment key={k}><dt className="text-fg-tertiary">{k}</dt><dd className="m-0 break-words font-mono text-fg-strong">{v}</dd></Fragment>
                  ))}
                </dl>
                {(sel.before || sel.after) && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {([['Antes', sel.before], ['Depois', sel.after]] as const).map(([k, v]) => (
                      <div key={k}><div className="mb-1 font-mono text-[10.5px] uppercase tracking-wider text-fg-tertiary">{k}</div><pre className="m-0 max-h-72 overflow-auto rounded-md bg-sunken p-2 font-mono text-[11px] text-fg">{v ? JSON.stringify(JSON.parse(v), null, 1) : '—'}</pre></div>
                    ))}
                  </div>
                )}
                <p className="m-0 flex items-center gap-1 text-[11.5px] text-fg-tertiary"><CheckCircle2 className="size-3.5" />Registro encadeado por hash; valores sensíveis são removidos antes de gravar.</p>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </PageShell>
  );
}
