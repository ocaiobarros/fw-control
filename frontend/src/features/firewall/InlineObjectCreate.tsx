import { useState } from 'react';
import type { AddrKind } from '../../api/types';
import { useCandidate } from '../../candidate/CandidateContext';
import { useCandidateAction } from '../../candidate/useCandidateAction';
import { Button, Input, Modal, Select } from '../../design-system';
import { addressSchema } from '../../schemas/firewall';
import { isCidr, isIp } from '../../lib/net';

/** "+ Criar objeto" without leaving the rule editor (§367). Returns the new object id. */
export function InlineObjectCreate({ seed, open, onClose, onCreated }: { seed: string; open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { add } = useCandidate();
  const { run } = useCandidateAction();
  const guessKind: AddrKind = isCidr(seed) ? 'NETWORK' : isIp(seed) ? 'HOST' : 'FQDN';
  const [name, setName] = useState(seed.replace(/[^A-Za-z0-9_.\- ]/g, '-').slice(0, 63));
  const [kind, setKind] = useState<AddrKind>(guessKind);
  const [value, setValue] = useState(isIp(seed) || isCidr(seed) ? seed : '');
  const v = addressSchema.safeParse({ name, kind, value, description: '' });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="+ Criar objeto de endereço"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            disabled={!v.success}
            disabledReason="Preencha nome e valor"
            onClick={async () => {
              const box: { id: string | null } = { id: null };
              const ok = await run('Criar objeto', async () => {
                const r = await add('address_objects', { name, kind, value, description: '' });
                box.id = (r.item as { id?: string } | undefined)?.id ?? null;
              });
              if (ok && box.id) onCreated(box.id);
              onClose();
            }}
          >
            Criar no candidato
          </Button>
        </>
      }
    >
      <div className="col">
        <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} />
        <Select label="Tipo" value={kind} onChange={(e) => setKind(e.target.value as AddrKind)} options={['HOST', 'NETWORK', 'RANGE', 'FQDN', 'ASN', 'GEO'].map((k) => ({ value: k, label: k }))} />
        <Input label="Valor" value={value} onChange={(e) => setValue(e.target.value.trim())} hint="HOST 10.0.0.5 · NETWORK 10.0.0.0/24 · RANGE 10.0.0.1-10.0.0.9 · FQDN · ASN AS65000 · GEO BR" />
      </div>
    </Modal>
  );
}
