// Backend DEFAULT_PROFILES (network.py) — names must match exactly.
export const PROFILES = ['REALTIME_VIDEO', 'VOICE', 'COLLABORATION', 'WEB', 'DNS', 'BULK_TRANSFER', 'CRITICAL_BUSINESS', 'BACKGROUND'] as const;
export const PREFERENCES = ['BEST_QUALITY', 'LOW_LATENCY', 'LOW_LOSS', 'LOW_JITTER', 'CHEAPEST', 'HIGH_BANDWIDTH', 'MOST_STABLE', 'SPECIFIC_WAN', 'WAN_GROUP'] as const;
export const PREF_LABEL: Record<string, string> = {
  BEST_QUALITY: 'Melhor qualidade', LOW_LATENCY: 'Menor latência', LOW_LOSS: 'Menor perda', LOW_JITTER: 'Menor jitter', CHEAPEST: 'Mais barato',
  HIGH_BANDWIDTH: 'Maior banda', MOST_STABLE: 'Mais estável', SPECIFIC_WAN: 'Link específico', WAN_GROUP: 'Grupo de links',
};
