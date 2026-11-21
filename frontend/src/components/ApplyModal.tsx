import { useMemo, useState } from 'react';
import { applyConfig, requestApply, useDiff, useRisk, useValidate } from '../api/config';
import type { ApplyResponse, ApplyTimelineEntry } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { Badge, Button, Checkbox, Modal, Select, StatusBadge, TextArea, Tooltip } from '../design-system';
import { isApiError } from '../lib/api';
import { t } from '../i18n';
import { ApplyProgress } from './ApplyProgress';
import { ManagementPathPreview } from './ManagementPathPreview';

const LAB_TARGET = 'lab:fwc-lab-fw';
const IMPACT: Record<string, string> = {
  policies: 'Firewall', nat: 'NAT', routes: 'Roteamento', wan_links: 'Links WAN', link_groups: 'SD-WAN', sdwan_policies: 'SD-WAN',
  vlans: 'VLANs', lan_networks: 'Redes internas', bonds: 'Bonding', trunks: 'Trunks', zones: 'Zonas', address_objects: 'Objetos',
  address_groups: 'Objetos', services: 'Serviços', service_groups: 'Serviços', probe_sets: 'Health checks', quality_profiles: 'Qualidade', settings: 'Geral',
};

/**
 * Critical operation (§380-404). Not a plain submit: shows real context (changes, impact, risk, management paths),
 * mandatory reason, commit-confirmed timeout. Production target is permanently disabled (ADOPTION_NOT_AUTHORIZED).
 * The UI shows only backend-reported state — never an optimistic "applied".
 */
export function ApplyModal({ configId, open, onClose }: { configId: string; open: boolean; onClose: () => void }) {
  const { can } = useAuth();
  const risk = useRisk(configId, open);
  const diff = useDiff(configId);
  const validate = useValidate(configId);
  const [reason, setReason] = useState('');
  const [timeout, setTimeoutS] = useState('120');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ timeline: ApplyTimelineEntry[]; res?: ApplyResponse; failure?: { title: string; reason: string; current: string } } | null>(null);
  const [needApproval, setNeedApproval] = useState(false);
  const [requested, setRequested] = useState<string | null>(null);

  const impact = useMemo(() => Array.from(new Set((diff.data?.human ?? []).map((h) => IMPACT[h.collection] ?? h.collection))), [diff.data]);
  const decision = risk.data?.management.lockout.decision;
  const blocked = decision === 'BLOCK_APPLY';
  const reinforced = decision === 'HIGH_RISK' || decision === 'UNVERIFIED' || risk.data?.risk.level === 'HIGH' || risk.data?.risk.level === 'CRITICAL';
  const reasonOk = reason.trim().length >= 5;
  const canApply = can('policy.apply') && reasonOk && !blocked && (!reinforced || ack) && !risk.isLoading;
  const why = !can('policy.apply')
    ? 'Requer a permissão policy.apply'
    : blocked
      ? t.blockApply
      : !reasonOk
        ? 'Informe o motivo da alteração (mín. 5 caracteres)'
        : reinforced && !ack
          ? 'Confirme que entendeu o risco'
          : '';

  const doApply = async () => {
    setBusy(true);
    try {
      const res = await applyConfig(configId, { target: LAB_TARGET, reason: reason.trim(), confirm_timeout_s: Number(timeout) });
      setResult({ timeline: res.timeline ?? [], res });
    } catch (e) {
      if (isApiError(e) && e.code === 'APPROVAL_REQUIRED') setNeedApproval(true);
      else if (isApiError(e)) {
        const pre: ApplyTimelineEntry[] = [{ ts: Date.now(), state: 'PRECHECK', ok: false, detail: `${e.code}: ${e.detail || e.title}` }];
        setResult({
          timeline: pre,
          failure: {
            title: 'CONFIGURAÇÃO NÃO APLICADA',
            reason: e.code === 'LAB_UNAVAILABLE' ? `LAB indisponível neste host — ${e.detail}` : e.code === 'BLOCK_APPLY' ? t.blockApply : `${e.code} — ${e.detail || e.title}`,
            current: 'inalterado (nenhuma mudança foi feita no alvo)',
          },
        });
      } else setResult({ timeline: [], failure: { title: 'CONFIGURAÇÃO NÃO APLICADA', reason: 'Control plane inacessível', current: 'inalterado' } });
    } finally {
      setBusy(false);
    }
  };

  const doRequest = async () => {
    setBusy(true);
    try {
      const r = await requestApply(configId, { target: LAB_TARGET, reason: reason.trim(), confirm_timeout_s: Number(timeout) });
      setRequested(r.id);
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setResult(null);
    setAck(false);
    setNeedApproval(false);
    setRequested(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      wide
      dismissible={!busy}
      title="Revisão de alterações"
      footer={
        result ? (
          <Button onClick={close}>Fechar</Button>
        ) : (
          <>
            <Button onClick={close}>Cancelar</Button>
            <Button onClick={() => { validate.mutate(); void risk.refetch(); }} loading={validate.isPending}>Simular novamente</Button>
            <Tooltip text={t.applyNotAuthorized}>
              <button type="button" className="btn" disabled aria-disabled="true">Aplicar ao firewall de produção</button>
            </Tooltip>
            {needApproval ? (
              <Button variant="primary" onClick={doRequest} loading={busy} disabled={!reasonOk || !!requested} disabledReason={requested ? 'Solicitação enviada' : 'Informe o motivo'}>
                {t.requestApply}
              </Button>
            ) : (
              <Button variant="primary" onClick={doApply} loading={busy} disabled={!canApply} disabledReason={why}>
                {t.applyProtected} (LAB)
              </Button>
            )}
          </>
        )
      }
    >
      {result ? (
        <ApplyProgress
          timeline={result.timeline}
          failure={result.failure}
          rollbackInS={result.res?.rollback_in_s}
        />
      ) : (
        <div className="col">
          {risk.isLoading && <div className="skeleton" style={{ height: 80 }} />}
          {risk.error && <div className="callout crit" role="alert">Não foi possível calcular o risco. Apply indisponível até a análise funcionar.</div>}
          {risk.data && (
            <>
              <div className="grid cols-3">
                <div className="card metric">
                  <span className="label">Mudanças</span>
                  <div className="value">{diff.data?.pending_changes ?? '—'}</div>
                </div>
                <div className="card metric">
                  <span className="label">Impacto</span>
                  <div className="chips">{impact.length ? impact.map((i) => <Badge key={i} tone="neutral">{i}</Badge>) : <span className="muted">—</span>}</div>
                </div>
                <div className="card metric">
                  <span className="label">Risco</span>
                  <div><StatusBadge status={risk.data.risk.level} label={`Risco ${risk.data.risk.level}`} /></div>
                  <ul className="small" style={{ margin: '6px 0 0', paddingLeft: 16 }}>{risk.data.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                </div>
              </div>
              <ManagementPathPreview risk={risk.data} />
              {blocked && <div className="callout crit" role="alert"><strong>{t.blockApply}</strong></div>}
              {!blocked && reinforced && (
                <div className="callout warn">
                  <strong>Risco alto.</strong> Ao menos um caminho de gerência pode ser perdido ou não pôde ser verificado.
                  <div style={{ marginTop: 6 }}>
                    <Checkbox label="Entendo o risco e tenho acesso alternativo (console/break-glass)" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  </div>
                </div>
              )}
            </>
          )}
          <TextArea label="Motivo da alteração (obrigatório, vai para a auditoria)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000}
            error={reason && !reasonOk ? 'Mínimo de 5 caracteres' : undefined} />
          <Select
            label="Rollback automático (commit-confirmed)"
            value={timeout}
            onChange={(e) => setTimeoutS(e.target.value)}
            options={['30', '60', '120', '300'].map((s) => ({ value: s, label: `${s} segundos` }))}
            hint="Sem confirmação explícita dentro do prazo, o watchdog independente restaura o last-known-good."
          />
          <div className="callout info small">
            Alvo: <code>{LAB_TARGET}</code> (namespace de LAB). O firewall de produção permanece somente leitura: <em>{t.applyNotAuthorized}</em>
          </div>
          {requested && <div className="callout ok" role="status">Solicitação {requested} enviada para aprovação (four-eyes).</div>}
        </div>
      )}
    </Modal>
  );
}
