import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type {
  Approval, ApplyResponse, CollectionName, ConfigVersion, DiffResult, MutationView, NetworkPlan, PacketInput, Ranking, Rendered,
  RiskResult, SimResult, SteeringExplain, ValidationReport,
} from './types';

export const cfgKey = (id: string | null) => ['config', id] as const;

export const useConfigs = () => useQuery({ queryKey: ['configs'], queryFn: () => api<{ items: ConfigVersion[] }>('/configs') });
export const useConfig = (id: string | null, enabled = true) =>
  useQuery({ queryKey: cfgKey(id), queryFn: () => api<ConfigVersion>(`/configs/${id}`), enabled: !!id && enabled });
export const useDiff = (id: string | null, against?: string | null, enabled = true) =>
  useQuery({ queryKey: ['diff', id, against ?? null], queryFn: () => api<DiffResult>(`/configs/${id}/diff`, { query: { against } }), enabled: !!id && enabled });
export const useRisk = (id: string | null, enabled = true) =>
  useQuery({ queryKey: ['risk', id], queryFn: () => api<RiskResult>(`/configs/${id}/risk`), enabled: !!id && enabled });
export const useRender = (id: string | null, enabled = true) =>
  useQuery({ queryKey: ['render', id], queryFn: () => api<Rendered>(`/configs/${id}/render`), enabled: !!id && enabled });
export const usePlan = (id: string | null) =>
  useQuery({ queryKey: ['plan', id], queryFn: () => api<NetworkPlan>(`/configs/${id}/network/plan`), enabled: !!id });
export const useRanking = (id: string | null, profile = 'WEB') =>
  useQuery({ queryKey: ['ranking', id, profile], queryFn: () => api<Ranking>(`/configs/${id}/sdwan/ranking`, { query: { profile } }), enabled: !!id });
export const useApprovals = () => useQuery({ queryKey: ['approvals'], queryFn: () => api<{ items: Approval[] }>('/approvals'), refetchInterval: 15_000 });

/** Invalidate everything derived from a candidate after any write. */
export function useInvalidateCandidate() {
  const qc = useQueryClient();
  return (id: string) => {
    void qc.invalidateQueries({ queryKey: cfgKey(id) });
    void qc.invalidateQueries({ queryKey: ['diff', id] });
    void qc.invalidateQueries({ queryKey: ['risk', id] });
    void qc.invalidateQueries({ queryKey: ['render', id] });
    void qc.invalidateQueries({ queryKey: ['plan', id] });
    void qc.invalidateQueries({ queryKey: ['ranking', id] });
    void qc.invalidateQueries({ queryKey: ['configs'] });
  };
}

export const createConfig = (body: { name: string; comment: string; from: string }) =>
  api<ConfigVersion>('/configs', { method: 'POST', body });

export const itemApi = {
  add: (id: string, c: CollectionName, item: Record<string, unknown>, rev?: number) =>
    api<MutationView>(`/configs/${id}/items/${c}`, { method: 'POST', body: item, ifMatch: rev }),
  update: (id: string, c: CollectionName, itemId: string, item: Record<string, unknown>, rev?: number) =>
    api<MutationView>(`/configs/${id}/items/${c}/${itemId}`, { method: 'PUT', body: item, ifMatch: rev }),
  remove: (id: string, c: CollectionName, itemId: string, rev?: number) =>
    api<MutationView>(`/configs/${id}/items/${c}/${itemId}`, { method: 'DELETE', ifMatch: rev }),
  reorder: (id: string, c: CollectionName, ids: string[], rev?: number) =>
    api<MutationView>(`/configs/${id}/items/${c}/reorder`, { method: 'POST', body: { ids }, ifMatch: rev }),
};

export const useValidate = (id: string | null) => {
  const inv = useInvalidateCandidate();
  return useMutation({
    mutationFn: () => api<ValidationReport>(`/configs/${id}/validate`, { method: 'POST' }),
    onSuccess: () => id && inv(id),
  });
};
export const useNetValidate = (id: string | null) =>
  useMutation({ mutationFn: () => api<ValidationReport>(`/configs/${id}/network/validate`, { method: 'POST' }) });
export const useSimulate = (id: string | null) =>
  useMutation({ mutationFn: (p: PacketInput) => api<SimResult>(`/configs/${id}/simulate`, { method: 'POST', body: p }) });
export const useSteering = (id: string | null) =>
  useMutation({
    mutationFn: (b: { src: string; dst: string; proto: string; dport: number; profile?: string; in_zone?: string }) =>
      api<SteeringExplain>(`/configs/${id}/sdwan/explain`, { method: 'POST', body: b }),
  });
export const applyConfig = (id: string, body: { target: string; reason: string; confirm_timeout_s: number }) =>
  api<ApplyResponse>(`/configs/${id}/apply`, { method: 'POST', body });
export const requestApply = (id: string, body: { target: string; reason: string; confirm_timeout_s: number }) =>
  api<{ id: string; status: string }>(`/configs/${id}/request-apply`, { method: 'POST', body });
export const exportConfig = (id: string, fmt: 'json' | 'nft') =>
  api<{ format: string; content: unknown }>(`/configs/${id}/export`, { query: { fmt } });
