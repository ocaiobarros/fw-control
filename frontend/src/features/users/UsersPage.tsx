import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRoles, useUsers } from '../../api/system';
import type { Roles, User } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Users as UsersIcon } from 'lucide-react';
import { Kpis, PageShell } from '../../ui/page';
import { Badge, Button, DataTable, Drawer, Input, MultiSelect, QueryView, StatusBadge, useToast } from '../../design-system';
import { api, isApiError } from '../../lib/api';
import { when } from '../../lib/format';
import { newUserSchema, passwordSchema, type NewUserForm } from '../../schemas/users';

export default function UsersPage() {
  const users = useUsers();
  const roles = useRoles();
  const { can, user: me } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [sel, setSel] = useState<User | null>(null);
  const writable = can('users.write');
  const myLevel = Math.max(0, ...(me?.roles ?? []).map((r) => roles.data?.levels[r] ?? 0));
  const grantable = (roles.data?.order ?? []).filter((r) => (roles.data?.levels[r] ?? 999) < myLevel);
  const act = async (label: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
      toast.push('ok', label);
      void qc.invalidateQueries({ queryKey: ['users'] });
      return true;
    } catch (e) {
      toast.push('crit', `${label}: falhou`, isApiError(e) ? `${e.code} — ${e.detail || e.title}` : String(e));
      return false;
    }
  };
  return (
    <PageShell icon={UsersIcon} title="Usuários" subtitle="Você só gerencia usuários de nível inferior ao seu e nunca concede o que não possui. O último SUPER_ADMIN e a conta break-glass são protegidos."
      right={<Button variant="primary" onClick={() => setCreating(true)} disabled={!writable} disabledReason="Requer users.write">+ Usuário</Button>}>
      {users.data && (
        <Kpis items={[
          { label: 'Usuários', value: users.data.items.length },
          { label: 'Ativos', value: users.data.items.filter((u) => !u.disabled).length, sem: 'allow' },
          { label: 'Sem MFA', value: users.data.items.filter((u) => !u.mfa_enrolled && !u.disabled).length, sem: users.data.items.some((u) => !u.mfa_enrolled && !u.disabled) ? 'alert' : 'allow' },
          { label: 'Troca de senha pendente', value: users.data.items.filter((u) => u.must_change_password && !u.disabled).length },
          { label: 'Suspensos', value: users.data.items.filter((u) => u.disabled).length },
          { label: 'Break-glass', value: users.data.items.filter((u) => u.break_glass).length, sem: 'info' },
        ]} />
      )}
      <QueryView q={users} what="listar usuários">
        {(d) => (
          <DataTable rows={d.items} rowKey={(u) => u.id} onRowClick={writable ? setSel : undefined} empty="Nenhum usuário cadastrado além do administrador inicial." columns={[
            { key: 'u', header: 'Usuário', render: (u) => <span className="font-mono font-semibold text-fg-strong">{u.username}</span> },
            { key: 'n', header: 'Nome', render: (u) => u.display_name || '—' },
            { key: 'r', header: 'Papéis', render: (u) => <div className="chips">{u.roles.map((r) => <Badge key={r} tone="neutral">{r}</Badge>)}</div> },
            { key: 'm', header: 'MFA', render: (u) => <StatusBadge status={u.mfa_enrolled ? 'OK' : 'WARNING'} label={u.mfa_enrolled ? 'TOTP' : 'sem MFA'} /> },
            { key: 's', header: 'Status', render: (u) => (u.disabled ? <Badge tone="crit">suspenso</Badge> : u.must_change_password ? <Badge tone="warn">troca pendente</Badge> : <Badge tone="ok">ativo</Badge>) },
            { key: 'b', header: '', render: (u) => (u.break_glass ? <Badge tone="info">break-glass</Badge> : null) },
            { key: 'e', header: 'Expira', render: (u) => (u.expires_at ? when(u.expires_at) : '—') },
          ]} />
        )}
      </QueryView>
      <Drawer open={creating} onClose={() => setCreating(false)} title="Novo usuário">
        {roles.data && <NewUser grantable={grantable} roles={roles.data} onDone={async (v) => { if (await act('Usuário criado', () => api('/users', { method: 'POST', body: v }))) setCreating(false); }} />}
      </Drawer>
      <Drawer open={!!sel} onClose={() => setSel(null)} title={sel?.username ?? ''}>
        {sel && <EditUser u={sel} grantable={grantable} act={act} close={() => setSel(null)} self={sel.id === me?.user_id} />}
      </Drawer>
    </PageShell>
  );
}

function NewUser({ grantable, onDone }: { grantable: string[]; roles: Roles; onDone: (v: NewUserForm) => void }) {
  const { register, handleSubmit, control, formState } = useForm<NewUserForm>({ resolver: zodResolver(newUserSchema), defaultValues: { username: '', display_name: '', password: '', roles: [], expires_at: null } });
  const e = formState.errors;
  return (
    <form className="col" onSubmit={handleSubmit((v) => onDone({ ...v, expires_at: v.expires_at || null }))} noValidate>
      <Input label="Usuário" autoComplete="off" {...register('username')} error={e.username?.message} />
      <Input label="Nome de exibição" {...register('display_name')} />
      <Input label="Senha inicial (troca obrigatória no 1º login)" type="password" autoComplete="new-password" {...register('password')} error={e.password?.message} />
      <Controller control={control} name="roles" render={({ field }) => (
        <MultiSelect label="Papéis (somente abaixo do seu nível)" options={grantable.map((r) => ({ value: r, label: r }))} value={field.value} onChange={field.onChange} emptyMeansAny={false} />
      )} />
      {e.roles && <span className="error small">{e.roles.message}</span>}
      <Input label="Expira em (opcional, ISO)" placeholder="2027-01-31T23:59:59.000000Z" {...register('expires_at')} />
      <Button type="submit" variant="primary">Criar</Button>
      <p className="small muted">Pode ser exigida reautenticação. Papéis privilegiados exigem MFA no primeiro acesso.</p>
    </form>
  );
}

function EditUser({ u, grantable, act, close, self }: { u: User; grantable: string[]; act: (l: string, f: () => Promise<unknown>) => Promise<boolean>; close: () => void; self: boolean }) {
  const [roles, setRoles] = useState(u.roles);
  const [pw, setPw] = useState('');
  const pwOk = passwordSchema.safeParse(pw);
  return (
    <div className="col">
      <MultiSelect label="Papéis" options={[...new Set([...grantable, ...u.roles])].map((r) => ({ value: r, label: r }))} value={roles} onChange={setRoles} emptyMeansAny={false} />
      <Button disabled={self} disabledReason="Não é permitido alterar os próprios papéis" onClick={() => void act('Papéis atualizados', () => api(`/users/${u.id}`, { method: 'PATCH', body: { roles } }))}>Salvar papéis</Button>
      <Button onClick={() => void act(u.disabled ? 'Usuário reativado' : 'Usuário suspenso', () => api(`/users/${u.id}`, { method: 'PATCH', body: { disabled: !u.disabled } }))}>
        {u.disabled ? 'Reativar' : 'Suspender'}
      </Button>
      <Input label="Nova senha (força troca no próximo login)" type="password" value={pw} onChange={(e) => setPw(e.target.value)} error={pw && !pwOk.success ? pwOk.error.issues[0]?.message : undefined} />
      <Button disabled={!pwOk.success} disabledReason="Senha fraca" onClick={() => void act('Senha redefinida', () => api(`/users/${u.id}/reset-password`, { method: 'POST', body: { new_password: pw } }))}>Redefinir senha</Button>
      <Button onClick={() => void act('Sessões revogadas', () => api(`/users/${u.id}/revoke-sessions`, { method: 'POST' }))}>Revogar sessões</Button>
      <Button variant="danger" disabled={self || u.break_glass} disabledReason={u.break_glass ? 'Break-glass não é removível pela UI' : 'Não é permitido remover a si mesmo'}
        onClick={async () => { if (await act('Usuário removido', () => api(`/users/${u.id}`, { method: 'DELETE' }))) close(); }}>
        Remover
      </Button>
    </div>
  );
}
