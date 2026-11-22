/* Configuração da conexão com o Active Directory (painel): campos não secretos, senha SOMENTE ESCRITA, teste de conexão. */
import { CheckCircle2, KeyRound, PlugZap, Save, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useLdapConfig, useLdapSaveConfig, useLdapSavePassword, useLdapTest } from '../../api/observed';
import type { LdapConfig } from '../../api/types';
import { ErrorState } from '../../design-system';
import { cn, SemBadge, Shimmer, type Sem } from '../../ui/primitives';
import { Panel } from '../../ui/page';

export const LDAP_STATE: Record<string, { sem: Sem; text: string }> = {
  OK: { sem: 'allow', text: 'conexão OK' }, NO_CREDENTIAL_FILE: { sem: 'alert', text: 'arquivo de senha da conta de consulta não existe' },
  LDAP_AUTH_FAILED: { sem: 'drop', text: 'o AD recusou a conta de consulta' }, LDAP_UNREACHABLE: { sem: 'drop', text: 'AD inacessível (rede/timeout)' },
  TLS_ERROR: { sem: 'drop', text: 'erro TLS (certificado do DC/CA)' }, LDAP_HELPER_UNAVAILABLE: { sem: 'drop', text: 'helper LDAP indisponível' },
  NOT_OBSERVED: { sem: 'unknown', text: 'ainda não consultado' },
};
export const ldapState = (s: string) => LDAP_STATE[s] ?? { sem: 'drop' as Sem, text: s };

const FIELDS: { k: keyof LdapConfig; label: string; hint: string }[] = [
  { k: 'server', label: 'Servidor', hint: 'Somente ldaps:// (porta 636)' },
  { k: 'base', label: 'Base de busca', hint: 'DN base do domínio' },
  { k: 'group_dn', label: 'DN do grupo liberado', hint: 'Membros (inclusive aninhados) podem usar a VPN' },
  { k: 'bind_user', label: 'Usuário de consulta', hint: 'Conta SOMENTE LEITURA (UPN)' },
];

export function VpnAdConfig() {
  const q = useLdapConfig();
  const save = useLdapSaveConfig();
  const pw = useLdapSavePassword();
  const test = useLdapTest();
  const [form, setForm] = useState<LdapConfig | null>(null);
  const [secret, setSecret] = useState('');
  useEffect(() => { if (q.data && !form) setForm(q.data.config); }, [q.data, form]);
  if (q.isLoading || !form) return q.error ? <ErrorState error={q.error} what="ler a configuração do AD" /> : <Shimmer className="h-48" />;
  const d = q.data!;
  const dirty = JSON.stringify(form) !== JSON.stringify(d.config);
  const ts = test.data ? ldapState(test.data.state) : null;
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Panel title="Conexão com o Active Directory" icon={PlugZap}>
        <div className="space-y-2.5">
          {FIELDS.map((f) => (
            <label key={f.k} className="block">
              <span className="mb-1 flex items-center gap-2 text-[11.5px] font-medium text-fg-secondary">{f.label}<span className="font-normal text-fg-tertiary">{f.hint}</span></span>
              <input value={form[f.k]} onChange={(e) => setForm({ ...form, [f.k]: e.target.value })} spellCheck={false}
                className="h-8 w-full rounded-md bg-surface-2 px-2 font-mono text-[12px] text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]" />
            </label>
          ))}
          <div className="text-[11.5px]"><span className="text-fg-tertiary">CA do LDAPS (SHA-256): </span><span className="break-all font-mono text-fg">{d.ca_fingerprint_sha256 ?? 'N/A'}</span></div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" disabled={!dirty || save.isPending} onClick={() => save.mutate(form, { onSuccess: () => void q.refetch() })}
              className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[12.5px] font-medium text-[var(--fg-on-accent)] disabled:opacity-40"><Save className="size-3.5" />Salvar (pede senha + MFA)</button>
            {dirty && <button type="button" onClick={() => setForm(d.config)} className="h-8 rounded-md px-3 text-[12.5px] text-fg-secondary hover:bg-[var(--hover)]">Descartar</button>}
            {save.isSuccess && !dirty && <span className="flex items-center gap-1 text-[12px] text-allow"><CheckCircle2 className="size-3.5" />salvo</span>}
          </div>
          {save.error && <ErrorState error={save.error} what="salvar a configuração" />}
          <div className="flex items-start gap-2 rounded-md p-2 text-[11.5px]" style={{ background: 'var(--info-bg)' }}>
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-info" />
            <span className="text-fg">{d.scope_note}{d.panel_only_fields_diverge.length > 0 && <b className="text-alert"> Atenção: {d.panel_only_fields_diverge.join(', ')} difere(m) do que o login usa.</b>}</span>
          </div>
        </div>
      </Panel>
      <div className="space-y-3">
        <Panel title="Senha da conta de consulta" icon={KeyRound}>
          <p className="m-0 text-[12px] text-fg-secondary">{d.credential_present ? <>Definida em <span className="font-mono text-fg">{d.credential_set_at ?? '?'}</span>. O valor nunca é exibido.</> : 'Não definida.'}</p>
          <p className="m-0 mt-1 text-[11.5px] text-fg-tertiary">Troque a senha no AD primeiro (sessão do DC); depois atualize aqui. Antes de gravar, o firewall testa o bind com a senha nova; se falhar, a atual é mantida. Cada tentativa errada conta para o bloqueio do AD (10).</p>
          <div className="mt-2 flex gap-2">
            <input type="password" autoComplete="new-password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="nova senha" aria-label="Nova senha da conta de consulta"
              className="h-8 min-w-0 flex-1 rounded-md bg-surface-2 px-2 font-mono text-[12px] shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none" />
            <button type="button" disabled={!secret || pw.isPending} onClick={() => pw.mutate(secret, { onSettled: () => { setSecret(''); void q.refetch(); } })}
              className="h-8 shrink-0 rounded-md bg-accent px-3 text-[12.5px] font-medium text-[var(--fg-on-accent)] disabled:opacity-40">{pw.isPending ? 'Testando…' : 'Testar e gravar'}</button>
          </div>
          {pw.error && <div className="mt-2"><ErrorState error={pw.error} what="gravar a senha" /></div>}
          {pw.data?.ok && <p className="m-0 mt-2 flex items-center gap-1 text-[12px] text-allow"><CheckCircle2 className="size-3.5" />Bind OK; senha gravada.</p>}
        </Panel>
        <Panel title="Testar conexão" icon={PlugZap} right={<button type="button" disabled={test.isPending} onClick={() => test.mutate()} className="h-7 rounded-md px-2.5 text-[12px] text-info shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:bg-[var(--hover)] disabled:opacity-50">{test.isPending ? 'Testando…' : 'Testar agora'}</button>}>
          {!test.data && !test.error && <p className="m-0 text-[12px] text-fg-tertiary">Consulta os membros do grupo com a configuração atual e verifica o certificado do DC.</p>}
          {test.error && <ErrorState error={test.error} what="testar" />}
          {test.data && ts && (
            <motion.dl initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="m-0 grid grid-cols-[140px_minmax(0,1fr)] gap-y-1.5 text-[12px]">
              <dt className="text-fg-tertiary">Estado</dt><dd className="m-0"><SemBadge sem={ts.sem}>{test.data.state}</SemBadge> <span className="text-fg-secondary">{ts.text}{test.data.ad_code ? ` · data ${test.data.ad_code} (${test.data.ad_reason})` : ''}</span></dd>
              <dt className="text-fg-tertiary">Tempo</dt><dd className="m-0 font-mono">{test.data.ms != null ? `${test.data.ms} ms` : 'N/A'}</dd>
              <dt className="text-fg-tertiary">Membros</dt><dd className="m-0 font-mono">{test.data.members ?? 'N/A'}</dd>
              <dt className="text-fg-tertiary">Certificado do DC</dt><dd className={cn('m-0 font-mono', test.data.dc_certificate?.error && 'text-drop')}>
                {test.data.dc_certificate?.error ? test.data.dc_certificate.error : `${test.data.dc_certificate?.subject ?? '?'} · até ${test.data.dc_certificate?.not_after ?? '?'} (${test.data.dc_certificate?.days_left ?? '?'} dias)`}</dd>
            </motion.dl>
          )}
        </Panel>
      </div>
    </div>
  );
}
