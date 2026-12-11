/*
 * Exceções de DNS por origem (owner 2026-12-11). Uma máquina recebe uma view própria = cópia da view de bloqueio que
 * ela já recebe + liberação SÓ dos nomes listados. As views originais nunca são editadas; a lista geral (malware) não
 * pode ser liberada por aqui. Toda mudança volta sozinha em 2 min se não for confirmada (barra global).
 */
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, CheckCircle2, LockOpen, Pencil, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { useDnsApply, useDnsExceptions, useDnsPlan, useDnsRecent, useManaged } from '../../api/observed';
import type { DnsDoc, DnsException } from '../../api/types';
import { ErrorState } from '../../design-system';
import { EmptyNote, PageShell, Panel } from '../../ui/page';
import { cn, SemBadge, Shimmer } from '../../ui/primitives';

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const LABEL = /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/;
export const normDomain = (v: string) => v.trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '');
export const validDomain = (d: string) => d.length <= 253 && d.split('.').length >= 2 && d.split('.').every((l) => LABEL.test(l)) && !/^\d+$/.test(d.split('.').pop()!);
export const parseDomains = (text: string) => [...new Set(text.split(/[\s,;]+/).map(normDomain).filter(Boolean))];
export function makeId(name: string, taken: string[]) {
  const base = name.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 12) || 'exc';
  let id = base.length >= 2 ? base : `${base}x`;
  for (let i = 2; taken.includes(id); i++) id = `${base.slice(0, 12)}${i}`;
  return id;
}

const field = 'h-8 w-full rounded-md bg-surface-2 px-2 font-mono text-[12.5px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]';

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/50" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-[6vh] z-[61] max-h-[88vh] w-[min(720px,94vw)] -translate-x-1/2 overflow-y-auto rounded-xl border border-border bg-surface-1 p-4 shadow-[var(--shadow-float)] outline-none">
          <div className="mb-3 flex items-center gap-2"><Dialog.Title className="m-0 text-[15px] font-semibold text-fg-strong">{title}</Dialog.Title><span className="flex-1" /><Dialog.Close aria-label="Fechar" className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)]"><X className="size-4" /></Dialog.Close></div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const Note = ({ tone, children }: { tone: 'alert' | 'allow' | 'drop'; children: React.ReactNode }) => (
  <div className="flex items-start gap-2 rounded-md px-3 py-2 text-[12px]" style={{ background: `var(--${tone}-bg)` }}>
    {tone === 'allow' ? <ShieldCheck className="mt-0.5 size-4 shrink-0 text-allow" /> : <AlertTriangle className={cn('mt-0.5 size-4 shrink-0', tone === 'drop' ? 'text-drop' : 'text-alert')} />}
    <span className="text-fg">{children}</span>
  </div>
);

export default function DnsExceptionsPage() {
  const q = useDnsExceptions();
  const managed = useManaged();
  const { can } = useAuth();
  const pending = managed.data?.pending;
  const [edit, setEdit] = useState<DnsException | 'new' | null>(null);
  const [review, setReview] = useState<{ doc: DnsDoc; title: string } | null>(null);
  const d = q.data;
  const doc = d?.active.doc;
  const busy = !!pending;
  const canApply = can('policy.apply');
  return (
    <PageShell icon={LockOpen} title="Exceções de DNS" subtitle="Libera nomes bloqueados pelo DNS da rede para UMA máquina específica — o bloqueio continua valendo para as demais."
      right={<button type="button" disabled={!d || busy || !canApply} title={!canApply ? 'requer permissão policy.apply' : busy ? 'há uma alteração aguardando confirmação' : undefined} onClick={() => setEdit('new')}
        className="flex h-9 items-center gap-1.5 rounded-md bg-accent px-4 text-[13px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40"><Plus className="size-4" />Nova exceção</button>}>
      {q.isLoading && <Shimmer className="h-40" />}
      {q.error && <ErrorState error={q.error} what="ler as exceções de DNS" onRetry={() => void q.refetch()} />}
      {d && doc && (
        <div className="space-y-3">
          <Note tone="allow">A máquina listada continua com <b>os mesmos bloqueios</b> do grupo dela; só os nomes liberados (e seus subdomínios) passam a resolver.
            A lista geral de bloqueio (malware) não pode ser liberada aqui. O DNS recarrega <b>sem perder o cache</b> e, se você não confirmar, a mudança é desfeita sozinha em {Math.round(d.confirm_s / 60)} min.</Note>
          {d.drift && <Note tone="alert"><b>Atenção:</b> {d.drift} (<span className="font-mono">{d.file}</span>). A próxima aplicação pelo painel substitui o arquivo pelo que está listado abaixo.</Note>}
          {d.error && <Note tone="drop">Não consegui ler a configuração do DNS: {d.error}</Note>}

          <Panel title="Máquinas com exceção" icon={LockOpen}>
            {doc.exceptions.length === 0 ? <EmptyNote title="Nenhuma exceção" why="Todas as máquinas seguem exatamente o bloqueio do grupo delas." next="Use “Nova exceção” para liberar um nome para uma máquina." /> : (
              <ul className="m-0 list-none space-y-2 p-0">
                {doc.exceptions.map((e) => (
                  <li key={e.id} data-testid={`dnsexc-${e.id}`} className="rounded-lg border border-border bg-surface-1 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-fg-strong">{e.name}</span>
                      <span className="font-mono text-[12.5px] text-fg-secondary">{e.src}</span>
                      <span className="flex-1" />
                      <button type="button" aria-label={`Editar ${e.name}`} disabled={busy || !canApply} onClick={() => setEdit(e)} className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)] disabled:opacity-30"><Pencil className="size-3.5" /></button>
                      <button type="button" aria-label={`Remover ${e.name}`} disabled={busy || !canApply} onClick={() => setReview({ title: `Remover exceção de ${e.name} (${e.src})`, doc: { exceptions: doc.exceptions.filter((x) => x.id !== e.id) } })} className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)] disabled:opacity-30"><Trash2 className="size-3.5" /></button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">{e.domains.map((n) => <SemBadge key={n} sem="allow" className="font-mono">{n}</SemBadge>)}</div>
                  </li>
                ))}
              </ul>
            )}
            {d.active.by && <p className="m-0 mt-2 text-[11px] text-fg-tertiary">Última alteração confirmada por {d.active.confirmed_by ?? d.active.by}{d.active.confirmed_at ? ` em ${new Date(d.active.confirmed_at * 1000).toLocaleString('pt-BR')}` : ''}.</p>}
          </Panel>

          <Panel title="Bloqueios por grupo de máquinas (somente leitura)" icon={ShieldCheck}>
            {d.views.length === 0 ? <EmptyNote title="Nenhum bloqueio por grupo" why="O DNS não tem views de bloqueio por faixa de IP — não há o que liberar por máquina." /> : (
              <ul className="m-0 list-none space-y-1 p-0">
                {d.views.map((v) => (
                  <li key={v.net + v.view} className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-1 px-3 py-1.5 text-[12.5px]">
                    <span className="font-mono text-fg">{v.net}</span><span className="text-fg-tertiary">→ grupo “{v.view}”:</span>
                    {v.blocked.map((z) => <SemBadge key={z} sem="drop" className="font-mono">{z}</SemBadge>)}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
      {edit && doc && <ExceptionDialog initial={edit === 'new' ? null : edit} doc={doc} onClose={() => setEdit(null)}
        onSave={(e, title) => { setEdit(null); setReview({ title, doc: { exceptions: edit === 'new' ? [...doc.exceptions, e] : doc.exceptions.map((x) => (x.id === e.id ? e : x)) } }); }} />}
      {review && <DnsReview {...review} onClose={() => setReview(null)} />}
    </PageShell>
  );
}

function ExceptionDialog({ initial, doc, onClose, onSave }: { initial: DnsException | null; doc: DnsDoc; onClose: () => void; onSave: (e: DnsException, title: string) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [src, setSrc] = useState(initial?.src ?? '');
  const [text, setText] = useState((initial?.domains ?? []).join('\n'));
  const ipOk = IPV4.test(src.trim());
  const recent = useDnsRecent(ipOk ? src.trim() : null);
  const domains = useMemo(() => parseDomains(text), [text]);
  const bad = domains.filter((x) => !validDomain(x));
  const dup = ipOk && doc.exceptions.some((x) => x.src === src.trim() && x.id !== initial?.id);
  const ok = name.trim().length > 0 && ipOk && !dup && domains.length > 0 && domains.length <= 20 && bad.length === 0;
  const add = (n: string) => setText((t) => (parseDomains(t).includes(n) ? t : `${t.trim()}${t.trim() ? '\n' : ''}${n}`));
  const r = recent.data;
  return (
    <Modal title={initial ? `Editar exceção — ${initial.name}` : 'Nova exceção de DNS'} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3 text-[11.5px] text-fg-secondary">
        <label>Máquina (descrição)<input className={cn(field, 'font-sans')} maxLength={60} value={name} onChange={(e) => setName(e.target.value.replace(/["\\#]/g, ''))} placeholder="ex.: Helena — WhatsApp Cloud API" /></label>
        <label>IP da máquina<input className={field} value={src} onChange={(e) => setSrc(e.target.value.trim())} placeholder="ex.: 172.16.1.204" /></label>
        <label className="col-span-2">Nomes a liberar (um por linha; subdomínios inclusos)
          <textarea className={cn(field, 'h-28 resize-y py-1.5')} value={text} onChange={(e) => setText(e.target.value)} placeholder={'graph.facebook.com\nstar.c10r.facebook.com'} />
        </label>
      </div>
      {dup && <p className="m-0 mt-1 text-[12px] text-drop">Essa máquina já tem uma exceção — edite a existente.</p>}
      {bad.length > 0 && <p className="m-0 mt-1 text-[12px] text-drop">Nome inválido: {bad.join(', ')}</p>}
      {domains.length > 20 && <p className="m-0 mt-1 text-[12px] text-drop">No máximo 20 nomes por máquina.</p>}
      <p className="m-0 mt-1 text-[11.5px] text-fg-tertiary">Dica: inclua também o nome final para onde ele aponta (CNAME), se estiver no mesmo domínio bloqueado — ex.: graph.facebook.com → star.c10r.facebook.com.</p>

      {ipOk && (
        <div className="mt-3 rounded-md border border-border p-2">
          <div className="mb-1 text-[11.5px] font-medium text-fg-secondary">Bloqueados recentemente para {src.trim()} <span className="font-normal text-fg-tertiary">(log do DNS{r?.from ? `, ${r.from} → ${r.to}` : ''})</span></div>
          {recent.isLoading && <Shimmer className="h-10" />}
          {recent.error && <p className="m-0 text-[12px] text-drop">{String((recent.error as Error).message)}</p>}
          {r && r.queries === 0 && r.blocked.length === 0 && <Note tone="alert">Nenhuma consulta desta máquina no log recente. Se ela usa outro DNS (ex.: o servidor AD), a consulta chega aqui com o IP desse servidor e a exceção não terá efeito.</Note>}
          {r && r.blocked.length > 0 && (
            <ul className="m-0 flex max-h-40 list-none flex-wrap gap-1.5 overflow-y-auto p-0">
              {r.blocked.map((b) => {
                const has = domains.includes(b.name);
                return <li key={b.name}><button type="button" disabled={has} onClick={() => add(b.name)} title={`bloqueado por ${b.zone} (${b.type}); última ${b.last}`}
                  className="flex h-7 items-center gap-1 rounded-md bg-surface-2 px-2 font-mono text-[11.5px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:bg-[var(--hover)] disabled:opacity-40">
                  {has ? <CheckCircle2 className="size-3 text-allow" /> : <Plus className="size-3" />}{b.name}<span className="text-fg-tertiary">×{b.count}</span></button></li>;
              })}
            </ul>
          )}
          {r && r.queries > 0 && r.blocked.length === 0 && <p className="m-0 text-[12px] text-fg-tertiary">{r.queries} consulta(s) desta máquina no log, nenhuma bloqueada.</p>}
        </div>
      )}
      <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={onClose} className="h-8 px-3 text-[12.5px] text-fg-secondary">Cancelar</button>
        <button type="button" disabled={!ok} onClick={() => onSave({ id: initial?.id ?? makeId(name, doc.exceptions.map((x) => x.id)), name: name.trim(), src: src.trim(), domains },
          initial ? `Alterar exceção de ${name.trim()} (${src.trim()})` : `Liberar ${domains.length} nome(s) para ${name.trim()} (${src.trim()})`)}
          className="h-8 rounded-md bg-accent px-4 text-[12.5px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40">Revisar</button></div>
    </Modal>
  );
}

function DnsReview({ title, doc, onClose }: { title: string; doc: DnsDoc; onClose: () => void }) {
  const plan = useDnsPlan();
  const apply = useDnsApply();
  const [reason, setReason] = useState('');
  useEffect(() => { plan.mutate(doc); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const p = plan.data;
  return (
    <Modal title={title} onClose={onClose}>
      {plan.isPending && <Shimmer className="h-20" />}
      {plan.error && <p className="m-0 text-[12.5px] text-drop" data-testid="dns-plan-error">{String((plan.error as Error).message)}</p>}
      {p && (
        <div className="space-y-3">
          <ul className="m-0 list-none space-y-1 p-0 text-[12.5px]" data-testid="dns-changes">
            {p.changes.map((c, i) => <li key={i} className="flex flex-wrap gap-2"><SemBadge sem={c.op === 'REMOVE' ? 'drop' : c.op === 'ADD' ? 'allow' : 'candidate'}>{c.op === 'ADD' ? 'adicionar' : c.op === 'REMOVE' ? 'remover' : 'alterar'}</SemBadge>
              <span className="font-mono text-fg">{c.item.name} ({c.item.src}): {c.item.domains.join(', ')}</span></li>)}
            {p.changes.length === 0 && <li className="text-fg-secondary">Nenhuma mudança em relação ao que está aplicado.</li>}
          </ul>
          {p.warnings.map((w) => <Note key={w} tone="alert">{w}</Note>)}
          <details><summary className="cursor-pointer text-[11.5px] text-fg-secondary">Arquivo exato que será gravado no DNS</summary>
            <pre className="m-0 mt-1 max-h-[240px] overflow-auto rounded-md bg-surface-2 p-2 font-mono text-[11px] text-fg-secondary">{p.script}</pre></details>
          <label className="block text-[11.5px] text-fg-secondary">Motivo (auditoria)<input className={cn(field, 'font-sans')} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ex.: pedido do suporte — WhatsApp Cloud API" /></label>
          {apply.error && <p className="m-0 text-[12.5px] text-drop">{String((apply.error as Error).message)}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="h-9 px-3 text-[12.5px] text-fg-secondary">Cancelar</button>
            <button type="button" disabled={apply.isPending || p.changes.length === 0 || reason.trim().length < 3} onClick={() => apply.mutate({ doc: p.doc, reason: reason.trim() }, { onSuccess: onClose })}
              className="flex h-9 items-center gap-1.5 rounded-md bg-alert px-4 text-[13px] font-semibold text-[var(--fg-on-accent)] disabled:opacity-40"><CheckCircle2 className="size-4" />{apply.isPending ? 'Aplicando…' : 'Aplicar (volta sozinho em 2 min sem confirmação)'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
