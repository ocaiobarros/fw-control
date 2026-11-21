import { useState } from 'react';
import { useInterfaces } from '../../api/observed';
import type { Zone } from '../../api/types';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Button, Card, DataTable, Input, MultiSelect, QueryView, Select, Tabs, TextArea } from '../../design-system';
import { NAME_RE } from '../../schemas/common';

export default function ZonesPage() {
  const [tab, setTab] = useState('cand');
  const ifs = useInterfaces();
  const ifOptions = (ifs.data?.items ?? []).map((i) => ({ value: i.name, label: `${i.name}${i.ipv4.length ? ` (${i.ipv4.join(', ')})` : ''}` }));
  return (
    <div className="page">
      <PageHeader title="Zonas" source="BOTH" subtitle="Zonas não são hardcoded: crie as que fizerem sentido (WAN, LAN, DMZ, VPN, GUEST, MGMT…). O host atual não possui zonas; o observado lista interfaces." />
      <Tabs tabs={[{ id: 'cand', label: 'Candidato' }, { id: 'obs', label: 'Observado (interfaces)' }]} active={tab} onChange={setTab}>
        {tab === 'obs' ? (
          <QueryView q={ifs} what="ler interfaces">
            {(d) => (
              <DataTable rows={d.items} rowKey={(r) => r.name} columns={[
                { key: 'n', header: 'Interface', render: (r) => <code>{r.name}</code> },
                { key: 'k', header: 'Tipo', render: (r) => r.kind ?? '—' },
                { key: 'a', header: 'Endereços', render: (r) => [...r.ipv4, ...r.ipv6].join(', ') || '—' },
              ]} />
            )}
          </QueryView>
        ) : (
          <Card>
            <CollectionPanel<Zone>
              collection="zones"
              noun="zona"
              columns={[
                { key: 'n', header: 'Zona', render: (r) => <strong>{r.name}</strong> },
                { key: 'i', header: 'Interfaces', render: (r) => r.interfaces.join(', ') || <Badge tone="warn">sem interfaces</Badge> },
                { key: 'a', header: 'Anti-spoofing', render: (r) => <Badge tone={r.antispoof === 'STRICT' ? 'warn' : 'neutral'}>{r.antispoof}</Badge> },
                { key: 'd', header: 'Descrição', render: (r) => r.description || '—' },
              ]}
              form={(init, done) => <ZoneForm initial={init} ifOptions={ifOptions} done={done} />}
            />
          </Card>
        )}
      </Tabs>
    </div>
  );
}

function ZoneForm({ initial, ifOptions, done }: { initial: Zone | null; ifOptions: { value: string; label: string }[]; done: (p: Record<string, unknown> | null) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [interfaces, setIfs] = useState<string[]>(initial?.interfaces ?? []);
  const [antispoof, setAs] = useState<Zone['antispoof']>(initial?.antispoof ?? 'OFF');
  const [description, setDesc] = useState(initial?.description ?? '');
  const nameErr = name && (!NAME_RE.test(name) || name.toUpperCase() === 'SELF') ? 'Nome inválido (SELF é reservado ao próprio firewall)' : undefined;
  return (
    <div className="col">
      <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} error={nameErr} />
      <MultiSelect label="Interfaces" options={ifOptions} value={interfaces} onChange={setIfs} emptyMeansAny={false} onCreate={(q) => setIfs([...interfaces, q])} createLabel="+ Usar interface" />
      <Select label="Anti-spoofing (BCP 38/84)" value={antispoof} onChange={(e) => setAs(e.target.value as Zone['antispoof'])}
        options={['OFF', 'LOOSE', 'STRICT', 'POLICY_BASED'].map((v) => ({ value: v, label: v }))}
        hint="STRICT nunca é ligado automaticamente: em multihoming/VPN/policy routing pode descartar tráfego legítimo assimétrico." />
      <TextArea label="Descrição" value={description} onChange={(e) => setDesc(e.target.value)} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button variant="primary" disabled={!name || !!nameErr} disabledReason="Informe um nome válido" onClick={() => done({ name, interfaces, antispoof, description })}>Salvar no candidato</Button>
      </div>
    </div>
  );
}
