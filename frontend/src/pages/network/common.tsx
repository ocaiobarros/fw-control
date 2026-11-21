// Shared helpers for the "Rede" section (candidate network model).
import { useEffect, useRef } from 'react';
import { itemsOf, qs } from '../../api/client';
import type { CollectionName, ObservedInterfaces, SdwanRanking, SdwanRankingItem } from '../../api/types';
import { useApi, type ApiState } from '../../hooks/useApi';
import type { Option } from '../../candidate/CollectionEditor';
import { Notice } from '../../components/ui';
import { fmtNum, has } from '../../format';

export const NO_MEASUREMENT =
  'SEM MEDIÇÃO — probes ativos aguardam autorização (HARD STOP: tráfego para terceiros)';

export const SDWAN_PROFILES: Option[] = [
  { value: 'REALTIME_VIDEO', label: 'Vídeo em tempo real' },
  { value: 'VOICE', label: 'Voz' },
  { value: 'INTERACTIVE', label: 'Interativo' },
  { value: 'BULK', label: 'Transferência em massa' },
  { value: 'DEFAULT', label: 'Padrão' },
];

export const SDWAN_CRITERIA: Option[] = [
  { value: 'BEST_QUALITY', label: 'Melhor qualidade (score)' },
  { value: 'LOWEST_LATENCY', label: 'Menor latência' },
  { value: 'LOWEST_LOSS', label: 'Menor perda' },
  { value: 'LOWEST_COST', label: 'Menor custo saudável' },
  { value: 'PRIORITY', label: 'Ordem de preferência fixa' },
];

/** Items of a candidate collection (null configId = no fetch). */
export function useCollection<T>(configId: string | null, collection: CollectionName, refreshKey?: number): { items: T[]; state: ApiState<unknown> } {
  const state = useApi<unknown>(configId ? `/configs/${encodeURIComponent(configId)}/items/${collection}` : null);
  const { reload } = state;
  const first = useRef(refreshKey);
  useEffect(() => {
    if (refreshKey !== first.current) reload();
  }, [refreshKey, reload]);
  return { items: itemsOf<T>(state.data), state };
}

export function useRanking(configId: string | null, profile?: string): ApiState<SdwanRanking> {
  return useApi<SdwanRanking>(
    configId ? `/configs/${encodeURIComponent(configId)}/sdwan/ranking${qs({ profile })}` : null,
    60_000,
  );
}

export function useInterfaceOptions(): Option[] {
  const s = useApi<ObservedInterfaces>('/observed/interfaces');
  return (s.data?.items ?? []).map((i) => ({ value: i.name, label: `${i.name}${i.kind ? ` (${i.kind})` : ''}` }));
}

export function toOptions(items: { id: string; name: string }[]): Option[] {
  return items.map((i) => ({ value: i.id, label: i.name }));
}

/** A measured metric, or the "sem medição" placeholder when probes are disabled. */
export function metric(measured: boolean, v: number | null | undefined, unit: string, digits = 1): string {
  if (!measured) return 'sem medição';
  if (!has(v)) return 'sem dados';
  return `${v.toFixed(digits)} ${unit}`.trim();
}

export function capacity(v: number | null | undefined): string {
  return has(v) ? `${fmtNum(v)} Mb/s` : 'sem dados';
}

export function NotMeasured({ ranking }: { ranking: SdwanRanking | undefined }) {
  if (!ranking || ranking.measured) return null;
  return (
    <Notice tone="warn">
      <strong>{NO_MEASUREMENT}</strong>
    </Notice>
  );
}

export function FlowsNotice() {
  return (
    <Notice tone="info">
      <strong>ECMP / balanceamento distribui FLUXOS</strong>: cada conexão segue por um único link; a banda de um único fluxo
      não é somada entre links. <strong>LINK FAILOVER ≠ SESSION PRESERVATION</strong>: ao trocar de link, sessões com NAT
      de origem mudam de endereço público e precisam ser restabelecidas.
    </Notice>
  );
}

export function rankingByLink(r: SdwanRanking | undefined): Map<string, SdwanRankingItem> {
  return new Map((r?.items ?? []).map((i) => [i.link_id, i]));
}
