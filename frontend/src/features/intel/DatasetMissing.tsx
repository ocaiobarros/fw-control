/* Geo/ASN sem dataset: explica o porquê, o que é preciso e o que dá para ver agora — sem inventar país/operadora. */
import { Database, ExternalLink, ListChecks, Radar } from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';

export function DatasetMissing({ what }: { what: 'Geo' | 'ASN' }) {
  const steps = [
    'Owner aprova trazer o arquivo público ip2asn (iptoasn.com, licença PDDL, ~8 MB) — o firewall continua sem acessar a Internet para isso.',
    'O arquivo é baixado numa máquina com Internet, conferido (checksum) e copiado para o firewall.',
    'Instalado em /var/lib/fw-control/datasets/ip2asn-combined.tsv (troca atômica) e a API é recarregada — o firewall não é afetado.',
    'Atualização mensal sugerida; rollback = voltar o arquivo anterior.',
  ];
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4 rounded-[10px] bg-surface-1 p-5 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-2 shadow-[inset_0_0_0_1px_var(--border-subtle)]"><Database className="size-5 text-fg-tertiary" /></span>
        <div>
          <h2 className="m-0 text-[15px] font-semibold text-fg-strong">{what === 'Geo' ? 'País dos destinos: aguardando a base de dados' : 'Operadora (ASN) dos destinos: aguardando a base de dados'}</h2>
          <p className="m-0 mt-1 text-[12.5px] text-fg-secondary">
            Para saber {what === 'Geo' ? 'de que país é' : 'a que empresa/operadora pertence'} cada IP, o produto precisa de uma tabela pública IP → {what === 'Geo' ? 'país' : 'ASN'}. Ela ainda não foi instalada,
            então esta tela fica vazia em vez de mostrar dados inventados. O tráfego existe e é contado normalmente.
          </p>
        </div>
      </div>
      <div>
        <h3 className="m-0 mb-2 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-fg-tertiary"><ListChecks className="size-3.5" /> Para ativar</h3>
        <ol className="m-0 space-y-1.5 pl-5 text-[12.5px] text-fg-secondary">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
        <p className="m-0 mt-2 font-mono text-[11px] text-fg-tertiary">Procedimento completo: docs/runbooks/GEO-ASN-OFFLINE-DATASET.md · fonte: iptoasn.com <ExternalLink className="inline size-3" /></p>
      </div>
      <Link to="/inteligencia" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-surface-2 px-3 text-[12.5px] text-fg-strong no-underline shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:bg-[var(--hover)]">
        <Radar className="size-4" /> Enquanto isso: ver destinos por IP em Top Talkers
      </Link>
    </motion.section>
  );
}
