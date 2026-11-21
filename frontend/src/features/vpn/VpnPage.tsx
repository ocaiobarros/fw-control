import { useState } from 'react';
import { useObservedVpn, useVpnDryRun } from '../../api/observed';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Button, Card, DataTable, ErrorState, Input, QueryView, Select, StatusBadge, Tabs } from '../../design-system';
import { ago, bytes, when } from '../../lib/format';

const daysLeft = (iso: string | null) => (iso ? Math.floor((new Date(iso).getTime() - Date.now()) / 86_400_000) : null);

export default function VpnPage() {
  const [tab, setTab] = useState('clients');
  const vpn = useObservedVpn();
  return (
    <div className="page">
      <PageHeader title="VPN" source="OBSERVED" gate="VPN_CLIENT_LIFECYCLE" gateLabel="Ciclo de vida de clientes" subtitle="OpenVPN observado (sessões e certificados). Criação/revogação: somente DRY-RUN (nada é executado)." />
      <Tabs tabs={[{ id: 'clients', label: 'Sessões' }, { id: 'certs', label: 'Certificados' }, { id: 'dry', label: 'Simular criação/revogação' }]} active={tab} onChange={setTab}>
        <QueryView q={vpn} what="ler VPN">
          {(d) => (
            <>
              {tab === 'clients' && (
                <DataTable
                  rows={d.openvpn.clients}
                  rowKey={(c) => `${c.common_name}-${c.virtual_address}`}
                  empty="Nenhum cliente conectado no momento do snapshot."
                  columns={[
                    { key: 'cn', header: 'Usuário (CN)', render: (c) => c.common_name },
                    { key: 'v', header: 'IP virtual', render: (c) => <code>{c.virtual_address}</code> },
                    { key: 'r', header: 'IP real', render: (c) => <code>{c.real_address}</code> },
                    { key: 'b', header: 'Tráfego', render: (c) => `↓${bytes(c.bytes_received)} ↑${bytes(c.bytes_sent)}` },
                    { key: 's', header: 'Desde', render: (c) => `${c.connected_since} (${ago(c.connected_since)})` },
                    { key: 'c', header: 'Cifra', render: (c) => c.cipher ?? '—' },
                  ]}
                />
              )}
              {tab === 'certs' && (
                <DataTable
                  rows={d.openvpn.certificates}
                  rowKey={(c) => c.serial}
                  columns={[
                    { key: 'cn', header: 'CN', render: (c) => c.common_name },
                    { key: 's', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
                    {
                      key: 'e', header: 'Expira', render: (c) => {
                        const n = daysLeft(c.expires);
                        return <span>{when(c.expires)} {n !== null && n < 30 && c.status === 'VALID' && <Badge tone="warn">! {n} dias</Badge>}</span>;
                      },
                    },
                    { key: 'r', header: 'Revogado em', render: (c) => (c.revoked_at ? when(c.revoked_at) : '—') },
                    { key: 'n', header: 'Serial', render: (c) => <code>{c.serial}</code> },
                  ]}
                />
              )}
              {tab === 'dry' && <DryRun procedure={d.procedure} />}
            </>
          )}
        </QueryView>
      </Tabs>
    </div>
  );
}

function DryRun({ procedure }: { procedure: string }) {
  const m = useVpnDryRun();
  const [action, setAction] = useState<'create' | 'revoke'>('create');
  const [name, setName] = useState('');
  return (
    <Card title="Dry-run do procedimento real">
      <p className="small muted">Reproduz exatamente o procedimento descoberto no host ({procedure}). <strong>Nada é executado</strong>; a ação fica auditada como dry-run.</p>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <Select label="Ação" value={action} onChange={(e) => setAction(e.target.value as 'create' | 'revoke')} options={[{ value: 'create', label: 'Criar usuário' }, { value: 'revoke', label: 'Revogar usuário' }]} />
        <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} placeholder="joaosilva" />
        <Button variant="primary" onClick={() => m.mutate({ action, name })} loading={m.isPending} disabled={!/^[A-Za-z0-9._-]{2,40}$/.test(name.replace(/^InfraMais-/, ''))} disabledReason="Nome: 2–40 caracteres (letras, números, . _ -)">
          Simular
        </Button>
      </div>
      {m.error && <ErrorState error={m.error} what="simular" />}
      {m.data && (
        <div className="col" style={{ marginTop: 12 }}>
          <div className="row">
            <Badge tone="candidate">executed: false</Badge>
            <Badge tone="neutral">{m.data.cn}</Badge>
            {m.data.gate && <Badge tone="neutral">{m.data.gate}</Badge>}
          </div>
          {!m.data.possible && <div className="callout warn">{m.data.reason}</div>}
          <ol>
            {m.data.steps.map((s) => (
              <li key={s.order}>
                <strong>{s.description}</strong>
                <pre className="code">{s.command}</pre>
                <div className="small muted">Arquivos: {s.files.join('; ') || '—'} · Efeito: {s.effect}</div>
              </li>
            ))}
          </ol>
          <p className="small muted">Perfis .ovpn contêm segredos: download futuro será autorizado, auditado e de uso único.</p>
        </div>
      )}
    </Card>
  );
}
