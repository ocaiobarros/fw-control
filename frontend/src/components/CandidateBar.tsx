import { useState } from 'react';
import { motion } from 'motion/react';
import { useCandidate } from '../candidate/CandidateContext';
import { Badge, Button, Modal } from '../design-system';
import { t } from '../i18n';
import { ApplyModal } from './ApplyModal';
import { ReviewDrawer } from './ReviewDrawer';
import { useLive } from './LiveContext';

/** Fixed candidate bar (§379): pending changes, draft state, drift, Discard / Review / Apply always visible (§492). */
export function CandidateBar() {
  const { configId, version, pending, saveState, select } = useCandidate();
  const { apiOnline } = useLive();
  const [review, setReview] = useState(false);
  const [apply, setApply] = useState(false);
  const [discard, setDiscard] = useState(false);
  if (!configId || !version) return null;
  const drift = version.observed_changed_since_creation;
  return (
    <>
      <motion.div
        className="no-print"
        role="region"
        aria-label="Candidato em edição"
        initial={{ y: 40 }}
        animate={{ y: 0 }}
        style={{
          position: 'fixed', left: 0, right: 0, bottom: 0, height: 'var(--candidatebar-h)', zIndex: 35, display: 'flex', alignItems: 'center', gap: 12,
          padding: '0 16px', background: 'var(--bg-elev)', borderTop: '2px solid var(--candidate)', boxShadow: 'var(--shadow-3)',
        }}
      >
        <Badge tone="candidate">● {version.name}</Badge>
        <strong aria-live="polite">{t.pendingChanges(pending)}</strong>
        <span className="small muted" aria-live="polite">
          {saveState === 'saving' ? 'Salvando…' : saveState === 'error' ? 'Erro ao salvar' : t.draftSaved} · rev {version.revision}
        </span>
        {drift && <Badge tone="warn" title="O estado observado do host mudou desde a criação deste candidato">! DRIFT: host mudou desde a criação</Badge>}
        <span className="spacer" />
        <Button size="sm" onClick={() => setDiscard(true)}>{t.discard}</Button>
        <Button size="sm" onClick={() => setReview(true)}>{t.review}</Button>
        <Button size="sm" variant="primary" disabled={!apiOnline || pending === 0} disabledReason={!apiOnline ? 'Control plane desconectado' : 'Sem alterações pendentes'} onClick={() => setApply(true)}>
          {t.apply}
        </Button>
      </motion.div>
      <ReviewDrawer configId={configId} open={review} onClose={() => setReview(false)} />
      <ApplyModal configId={configId} open={apply} onClose={() => setApply(false)} />
      <Modal
        open={discard}
        onClose={() => setDiscard(false)}
        title="Descartar"
        footer={
          <>
            <Button onClick={() => setDiscard(false)}>Cancelar</Button>
            <Button variant="danger" onClick={() => { select(null); setDiscard(false); }}>Fechar este candidato</Button>
          </>
        }
      >
        <p>O candidato continuará salvo como rascunho em <strong>Histórico</strong> (nada é apagado nem aplicado). Para recomeçar, crie um novo candidato a partir da base desejada.</p>
      </Modal>
    </>
  );
}
