import { useState } from 'react';
import { useInterfaces } from '../../api/observed';
import type { Bond, BondMode } from '../../api/types';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { PageHeader } from '../../components/PageHeader';
import { Button, Card, Input, MultiSelect, Select } from '../../design-system';
import { bondSchema } from '../../schemas/network';

const MODES: BondMode[] = ['active-backup', '802.3ad', 'balance-xor', 'balance-rr', 'broadcast', 'balance-tlb', 'balance-alb'];

export default function BondingPage() {
  const ifs = useInterfaces();
  const opts = (ifs.data?.items ?? []).filter((i) => i.kind === 'physical').map((i) => ({ value: i.name, label: i.name }));
  return (
    <div className="page">
      <PageHeader title="Bonding" source="CANDIDATE" gate="BONDING" subtitle="Agregação de enlaces Linux (LACP 802.3ad exige switch compatível). Não confundir com multi-WAN/SD-WAN." />
      <Card>
        <CollectionPanel<Bond>
          collection="bonds"
          noun="bond"
          columns={[
            { key: 'n', header: 'Nome', render: (r) => <code>{r.name}</code> },
            { key: 'm', header: 'Modo', render: (r) => r.mode },
            { key: 'i', header: 'Membros', render: (r) => r.members.join(', ') },
            { key: 't', header: 'MTU', render: (r) => r.mtu },
          ]}
          form={(init, done) => <BondForm initial={init} opts={opts} done={done} />}
        />
      </Card>
    </div>
  );
}

function BondForm({ initial, opts, done }: { initial: Bond | null; opts: { value: string; label: string }[]; done: (p: Record<string, unknown> | null) => void }) {
  const [v, setV] = useState({ name: initial?.name ?? 'bond0', members: initial?.members ?? [], mode: initial?.mode ?? ('active-backup' as BondMode), mtu: initial?.mtu ?? 1500 });
  const r = bondSchema.safeParse(v);
  const err = (k: string) => (!r.success ? r.error.issues.find((i) => i.path[0] === k)?.message : undefined);
  return (
    <div className="col">
      <Input label="Nome" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={err('name')} />
      <MultiSelect label="Interfaces membro" options={opts} value={v.members} onChange={(m) => setV({ ...v, members: m })} emptyMeansAny={false} />
      {err('members') && <span className="error small">{err('members')}</span>}
      <Select label="Modo" value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value as BondMode })} options={MODES.map((m) => ({ value: m, label: m }))} />
      <Input label="MTU" type="number" value={v.mtu} onChange={(e) => setV({ ...v, mtu: Number(e.target.value) })} error={err('mtu')} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button variant="primary" disabled={!r.success} disabledReason="Corrija os campos" onClick={() => done(v)}>Salvar no candidato</Button>
      </div>
    </div>
  );
}
