import { useState } from 'react';
import { useDiff, useRender, useValidate } from '../api/config';
import { FindingsList } from '../candidate/FindingsList';
import { Button, CodeViewer, DiffViewer, Drawer, QueryView, Tabs } from '../design-system';

/** "Revisar": human/technical diff, validation and rendered output — all read-only. */
export function ReviewDrawer({ configId, open, onClose }: { configId: string; open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState('diff');
  const diff = useDiff(configId);
  const render = useRender(configId, open && tab === 'render');
  const validate = useValidate(configId);
  return (
    <Drawer open={open} onClose={onClose} title="Revisar candidato">
      <Tabs tabs={[{ id: 'diff', label: 'Diff' }, { id: 'validate', label: 'Validação' }, { id: 'render', label: 'Avançado: nftables' }]} active={tab} onChange={setTab}>
        {tab === 'diff' && <QueryView q={diff} what="calcular o diff">{(d) => <DiffViewer human={d.human} technical={d.technical} />}</QueryView>}
        {tab === 'validate' && (
          <div className="col">
            <Button variant="primary" onClick={() => validate.mutate()} loading={validate.isPending}>Validar agora</Button>
            {validate.data && <FindingsList report={validate.data} />}
            {validate.error && <div className="callout crit">Falha na validação.</div>}
          </div>
        )}
        {tab === 'render' && (
          <QueryView q={render} what="renderizar">
            {(r) => (
              <div className="col">
                <div className="small muted">{r.rule_count} regras · substituição atômica de uma tabela própria · NÃO aplicado</div>
                {r.warnings.map((w) => <div key={w} className="callout warn small">{w}</div>)}
                <CodeViewer text={r.text} label="nftables renderizado" />
              </div>
            )}
          </QueryView>
        )}
      </Tabs>
    </Drawer>
  );
}
