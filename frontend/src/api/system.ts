import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { AuditPage, AuditVerify, Health, JournalView, LabStatus, Resources, Roles, SystemInfo, TimelineItem, User } from './types';

export const useSystemInfo = () => useQuery({ queryKey: ['system', 'info'], queryFn: () => api<SystemInfo>('/system/info'), staleTime: 60_000 });
export const useHealth = () => useQuery({ queryKey: ['system', 'health'], queryFn: () => api<Health>('/system/health'), refetchInterval: 10_000 });
export const useResources = (enabled = true) =>
  useQuery({ queryKey: ['system', 'resources'], queryFn: () => api<Resources>('/system/resources'), refetchInterval: 10_000, enabled });
export const useJournal = () => useQuery({ queryKey: ['obs', 'journal'], queryFn: () => api<JournalView>('/observability/journal'), refetchInterval: 15_000 });
export const useLabStatus = (enabled = true) => useQuery({ queryKey: ['lab'], queryFn: () => api<LabStatus>('/lab/status'), staleTime: 60_000, enabled });
export const useTimeline = (limit = 200, enabled = true) =>
  useQuery({ queryKey: ['timeline', limit], queryFn: () => api<{ items: TimelineItem[] }>('/forensics/timeline', { query: { limit } }), refetchInterval: 15_000, enabled });

export const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => api<Roles>('/roles'), staleTime: 300_000 });
export const useUsers = () => useQuery({ queryKey: ['users'], queryFn: () => api<{ items: User[] }>('/users') });

export interface AuditFilter { limit: number; offset: number; actor?: string; action?: string; result?: string; source_ip?: string }
export const useAudit = (f: AuditFilter) =>
  useQuery({ queryKey: ['audit', f], queryFn: () => api<AuditPage>('/audit', { query: { ...f } }), placeholderData: (p) => p });
export const useAuditVerify = () => useMutation({ mutationFn: () => api<AuditVerify>('/audit/verify') });
