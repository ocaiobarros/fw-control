import type { Accounting } from '../api/types';

/** Aviso explícito quando o host não contabiliza bytes (nf_conntrack_acct). Nada é exibido como 0 B. */
export function AccountingNotice({ accounting }: { accounting?: Accounting | null }) {
  if (!accounting || accounting.bytes_available) return null;
  return (
    <div className="callout warn small" role="note" data-testid="accounting-notice">
      <strong>{accounting.message ?? 'Bytes indisponíveis.'}</strong>{' '}
      Rankings usam <strong>número de sessões</strong>; colunas de bytes mostram <code>N/A</code>.
      {accounting.state === 'OFF' && (
        <span className="muted"> (observado: <code>net.netfilter.nf_conntrack_acct = {accounting.sysctl_value}</code>; o produto não altera este sysctl em OBSERVE_ONLY.)</span>
      )}
    </div>
  );
}
