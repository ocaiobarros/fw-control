# SDWAN-UX

- **Links de Internet:** WanCards com gauge **somente** quando há medição; caso contrário "SEM MEDIÇÃO" (probes ativos aguardam autorização).
  Prioridade por drag-and-drop dentro de grupos STATIC_PRIORITY; em DYNAMIC_QUALITY o arraste é desabilitado com explicação.
- **Qualidade dos Links:** tabela (rank, status, quality, latência, jitter, perda, disponibilidade, capacidade, custo) com animação de
  reordenação; cards BEST LINK NOW / BEST REALTIME / BEST BULK / CHEAPEST HEALTHY; timeline de failover (vazia ≠ sem falhas).
- **SD-WAN:** visão React Flow (Internet → links → SD-WAN Engine → Firewall → LAN/VLANs; arestas tracejadas = sem dados), políticas
  ordenáveis (origem, aplicação/perfil, preferência, link/grupo específico, fallback), grupos com histerese, health checks com quorum
  (mínimo de 2 alvos externos).
- **"Por que usou este link?":** link escolhido, tabela, nexthop, NAT, stickiness por conntrack mark, motivo com números e lista de candidatos
  com elegibilidade — nunca "a IA escolheu".
- Mensagens fixas: ECMP distribui fluxos (não agrega banda de um fluxo); LINK FAILOVER ≠ SESSION PRESERVATION.
- Perfis exatamente como no backend: REALTIME_VIDEO, VOICE, COLLABORATION, WEB, DNS, BULK_TRANSFER, CRITICAL_BUSINESS, BACKGROUND.
