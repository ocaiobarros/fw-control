/*
 * Regras do painel — ESCRITA EM PRODUÇÃO (gate FIREWALL_MANAGED_RULES, owner 2026-12-02).
 * Fluxo: editar rascunho → Revisar (plano: mudanças, avisos e o nft exato) → Aplicar (reautenticação) → barra global com
 * contagem regressiva → Confirmar ou desfazer (automático em 120 s). Só mexe nas chains do painel; nunca nas regras dos scripts.
 */
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Eye, History, Pencil, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useInterfaces, useManaged, useManagedApply, useManagedHistory, useManagedPlan } from '../../../api/observed';
import type { ManagedKind, ManagedPlan, ManagedRule } from '../../../api/types';
import { ErrorState } from '../../../design-system';
import { EmptyNote, Panel } from '../../../ui/page';
import { cn, SemBadge, Shimmer, Tip, type Sem } from '../../../ui/primitives';

export const KIND: Record<ManagedKind, { label: string; short: string; sem: Sem; help: string }> = {
  ALLOW_IN: { label: 'Liberar acesso ao firewall', short: 'LIBERAR ENTRADA', sem: 'allow', help: 'Abre uma porta do próprio firewall (ex.: uma VPN nova na WAN).' },
  BLOCK_IN: { label: 'Bloquear acesso ao firewall', short: 'BLOQUEAR ENTRADA', sem: 'drop', help: 'Bloqueia um IP/rede/porta antes das liberações existentes.' },
  ALLOW_FWD: { label: 'Liberar tráfego entre redes', short: 'LIBERAR PASSAGEM', sem: 'allow', help: 'Permite tráfego atravessar o firewall (ex.: VPN → um servidor da LAN).' },
  BLOCK_FWD: { label: 'Bloquear tráfego entre redes', short: 'BLOQUEAR PASSAGEM', sem: 'drop', help: 'Impede tráfego de atravessar o firewall (ex.: um IP da LAN para a internet).' },
  PORT_FWD: { label: 'Redirecionar porta (DNAT)', short: 'REDIRECIONAR', sem: 'inspect', help: 'Publica um serviço interno: porta que chega pela interface → IP:porta interno (já libera a passagem).' },
};
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('').slice(0, 10);
const blank = (kind: ManagedKind): ManagedRule => ({ id: newId(), kind, enabled: true, proto: kind === 'BLOCK_IN' || kind === 'BLOCK_FWD' ? 'any' : 'tcp',
  iif: kind === 'PORT_FWD' ? 'enp3s0' : null, oif: null, src: [], dst: [], dport: [], to_addr: null, to_port: null, description: '' });

export function describe(r: ManagedRule): string {
  const port = r.dport.length ? `${r.proto === 'tcp+udp' ? 'tcp/udp' : r.proto} ${r.dport.join(',')}` : r.proto !== 'any' ? r.proto : 'qualquer protocolo';
  const from = r.src.length ? ` de ${r.src.join(', ')}` : '';
  switch (r.kind) {
    case 'PORT_FWD': return `${port} chegando por ${r.iif}${from} → ${r.to_addr}${r.to_port ? `:${r.to_port}` : ''}`;
    case 'ALLOW_IN': case 'BLOCK_IN': return `${port}${r.iif ? ` entrando por ${r.iif}` : ''}${from}`;
    default: return `${port}${r.iif ? ` de ${r.iif}` : ''}${r.oif ? ` para ${r.oif}` : ''}${from}${r.dst.length ? ` até ${r.dst.join(', ')}` : ''}`;
  }
}
const same = (a: ManagedRule[], b: ManagedRule[]) => JSON.stringify(a) === JSON.stringify(b);

export function ManagedRules() {
  const st = useManaged();
  const pendingAny = st.data?.pending ?? null;
  const pending = pendingAny && pendingAny.domain !== 'routes' ? pendingAny : null;
  const active = pending ? pending.rules : st.data?.active.rules;      // em vigor no kernel agora (pendente conta)
  const key = pending?.tx ?? st.data?.active.tx ?? 'none';
  const [draft, setDraft] = useState<ManagedRule[] | null>(null);
  const [edit, setEdit] = useState<ManagedRule | null>(null);
  const [review, setReview] = useState(false);
  useEffect(() => { if (active) setDraft(active); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [key, !!active]);
  if (st.isLoading || (!st.error && draft === null)) return <div className="space-y-2"><Shimmer className="h-20" /><Shimmer className="h-40" /></div>;
  if (st.error) return <ErrorState error={st.error} what="ler as regras do painel" onRetry={() => void st.refetch()} />;
  const rules = draft ?? [];
  const dirty = !same(rules, active ?? []);
  const put = (r: ManagedRule) => setDraft((d) => { const l = d ?? []; const i = l.findIndex((x) => x.id === r.id); return i < 0 ? [...l, r] : l.map((x) => (x.id === r.id ? r : x)); });
  const move = (i: number, by: number) => setDraft((d) => { const l = [...(d ?? [])]; const j = i + by; if (j < 0 || j >= l.length) return l; [l[i], l[j]] = [l[j], l[i]]; return l; });
  const hooksOk = Object.values(st.data?.hooks ?? {}).filter(Boolean).every((h) => h?.present);
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-md px-3 py-2 text-[12px]" style={{ background: 'var(--allow-bg)' }}>
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-allow" />
        <span className="text-fg">
          <b>Escrita no firewall de produção ligada</b> (autorizada em 02/12/2026). Estas regras ficam em chains próprias do painel
          (<span className="font-mono">fwc_input</span>, <span className="font-mono">fwc_forward</span>, tabela <span className="font-mono">fwcontrol</span>) — as regras dos scripts da InfraMais, do Tailscale e das VPNs não são tocadas.
          Cada aplicação é atômica e <b>volta sozinha em {st.data?.confirm_s ?? 120} s</b> se você não confirmar. São reaplicadas automaticamente quando os scripts recriam as tabelas.
        </span>
      </div>

      <Panel title="Regras do painel" icon={ShieldCheck} right={
        <div className="flex items-center gap-2">
          {dirty && <SemBadge sem="candidate">rascunho não aplicado</SemBadge>}
          {active && active.length > 0 && !hooksOk && <Tip content="As chains do painel não estão ligadas agora (os scripts podem ter recriado as tabelas). A guarda reaplica em até 1 minuto."><span><SemBadge sem="alert">reaplicando</SemBadge></span></Tip>}
          <AddMenu onPick={(k) => setEdit(blank(k))} disabled={!!pendingAny} />
        </div>}>
        {rules.length === 0 ? (
          <EmptyNote title="Nenhuma regra do painel ainda" why="As regras atuais do firewall continuam vindo dos scripts (veja a aba Rules). Use “Nova regra” para liberar, bloquear ou redirecionar uma porta." />
        ) : (
          <ol className="m-0 list-none space-y-1.5 p-0" data-testid="managed-list">
            {rules.map((r, i) => {
              const k = KIND[r.kind];
              const isNew = !(active ?? []).some((a) => a.id === r.id);
              const changed = !isNew && !same([r], [(active ?? []).find((a) => a.id === r.id)!]);
              return (
                <li key={r.id} className={cn('flex flex-wrap items-center gap-2 rounded-lg border bg-surface-1 px-3 py-2', isNew || changed ? 'border-[var(--candidate)]' : 'border-border', !r.enabled && 'opacity-60')}>
                  <span className="w-5 text-right font-mono text-[11px] text-fg-tertiary">{i + 1}</span>
                  <SemBadge sem={k.sem}>{k.short}</SemBadge>
                  <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-fg">{describe(r)}</span>
                  {r.description && <span className="truncate text-[12px] text-fg-secondary">{r.description}</span>}
                  {isNew && <SemBadge sem="candidate">nova</SemBadge>}
                  {changed && <SemBadge sem="candidate">alterada</SemBadge>}
                  {!r.enabled && <SemBadge sem="unknown">desativada</SemBadge>}
                  <span className="flex items-center gap-0.5">
                    <IconBtn label="Subir" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="size-3.5" /></IconBtn>
                    <IconBtn label="Descer" onClick={() => move(i, 1)} disabled={i === rules.length - 1}><ArrowDown className="size-3.5" /></IconBtn>
                    <IconBtn label="Editar" onClick={() => setEdit(r)}><Pencil className="size-3.5" /></IconBtn>
                    <IconBtn label="Remover" onClick={() => setDraft(rules.filter((x) => x.id !== r.id))}><Trash2 className="size-3.5" /></IconBtn>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" disabled={!dirty || !!pendingAny} onClick={() => setReview(true)}
            className="flex h-9 items-center gap-1.5 rounded-md bg-accent px-4 text-[13px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40">
            <Eye className="size-4" />Revisar e aplicar
          </button>
          {dirty && <button type="button" onClick={() => setDraft(active ?? [])} className="h-9 rounded-md px-3 text-[12.5px] text-fg-secondary hover:text-fg">Descartar rascunho</button>}
          {pendingAny && <span className="text-[12px] text-alert">Há uma alteração aguardando confirmação (barra no topo).</span>}
          <span className="text-[11.5px] text-fg-tertiary">Ordem importa: a primeira regra que casar decide (dentro das regras do painel).</span>
        </div>
      </Panel>

      <HistoryPanel />
      {edit && <RuleDialog rule={edit} onClose={() => setEdit(null)} onSave={(r) => { put(r); setEdit(null); }} />}
      {review && <ReviewDialog rules={rules} onClose={() => setReview(false)} onApplied={() => { setReview(false); setDraft(null); }} />}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)] hover:text-fg disabled:opacity-30">{children}</button>;
}

function AddMenu({ onPick, disabled }: { onPick: (k: ManagedKind) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" disabled={disabled} onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="flex h-8 items-center gap-1.5 rounded-md bg-surface-2 px-3 text-[12.5px] font-medium text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:bg-[var(--hover)] disabled:opacity-40"><Plus className="size-3.5" />Nova regra</button>
      {open && (
        <ul className="absolute right-0 z-20 mt-1 w-[340px] list-none rounded-lg border border-border bg-surface-1 p-1 shadow-[var(--shadow-float)]">
          {(Object.keys(KIND) as ManagedKind[]).map((k) => (
            <li key={k}><button type="button" onClick={() => { setOpen(false); onPick(k); }} className="w-full rounded-md px-2.5 py-2 text-left hover:bg-[var(--hover)]">
              <div className="text-[12.5px] font-medium text-fg">{KIND[k].label}</div><div className="text-[11.5px] text-fg-tertiary">{KIND[k].help}</div>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

const field = 'h-8 w-full rounded-md bg-surface-2 px-2 font-mono text-[12.5px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]';
function F({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-[11.5px] font-medium text-fg-secondary">{label}</span>{children}{hint && <span className="mt-0.5 block text-[11px] text-fg-tertiary">{hint}</span>}</label>;
}
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

function RuleDialog({ rule, onClose, onSave }: { rule: ManagedRule; onClose: () => void; onSave: (r: ManagedRule) => void }) {
  const ifs = useInterfaces();
  const names = useMemo(() => (ifs.data?.items ?? []).map((i) => i.name).filter((n) => n !== 'lo').sort(), [ifs.data]);
  const [r, setR] = useState(rule);
  const [src, setSrc] = useState(rule.src.join(', '));
  const [dst, setDst] = useState(rule.dst.join(', '));
  const [dport, setDport] = useState(rule.dport.join(','));
  const fwd = r.kind === 'ALLOW_FWD' || r.kind === 'BLOCK_FWD';
  const pf = r.kind === 'PORT_FWD';
  const out: ManagedRule = { ...r, src: list(src), dst: fwd ? list(dst) : [], dport: list(dport) };
  const plan = useManagedPlan();
  useEffect(() => {
    const t = setTimeout(() => plan.mutate([out]), 350);       // validação no servidor (mesmas regras da aplicação)
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(out)]);
  const err = plan.error ? String((plan.error as Error).message ?? plan.error).replace(/^.*?regra 1: /, '') : null;
  const ifSel = (v: string | null, set: (x: string | null) => void, any = 'qualquer') => (
    <select className={field} value={v ?? ''} onChange={(e) => set(e.target.value || null)}>
      <option value="">{any}</option>{names.map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/50" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-[8vh] z-[61] w-[min(560px,94vw)] -translate-x-1/2 rounded-xl border border-border bg-surface-1 p-4 shadow-[var(--shadow-float)] outline-none">
          <div className="mb-3 flex items-center gap-2"><SemBadge sem={KIND[r.kind].sem}>{KIND[r.kind].short}</SemBadge><Dialog.Title className="m-0 text-[14px] font-semibold text-fg-strong">{KIND[r.kind].label}</Dialog.Title><span className="flex-1" /><Dialog.Close aria-label="Fechar" className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)]"><X className="size-4" /></Dialog.Close></div>
          <p className="m-0 mb-3 text-[12px] text-fg-secondary">{KIND[r.kind].help}</p>
          <div className="grid grid-cols-2 gap-3">
            <F label={pf ? 'Interface de entrada (obrigatória)' : 'Interface de entrada'}>{ifSel(r.iif, (x) => setR({ ...r, iif: x }))}</F>
            {fwd ? <F label="Interface de saída">{ifSel(r.oif, (x) => setR({ ...r, oif: x }))}</F> : <span />}
            <F label="Protocolo">
              <select className={field} value={r.proto} onChange={(e) => setR({ ...r, proto: e.target.value as ManagedRule['proto'] })}>
                <option value="tcp">TCP</option><option value="udp">UDP</option><option value="tcp+udp">TCP e UDP</option>{!pf && <option value="any">qualquer</option>}
              </select>
            </F>
            <F label={pf ? 'Porta de entrada' : 'Porta(s) de destino'} hint="80 · 80,443 · 8000-8010"><input className={field} value={dport} onChange={(e) => setDport(e.target.value)} placeholder={r.proto === 'any' ? '(escolha o protocolo)' : 'ex.: 443'} /></F>
            <F label="Origem (opcional)" hint="IP ou rede, separados por vírgula — vazio = qualquer"><input className={field} value={src} onChange={(e) => setSrc(e.target.value)} placeholder="ex.: 203.0.113.0/24" /></F>
            {fwd && <F label="Destino (opcional)"><input className={field} value={dst} onChange={(e) => setDst(e.target.value)} placeholder="ex.: 172.16.0.10" /></F>}
            {pf && <F label="IP interno (destino)"><input className={field} value={r.to_addr ?? ''} onChange={(e) => setR({ ...r, to_addr: e.target.value.trim() || null })} placeholder="ex.: 172.16.0.18" /></F>}
            {pf && <F label="Porta interna (opcional)" hint="vazio = mesma porta"><input className={field} value={r.to_port ?? ''} onChange={(e) => setR({ ...r, to_port: e.target.value.trim() || null })} /></F>}
            <div className="col-span-2"><F label="Descrição"><input className={cn(field, 'font-sans')} maxLength={80} value={r.description} onChange={(e) => setR({ ...r, description: e.target.value.replace(/["\\]/g, '') })} placeholder="ex.: acesso do cliente X ao ERP" /></F></div>
            <label className="col-span-2 flex items-center gap-2 text-[12.5px] text-fg"><input type="checkbox" checked={r.enabled} onChange={(e) => setR({ ...r, enabled: e.target.checked })} />Ativa</label>
          </div>
          <div className="mt-3 min-h-[40px] rounded-md bg-surface-2 px-3 py-2 font-mono text-[11.5px]" aria-live="polite">
            {err ? <span className="text-drop">{err}</span> : plan.data ? <span className="text-fg-secondary">{plan.data.script.split('\n').filter((l) => l.includes('fwc:m:')).map((l) => <div key={l} className="truncate">{l.replace(/^add rule /, '')}</div>)}</span> : <span className="text-fg-tertiary">validando…</span>}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="h-8 rounded-md px-3 text-[12.5px] text-fg-secondary hover:text-fg">Cancelar</button>
            <button type="button" disabled={!!err || !plan.data} onClick={() => onSave(plan.data!.rules[0])} className="h-8 rounded-md bg-accent px-4 text-[12.5px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40">Salvar no rascunho</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ReviewDialog({ rules, onClose, onApplied }: { rules: ManagedRule[]; onClose: () => void; onApplied: () => void }) {
  const plan = useManagedPlan();
  const apply = useManagedApply();
  const [reason, setReason] = useState('');
  const [showNft, setShowNft] = useState(false);
  useEffect(() => { plan.mutate(rules); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const p: ManagedPlan | undefined = plan.data;
  const label = { ADD: 'adicionar', REMOVE: 'remover', CHANGE: 'alterar', REORDER: 'reordenar' } as const;
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/50" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-[6vh] z-[61] max-h-[88vh] w-[min(720px,94vw)] -translate-x-1/2 overflow-y-auto rounded-xl border border-border bg-surface-1 p-4 shadow-[var(--shadow-float)] outline-none">
          <div className="mb-2 flex items-center gap-2"><Dialog.Title className="m-0 text-[15px] font-semibold text-fg-strong">Aplicar no firewall de produção</Dialog.Title><span className="flex-1" /><Dialog.Close aria-label="Fechar" className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)]"><X className="size-4" /></Dialog.Close></div>
          {plan.isPending && <Shimmer className="h-24" />}
          {plan.error && <p className="text-[12.5px] text-drop">{String((plan.error as Error).message)}</p>}
          {p && (
            <div className="space-y-3">
              <ul className="m-0 list-none space-y-1 p-0" data-testid="plan-changes">
                {p.changes.map((c, i) => (
                  <li key={i} className="flex items-center gap-2 text-[12.5px]">
                    <SemBadge sem={c.op === 'REMOVE' ? 'drop' : c.op === 'ADD' ? 'allow' : 'candidate'}>{label[c.op]}</SemBadge>
                    {c.rule ? <span className="font-mono text-fg">{KIND[c.rule.kind].short} · {describe(c.rule)}</span> : <span className="text-fg-secondary">ordem das regras do painel</span>}
                  </li>
                ))}
              </ul>
              {p.warnings.map((w) => <div key={w} className="flex items-start gap-2 rounded-md px-3 py-2 text-[12px]" style={{ background: 'var(--alert-bg)' }}><AlertTriangle className="mt-0.5 size-4 shrink-0 text-alert" /><span>{w}</span></div>)}
              <div className="rounded-md bg-surface-2 px-3 py-2 text-[12px] text-fg-secondary">
                Como funciona: validação → transação única no nftables → <b>barra no topo com contagem de 2 minutos</b>. Teste o que precisa (acesso, VPN, serviço publicado) e clique em <b>Confirmar</b>. Se não confirmar — ou se perder o acesso — <b>tudo volta sozinho</b>.
              </div>
              <button type="button" onClick={() => setShowNft((v) => !v)} className="text-[12px] text-info">{showNft ? 'ocultar' : 'ver'} o comando nft exato</button>
              {showNft && <pre className="m-0 max-h-[260px] overflow-auto rounded-md bg-surface-2 p-2 font-mono text-[11px] text-fg-secondary">{p.script}</pre>}
              <F label="Motivo (vai para a auditoria)"><input className={cn(field, 'font-sans')} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ex.: liberar acesso do fornecedor ao ERP" /></F>
              {apply.error && <p className="m-0 text-[12.5px] text-drop">{String((apply.error as Error).message)}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={onClose} className="h-9 rounded-md px-3 text-[12.5px] text-fg-secondary hover:text-fg">Cancelar</button>
                <button type="button" disabled={apply.isPending || reason.trim().length < 3}
                  onClick={() => apply.mutate({ rules: p.rules, reason: reason.trim() }, { onSuccess: onApplied })}
                  className="flex h-9 items-center gap-1.5 rounded-md bg-alert px-4 text-[13px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40">
                  <CheckCircle2 className="size-4" />{apply.isPending ? 'Aplicando…' : 'Aplicar (volta sozinho em 2 min sem confirmação)'}
                </button>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function HistoryPanel() {
  const h = useManagedHistory();
  const ev = h.data?.events ?? [];
  const txt: Record<string, string> = { apply: 'aplicou', confirm: 'confirmou', rollback: 'desfez', reapply: 'reaplicou (scripts recriaram as tabelas)' };
  return (
    <Panel title="Histórico de aplicações" icon={History}>
      {ev.length === 0 ? <p className="m-0 text-[12px] text-fg-tertiary">Nenhuma aplicação ainda.</p> : (
        <ul className="m-0 list-none space-y-1 p-0 text-[12px]">
          {ev.slice(0, 20).map((e, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-2">
              <span className="font-mono text-fg-tertiary">{new Date(e.ts * 1000).toLocaleString('pt-BR')}</span>
              <SemBadge sem={e.result === 'COMMITTED' ? 'allow' : e.result === 'RESTORED' ? 'alert' : /FAIL/.test(e.result ?? '') ? 'drop' : 'info'}>{e.result ?? e.op}</SemBadge>
              <span className="text-fg">{e.by === 'watchdog' ? 'desfeito automaticamente (sem confirmação)' : `${e.by ?? 'sistema'} ${txt[e.op] ?? e.op}`}</span>
              {e.changes != null && <span className="text-fg-tertiary">{e.changes} mudança(s)</span>}
              {e.reason && <span className="text-fg-secondary">· {e.reason}</span>}
              {e.error && <span className="text-drop">· {e.error}</span>}
              {e.tx && <span className="font-mono text-[11px] text-fg-tertiary">tx {e.tx}</span>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
