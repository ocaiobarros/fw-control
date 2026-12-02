/*
 * Dois links + rotas do painel (gate ROUTING_LINKS, owner 2026-12-02).
 * Regra de ouro: a rota padrão do DHCP nunca é tocada. "Respostas pelo mesmo link" só afeta pacotes com origem no IP de
 * cada link; o failover só acrescenta/retira uma rota preferida quando o principal cai e o reserva está comprovadamente bom.
 */
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, ArrowLeftRight, CheckCircle2, Plus, Route as RouteIcon, ShieldCheck, Trash2, Waypoints, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useFailover, useLinks, useManaged, useRoutesApply, useRoutesPlan } from '../../api/observed';
import type { LinkCfg, LinkHealth, LinksView, RoutesDoc, StaticRoute } from '../../api/types';
import { ErrorState } from '../../design-system';
import { EmptyNote, Panel } from '../../ui/page';
import { cn, SemBadge, Shimmer, StatusDot, Tip, type Sem } from '../../ui/primitives';

const STATE: Record<string, { sem: Sem; label: string; tip: string }> = {
  UP: { sem: 'allow', label: 'internet OK', tip: 'Pelo menos 1 de 3 alvos públicos respondeu com origem neste link, na última rodada.' },
  DOWN: { sem: 'drop', label: 'sem internet', tip: 'Nenhum dos 3 alvos públicos respondeu por este link.' },
  NOT_CONFIGURED: { sem: 'unknown', label: 'não medido', tip: 'Aplique “respostas pelo mesmo link” para medir a internet por dentro deste link (sem isso o teste sairia pelo link errado).' },
};
const newId = () => Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'x');
export const isBackupHealthy = (h?: LinkHealth) => !!h && h.history.slice(-3).length === 3 && h.history.slice(-3).every((x) => x.state === 'UP');

function Spark({ h }: { h: LinkHealth['history'] }) {
  return (
    <div className="flex h-4 items-end gap-[2px]" aria-label="últimas rodadas">
      {h.slice(-30).map((x, i) => <span key={i} title={`${new Date(x.ts * 1000).toLocaleTimeString('pt-BR')} ${x.state}${x.rtt != null ? ` ${x.rtt} ms` : ''}`}
        className="w-[5px] rounded-sm" style={{ height: x.state === 'UP' ? 14 : 6, background: x.state === 'UP' ? 'var(--allow)' : x.state === 'DOWN' ? 'var(--drop)' : 'var(--fg-tertiary)' }} />)}
    </div>
  );
}

function LinkCard({ l, h, onBackup }: { l: LinkCfg; h?: LinkHealth; onBackup: boolean }) {
  const s = STATE[h?.state ?? 'NOT_CONFIGURED'];
  const inUse = (l.role === 'primary' && !onBackup) || (l.role === 'backup' && onBackup);
  return (
    <div className={cn('rounded-lg border bg-surface-1 p-3', inUse ? 'border-[var(--allow-line)]' : 'border-border')} data-testid={`link-${l.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusDot sem={s.sem} live={h?.state === 'UP'} />
        <span className="text-[13px] font-semibold text-fg-strong">{l.name}</span>
        <SemBadge sem={l.role === 'primary' ? 'info' : 'inspect'}>{l.role === 'primary' ? 'principal' : 'reserva'}</SemBadge>
        {inUse && <SemBadge sem="allow">navegação passa aqui</SemBadge>}
        <span className="flex-1" />
        <Tip content={s.tip}><span><SemBadge sem={s.sem}>{s.label}</SemBadge></span></Tip>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11.5px] sm:grid-cols-4">
        <div><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">interface</dt><dd className="m-0 text-fg">{l.iface}</dd></div>
        <div><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">gateway</dt><dd className="m-0 text-fg">{l.gw} {h ? <span className={h.gateway_ok ? 'text-allow' : 'text-drop'}>{h.gateway_ok ? `✓ ${h.gateway_rtt_ms} ms` : '✗'}</span> : null}</dd></div>
        <div><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">latência</dt><dd className="m-0 text-fg">{h?.rtt_ms != null ? `${h.rtt_ms} ms` : 'N/A'}</dd></div>
        <div><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">perda (5 min)</dt><dd className="m-0 text-fg">{h?.loss_pct != null ? `${h.loss_pct}%` : 'N/A'}</dd></div>
      </dl>
      {h && h.history.length > 0 && <div className="mt-2"><Spark h={h.history} /></div>}
      {l.why && <p className="m-0 mt-1 text-[11px] text-fg-tertiary">{l.why}</p>}
    </div>
  );
}

export function DualLinks() {
  const q = useLinks();
  const managed = useManaged();
  const pending = managed.data?.pending;
  const [review, setReview] = useState<{ doc: RoutesDoc; title: string } | null>(null);
  const [routeEdit, setRouteEdit] = useState(false);
  const [manual, setManual] = useState<'backup' | 'primary' | null>(null);
  const d = q.data;
  const doc = d?.active.doc;
  const health = useMemo(() => Object.fromEntries((d?.health?.links ?? []).map((h) => [h.id, h])), [d]);
  if (q.isLoading) return <Shimmer className="h-40" />;
  if (q.error) return <ErrorState error={q.error} what="ler os links" onRetry={() => void q.refetch()} />;
  if (!d || !doc) return null;
  const configured = doc.links.length > 0;
  const backup = doc.links.find((l) => l.role === 'backup');
  const backupOk = isBackupHealthy(backup ? health[backup.id] : undefined);
  const onBackup = d.failover.on_backup;
  const busy = !!pending;
  return (
    <div className="space-y-3">
      <Panel title="Dois links — failover" icon={ArrowLeftRight} right={d.health_at ? <span className="font-mono text-[11px] text-fg-tertiary">medido a cada {d.health?.interval_s ?? 10} s</span> : undefined}>
        <div className="mb-3 flex items-start gap-2 rounded-md px-3 py-2 text-[12px]" style={{ background: 'var(--allow-bg)' }}>
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-allow" />
          <span className="text-fg">A <b>rota padrão do DHCP nunca é alterada</b>. “Respostas pelo mesmo link” só vale para pacotes que saem com o IP de cada link (não muda a navegação).
            O failover só entra quando o principal fica 30 s sem internet <b>e</b> o reserva está respondendo; volta sozinho após 60 s de principal estável. Toda mudança de configuração volta sozinha em {d.confirm_s} s se não for confirmada.</span>
        </div>
        {!configured ? (
          <>
            <p className="m-0 mb-2 text-[12.5px] text-fg-secondary">Links detectados neste firewall (confirme antes de aplicar):</p>
            <div className="grid gap-2 md:grid-cols-2">{d.candidates.map((c) => <LinkCard key={c.id} l={c} onBackup={false} />)}</div>
            <button type="button" disabled={busy || d.candidates.length === 0} onClick={() => setReview({ title: 'Configurar os dois links (failover desligado)', doc: { links: d.candidates.map(({ why: _w, ...c }) => c), failover: { enabled: false }, static_routes: doc.static_routes } })}
              className="mt-3 flex h-9 items-center gap-1.5 rounded-md bg-accent px-4 text-[13px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40"><Waypoints className="size-4" />Configurar os dois links</button>
            <p className="m-0 mt-1 text-[11.5px] text-fg-tertiary">Passo 1: só cria “respostas pelo mesmo link” e começa a medir cada link por dentro. A navegação não muda. O failover é ligado depois, se o reserva estiver bom.</p>
          </>
        ) : (
          <>
            <div className="grid gap-2 md:grid-cols-2">{doc.links.map((l) => <LinkCard key={l.id} l={l} h={health[l.id]} onBackup={onBackup} />)}</div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
              <span className="text-fg-secondary">Failover:</span>
              <SemBadge sem={!doc.failover.enabled ? 'unknown' : onBackup ? 'alert' : 'allow'}>{!doc.failover.enabled ? 'desligado' : onBackup ? 'no reserva' : 'ligado — normal'}</SemBadge>
              {d.health?.failover.decision && <span className="text-[11.5px] text-fg-tertiary">({d.health.failover.decision})</span>}
              <span className="flex-1" />
              {!doc.failover.enabled ? (
                <Tip content={backupOk ? 'O reserva respondeu nas 3 últimas rodadas.' : 'Só é possível ligar quando o link reserva estiver com internet OK nas 3 últimas rodadas — ligar com o reserva sem internet derrubaria a navegação numa queda do principal.'}>
                  <span><button type="button" disabled={busy || !backupOk} onClick={() => setReview({ title: 'Ligar failover automático', doc: { ...doc, failover: { enabled: true } } })}
                    className="h-8 rounded-md bg-accent px-3 font-semibold text-[var(--fg-on-accent)] disabled:opacity-40">Ligar failover</button></span>
                </Tip>
              ) : (
                <>
                  <button type="button" disabled={busy || (!onBackup && !backupOk)} title={!onBackup && !backupOk ? 'reserva sem internet agora' : undefined} onClick={() => setManual(onBackup ? 'primary' : 'backup')} className="h-8 rounded-md bg-surface-2 px-3 text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)] disabled:opacity-40">{onBackup ? 'Voltar ao principal agora' : 'Forçar reserva'}</button>
                  <button type="button" disabled={busy} onClick={() => setReview({ title: 'Desligar failover', doc: { ...doc, failover: { enabled: false } } })} className="h-8 rounded-md px-3 text-fg-secondary hover:text-fg disabled:opacity-40">Desligar failover</button>
                </>
              )}
            </div>
            {backup && !backupOk && (
              <div className="mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-[12px]" style={{ background: 'var(--alert-bg)' }}>
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-alert" />
                <span className="text-fg"><b>{backup.name}: {health[backup.id]?.gateway_ok ? 'o gateway responde, mas a internet não passa por ele' : 'sem resposta'}.</b> No equipamento do outro lado ({backup.gw}) falta tradução (NAT/masquerade) e/ou rota de saída para a rede <span className="font-mono">{backup.src}</span>. Enquanto isso, o failover fica bloqueado para não derrubar a navegação.</span>
              </div>
            )}
          </>
        )}
        {(d.health?.events ?? []).length > 0 && (
          <ul className="m-0 mt-3 list-none space-y-0.5 p-0 text-[11.5px]">
            {d.health!.events.slice(-5).reverse().map((e, i) => <li key={i} className="font-mono text-fg-secondary">{new Date(e.ts * 1000).toLocaleString('pt-BR')} · {e.kind === 'FAILOVER_TO_BACKUP' ? 'passou para o reserva' : e.kind === 'BACK_TO_PRIMARY' ? 'voltou ao principal' : e.kind}{e.error ? ` · ${e.error}` : ''}</li>)}
          </ul>
        )}
      </Panel>

      <Panel title="Rotas do painel" icon={RouteIcon} right={<button type="button" disabled={busy} onClick={() => setRouteEdit(true)} className="flex h-8 items-center gap-1.5 rounded-md bg-surface-2 px-3 text-[12.5px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)] disabled:opacity-40"><Plus className="size-3.5" />Nova rota</button>}>
        {doc.static_routes.length === 0 ? <EmptyNote title="Nenhuma rota do painel" why="As rotas atuais vêm do DHCP, do kernel e do Tailscale (veja Routing). Rotas criadas aqui usam proto 250 e nunca substituem a rota padrão." /> : (
          <ul className="m-0 list-none space-y-1 p-0">
            {doc.static_routes.map((r) => (
              <li key={r.id} className="flex items-center gap-2 rounded-md border border-border bg-surface-1 px-3 py-1.5 font-mono text-[12.5px]">
                <span className="text-fg">{r.dst}</span><span className="text-fg-tertiary">→</span><span className="text-fg">{r.gw ? `via ${r.gw} ` : ''}dev {r.dev}</span><span className="text-fg-tertiary">metric {r.metric}</span>
                {r.description && <span className="truncate font-sans text-[12px] text-fg-secondary">{r.description}</span>}
                <span className="flex-1" />
                <button type="button" aria-label="Remover rota" disabled={busy} onClick={() => setReview({ title: `Remover rota ${r.dst}`, doc: { ...doc, static_routes: doc.static_routes.filter((x) => x.id !== r.id) } })} className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)] disabled:opacity-30"><Trash2 className="size-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {routeEdit && <RouteDialog ifaces={[...new Set([...doc.links.map((l) => l.iface), ...d.candidates.map((c) => c.iface), 'enp4s0', 'enp4s0.20', 'enp4s0.30'])]} onClose={() => setRouteEdit(false)}
        onSave={(r) => { setRouteEdit(false); setReview({ title: `Adicionar rota ${r.dst}`, doc: { ...doc, static_routes: [...doc.static_routes, r] } }); }} />}
      {review && <RoutesReview {...review} onClose={() => setReview(null)} />}
      {manual && <ManualFailover state={manual} onClose={() => setManual(null)} />}
    </div>
  );
}

const field = 'h-8 w-full rounded-md bg-surface-2 px-2 font-mono text-[12.5px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]';

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/50" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-[7vh] z-[61] max-h-[86vh] w-[min(680px,94vw)] -translate-x-1/2 overflow-y-auto rounded-xl border border-border bg-surface-1 p-4 shadow-[var(--shadow-float)] outline-none">
          <div className="mb-3 flex items-center gap-2"><Dialog.Title className="m-0 text-[15px] font-semibold text-fg-strong">{title}</Dialog.Title><span className="flex-1" /><Dialog.Close aria-label="Fechar" className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)]"><X className="size-4" /></Dialog.Close></div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function RouteDialog({ ifaces, onClose, onSave }: { ifaces: string[]; onClose: () => void; onSave: (r: StaticRoute) => void }) {
  const [r, setR] = useState<StaticRoute>({ id: newId(), dst: '', gw: null, dev: ifaces[0] ?? '', metric: 50, description: '' });
  return (
    <Modal title="Nova rota" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3 text-[11.5px]">
        <label>Destino (rede)<input className={field} value={r.dst} onChange={(e) => setR({ ...r, dst: e.target.value.trim() })} placeholder="ex.: 10.50.0.0/16" /></label>
        <label>Gateway (opcional)<input className={field} value={r.gw ?? ''} onChange={(e) => setR({ ...r, gw: e.target.value.trim() || null })} placeholder="ex.: 10.255.255.1" /></label>
        <label>Interface<select className={field} value={r.dev} onChange={(e) => setR({ ...r, dev: e.target.value })}>{ifaces.map((i) => <option key={i}>{i}</option>)}</select></label>
        <label>Métrica<input className={field} type="number" value={r.metric} onChange={(e) => setR({ ...r, metric: Number(e.target.value) || 50 })} /></label>
        <label className="col-span-2">Descrição<input className={cn(field, 'font-sans')} maxLength={80} value={r.description} onChange={(e) => setR({ ...r, description: e.target.value.replace(/["\\]/g, '') })} /></label>
      </div>
      <p className="m-0 mt-2 text-[11.5px] text-fg-tertiary">Rota padrão (0.0.0.0/0) não é aceita aqui: a saída para a internet é controlada pelo failover.</p>
      <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={onClose} className="h-8 px-3 text-[12.5px] text-fg-secondary">Cancelar</button>
        <button type="button" disabled={!r.dst} onClick={() => onSave(r)} className="h-8 rounded-md bg-accent px-4 text-[12.5px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40">Revisar</button></div>
    </Modal>
  );
}

function RoutesReview({ title, doc, onClose }: { title: string; doc: RoutesDoc; onClose: () => void }) {
  const plan = useRoutesPlan();
  const apply = useRoutesApply();
  const [reason, setReason] = useState('');
  useEffect(() => { plan.mutate(doc); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const p = plan.data;
  return (
    <Modal title={title} onClose={onClose}>
      {plan.isPending && <Shimmer className="h-20" />}
      {plan.error && <p className="m-0 text-[12.5px] text-drop">{String((plan.error as Error).message)}</p>}
      {p && (
        <div className="space-y-3">
          <ul className="m-0 list-none space-y-1 p-0 text-[12.5px]" data-testid="routes-changes">
            {p.changes.map((c, i) => <li key={i} className="flex gap-2"><SemBadge sem={c.op === 'REMOVE' ? 'drop' : c.op === 'ADD' ? 'allow' : 'candidate'}>{c.op === 'ADD' ? 'adicionar' : c.op === 'REMOVE' ? 'remover' : 'alterar'}</SemBadge><span className="font-mono text-fg">{c.what}: {String(c.item.name ?? c.item.dst ?? (c.item.enabled ? 'ligado' : 'desligado'))}</span></li>)}
          </ul>
          {p.warnings.map((w) => <div key={w} className="flex items-start gap-2 rounded-md px-3 py-2 text-[12px]" style={{ background: 'var(--alert-bg)' }}><AlertTriangle className="mt-0.5 size-4 shrink-0 text-alert" />{w}</div>)}
          <div><div className="mb-1 text-[11.5px] text-fg-secondary">Comandos exatos (só itens do painel, proto 250):</div>
            <pre className="m-0 max-h-[220px] overflow-auto rounded-md bg-surface-2 p-2 font-mono text-[11px] text-fg-secondary">{p.script}</pre></div>
          <label className="block text-[11.5px] text-fg-secondary">Motivo (auditoria)<input className={cn(field, 'font-sans')} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          {apply.error && <p className="m-0 text-[12.5px] text-drop">{String((apply.error as Error).message)}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="h-9 px-3 text-[12.5px] text-fg-secondary">Cancelar</button>
            <button type="button" disabled={apply.isPending || reason.trim().length < 3} onClick={() => apply.mutate({ doc: p.doc, reason: reason.trim() }, { onSuccess: onClose })}
              className="flex h-9 items-center gap-1.5 rounded-md bg-alert px-4 text-[13px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40"><CheckCircle2 className="size-4" />{apply.isPending ? 'Aplicando…' : 'Aplicar (volta sozinho em 2 min sem confirmação)'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function ManualFailover({ state, onClose }: { state: 'backup' | 'primary'; onClose: () => void }) {
  const f = useFailover();
  const [reason, setReason] = useState('');
  return (
    <Modal title={state === 'backup' ? 'Forçar navegação pelo link reserva' : 'Voltar a navegação para o principal'} onClose={onClose}>
      <p className="m-0 text-[12.5px] text-fg-secondary">{state === 'backup' ? 'A navegação passa pelo reserva até o monitor ver o principal estável por 60 s (ou até você voltar manualmente).' : 'Retira a rota preferida do reserva; a rota do DHCP volta a valer imediatamente.'}</p>
      <label className="mt-3 block text-[11.5px] text-fg-secondary">Motivo<input className={cn(field, 'font-sans')} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      {f.error && <p className="m-0 mt-2 text-[12.5px] text-drop">{String((f.error as Error).message)}</p>}
      <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={onClose} className="h-8 px-3 text-[12.5px] text-fg-secondary">Cancelar</button>
        <button type="button" disabled={f.isPending || reason.trim().length < 3} onClick={() => f.mutate({ state, reason: reason.trim() }, { onSuccess: onClose })} className="h-8 rounded-md bg-alert px-4 text-[12.5px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40">Confirmar</button></div>
    </Modal>
  );
}

export type { LinksView };
