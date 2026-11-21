import { useState } from 'react';
import type { AddressGroup, AddressObject, AddrKind, ServiceGroup, ServiceObject, Proto } from '../../api/types';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { useCandidate } from '../../candidate/CandidateContext';
import { addrOptions, nameOf, serviceOptions } from '../../candidate/refs';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Button, Card, Input, MultiSelect, Select, Tabs, TextArea } from '../../design-system';
import { addressSchema, parsePorts } from '../../schemas/firewall';

export default function ObjectsPage() {
  const [tab, setTab] = useState('addr');
  const { doc } = useCandidate();
  return (
    <div className="page">
      <PageHeader title="Objetos" source="CANDIDATE" subtitle="Objetos reutilizáveis em políticas, NAT e SD-WAN. Valores tipados (não strings livres). O host atual não usa objetos nomeados: veja o ruleset em Firewall → Observado." />
      <Tabs tabs={[{ id: 'addr', label: 'Endereços' }, { id: 'agrp', label: 'Grupos de endereços' }, { id: 'svc', label: 'Serviços' }, { id: 'sgrp', label: 'Grupos de serviços' }]} active={tab} onChange={setTab}>
        <Card>
          {tab === 'addr' && (
            <CollectionPanel<AddressObject>
              collection="address_objects"
              noun="objeto"
              columns={[
                { key: 'n', header: 'Nome', render: (r) => r.name },
                { key: 'k', header: 'Tipo', render: (r) => <Badge tone="neutral">{r.kind}</Badge> },
                { key: 'v', header: 'Valor', render: (r) => <code>{r.value}</code> },
                { key: 'd', header: 'Descrição', render: (r) => r.description || '—' },
              ]}
              form={(init, done) => <AddrForm initial={init} done={done} />}
            />
          )}
          {tab === 'agrp' && (
            <CollectionPanel<AddressGroup>
              collection="address_groups"
              noun="grupo"
              columns={[{ key: 'n', header: 'Nome', render: (r) => r.name }, { key: 'm', header: 'Membros', render: (r) => r.members.map((m) => nameOf(doc, m)).join(', ') }]}
              form={(init, done) => <GroupForm initial={init} options={addrOptions(doc)} done={done} />}
            />
          )}
          {tab === 'svc' && (
            <CollectionPanel<ServiceObject>
              collection="services"
              noun="serviço"
              columns={[
                { key: 'n', header: 'Nome', render: (r) => r.name },
                { key: 'p', header: 'Protocolo', render: (r) => r.protocol },
                { key: 'o', header: 'Portas/tipos', render: (r) => r.ports.map((x) => (x.start === x.end ? x.start : `${x.start}-${x.end}`)).join(', ') || r.icmp_types.join(', ') || (r.proto_number ?? 'qualquer') },
              ]}
              form={(init, done) => <ServiceForm initial={init} done={done} />}
            />
          )}
          {tab === 'sgrp' && (
            <CollectionPanel<ServiceGroup>
              collection="service_groups"
              noun="grupo de serviços"
              columns={[{ key: 'n', header: 'Nome', render: (r) => r.name }, { key: 'm', header: 'Membros', render: (r) => r.members.map((m) => nameOf(doc, m)).join(', ') }]}
              form={(init, done) => <GroupForm initial={init} options={serviceOptions(doc)} done={done} />}
            />
          )}
        </Card>
      </Tabs>
    </div>
  );
}

function AddrForm({ initial, done }: { initial: AddressObject | null; done: (p: Record<string, unknown> | null) => void }) {
  const [v, setV] = useState({ name: initial?.name ?? '', kind: initial?.kind ?? ('HOST' as AddrKind), value: initial?.value ?? '', description: initial?.description ?? '' });
  const r = addressSchema.safeParse(v);
  return (
    <div className="col">
      <Input label="Nome" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={!r.success && v.name ? r.error.issues.find((i) => i.path[0] === 'name')?.message : undefined} />
      <Select label="Tipo" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as AddrKind })} options={['HOST', 'NETWORK', 'RANGE', 'FQDN', 'ASN', 'GEO'].map((k) => ({ value: k, label: k }))}
        hint="FQDN/ASN/GEO viram sets dinâmicos preenchidos por resolver/dataset (avisado no render)." />
      <Input label="Valor" value={v.value} onChange={(e) => setV({ ...v, value: e.target.value.trim() })} hint="Validação final no backend (ex.: NETWORK sem host bits)." />
      <TextArea label="Descrição" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button variant="primary" disabled={!r.success} disabledReason="Preencha nome e valor" onClick={() => done(v)}>Salvar no candidato</Button>
      </div>
    </div>
  );
}

function ServiceForm({ initial, done }: { initial: ServiceObject | null; done: (p: Record<string, unknown> | null) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [protocol, setProto] = useState<Proto>(initial?.protocol ?? 'TCP');
  const [ports, setPorts] = useState((initial?.ports ?? []).map((p) => (p.start === p.end ? `${p.start}` : `${p.start}-${p.end}`)).join(', '));
  const [icmp, setIcmp] = useState((initial?.icmp_types ?? []).join(', '));
  const [num, setNum] = useState<number | null>(initial?.proto_number ?? null);
  const parsed = protocol === 'TCP' || protocol === 'UDP' ? parsePorts(ports) : [];
  const err = typeof parsed === 'string' ? parsed : undefined;
  return (
    <div className="col">
      <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} />
      <Select label="Protocolo" value={protocol} onChange={(e) => setProto(e.target.value as Proto)} options={['TCP', 'UDP', 'ICMP', 'ICMPV6', 'PROTO'].map((x) => ({ value: x, label: x }))} />
      {(protocol === 'TCP' || protocol === 'UDP') && <Input label="Portas (ex.: 22, 8000-8100; vazio = todas)" value={ports} onChange={(e) => setPorts(e.target.value)} error={err} />}
      {(protocol === 'ICMP' || protocol === 'ICMPV6') && <Input label="Tipos (vazio = todos)" value={icmp} onChange={(e) => setIcmp(e.target.value)} hint="ICMPv6: não bloqueie packet-too-big/ND (RFC 4890)." />}
      {protocol === 'PROTO' && <Input label="Número do protocolo IP" type="number" value={num ?? ''} onChange={(e) => setNum(e.target.value === '' ? null : Number(e.target.value))} />}
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button
          variant="primary"
          disabled={!name || !!err}
          disabledReason="Corrija os campos"
          onClick={() =>
            done({
              name, protocol, description: initial?.description ?? '', src_ports: initial?.src_ports ?? [],
              ports: Array.isArray(parsed) ? parsed : [],
              icmp_types: protocol === 'ICMP' || protocol === 'ICMPV6' ? icmp.split(',').map((x) => x.trim()).filter(Boolean) : [],
              proto_number: protocol === 'PROTO' ? num : null,
            })
          }
        >
          Salvar no candidato
        </Button>
      </div>
    </div>
  );
}

function GroupForm({ initial, options, done }: { initial: { name: string; members: string[]; description: string } | null; options: { value: string; label: string }[]; done: (p: Record<string, unknown> | null) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [members, setMembers] = useState<string[]>(initial?.members ?? []);
  return (
    <div className="col">
      <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} />
      <MultiSelect label="Membros" options={options} value={members} onChange={setMembers} emptyMeansAny={false} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button variant="primary" disabled={!name || !members.length} disabledReason="Nome e ao menos 1 membro" onClick={() => done({ name, members, description: initial?.description ?? '' })}>Salvar no candidato</Button>
      </div>
    </div>
  );
}
