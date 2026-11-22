# UI REALITY AUDIT

> Pacote **instalado** `fw-control 0.1.17`, browser real (Chromium headless/Playwright), login real com TOTP, 2026-11-21.
> Evidência: `/var/lib/fwctl-build/evidence/20261121-v0.1.17/` (desktop 1440×900 full-page, mobile 390×844, `results.json`). Todas as telas abrem no **OBSERVADO**
> (candidato/wizard ficam em aba secundária). Fonte dos dados = APIs `/observed/*`, `/vpn/*`, `/logs/*` (coletor somente leitura).

| Tela | Rota | HTTP | APIs chamadas (além de sessão/saúde/SSE) | Console | HTTP≥400 | "0 B" | Empty state | Screenshot |
|---|---|---|---|---|---|---|---|---|
| Dashboard (macro→micro) | `/` | 200 | `/api/v1/intel/top`, `/api/v1/observed/interfaces`, `/api/v1/observed/vpn`, `/api/v1/system/resources` | 0 | 0 | não | específico/ok | `desktop/dashboard.png` |
| Topologia | `/rede` | 200 | `/api/v1/network/ownership`, `/api/v1/topology` | 0 | 0 | não | específico/ok | `desktop/rede.png` |
| Interfaces | `/rede/interfaces` | 200 | `/api/v1/observed/interfaces` | 0 | 0 | não | específico/ok | `desktop/rede_interfaces.png` |
| Links de Internet | `/rede/links` | 200 | `/api/v1/observed/network` | 0 | 0 | não | específico/ok | `desktop/rede_links.png` |
| Redes Internas | `/rede/internas` | 200 | `/api/v1/observed/network` | 0 | 0 | não | específico/ok | `desktop/rede_internas.png` |
| VLANs | `/rede/vlans` | 200 | `/api/v1/observed/interfaces` | 0 | 0 | não | específico/ok | `desktop/rede_vlans.png` |
| Zonas | `/rede/zonas` | 200 | `/api/v1/observed/network` | 0 | 0 | não | específico/ok | `desktop/rede_zonas.png` |
| Routing | `/rede/routing` | 200 | `/api/v1/observed/routes` | 0 | 0 | não | específico/ok | `desktop/rede_routing.png` |
| Policy Routing | `/rede/policy-routing` | 200 | `/api/v1/configs`, `/api/v1/observed/routes` | 0 | 0 | não | específico/ok | `desktop/rede_policy-routing.png` |
| Ownership | `/rede/avancado` | 200 | `/api/v1/network/ownership`, `/api/v1/network/probe-catalog` | 0 | 0 | não | específico/ok | `desktop/rede_avancado.png` |
| Firewall → Rules | `/firewall` | 200 | `/api/v1/observed/firewall` | 0 | 0 | não | específico/ok | `desktop/firewall.png` |
| Objetos | `/objetos` | 200 | `/api/v1/observed/firewall` | 0 | 0 | não | específico/ok | `desktop/objetos.png` |
| NAT (legado) | `/nat` | 200 | `/api/v1/observed/nat` | 0 | 0 | não | específico/ok | `desktop/nat.png` |
| Proteção | `/protecao` | 200 | `/api/v1/observed/protection` | 0 | 0 | sim (contador real = 0) | específico/ok | `desktop/protecao.png` |
| QoS | `/qos` | 200 | `/api/v1/observed/qos` | 0 | 0 | sim (contador real = 0) | específico/ok | `desktop/qos.png` |
| VPN → Overview | `/vpn` | 200 | `/api/v1/observed/vpn` | 0 | 0 | não | específico/ok | `desktop/vpn.png` |
| Conexões | `/sessoes` | 200 | `/api/v1/observed/sessions` | 0 | 0 | não | específico/ok | `desktop/sessoes.png` |
| Top Talkers | `/inteligencia` | 200 | `/api/v1/intel/top` | 0 | 0 | não | específico/ok | `desktop/inteligencia.png` |
| Geo | `/geo` | 200 | `/api/v1/intel/geo` | 0 | 0 | não | específico/ok | `desktop/geo.png` |
| ASN | `/asn` | 200 | `/api/v1/intel/asn` | 0 | 0 | não | específico/ok | `desktop/asn.png` |
| Incidentes | `/incidentes` | 200 | `/api/v1/observability/collector-errors`, `/api/v1/observed/drift` | 0 | 0 | não | específico/ok | `desktop/incidentes.png` |
| Forense | `/forense` | 200 | — | 0 | 0 | não | específico/ok | `desktop/forense.png` |
| Conformidade | `/conformidade` | 200 | `/api/v1/compliance/observations` | 0 | 0 | não | específico/ok | `desktop/conformidade.png` |
| Logs | `/logs` | 200 | `/api/v1/logs/host`, `/api/v1/logs/host/units` | 0 | 0 | não | específico/ok | `desktop/logs.png` |
| Histórico | `/historico` | 200 | `/api/v1/configs` | 0 | 0 | não | específico/ok | `desktop/historico.png` |
| Aprovações | `/aprovacoes` | 200 | `/api/v1/approvals` | 0 | 0 | não | específico/ok | `desktop/aprovacoes.png` |
| Usuários | `/usuarios` | 200 | `/api/v1/roles`, `/api/v1/users` | 0 | 0 | não | específico/ok | `desktop/usuarios.png` |
| Auditoria | `/auditoria` | 200 | `/api/v1/audit`, `/api/v1/audit/verify` | 0 | 0 | não | específico/ok | `desktop/auditoria.png` |
| Sistema | `/sistema` | 200 | `/api/v1/system/resources` | 0 | 0 | não | específico/ok | `desktop/sistema.png` |
| Firewall → nat | `/firewall/nat` | 200 | `/api/v1/observed/firewall` | 0 | 0 | sim (contador real = 0) | específico/ok | `desktop/firewall_nat.png` |
| Firewall → mangle | `/firewall/mangle` | 200 | `/api/v1/observed/firewall` | 0 | 0 | não | específico/ok | `desktop/firewall_mangle.png` |
| Firewall → raw | `/firewall/raw` | 200 | `/api/v1/observed/firewall` | 0 | 0 | não | específico/ok | `desktop/firewall_raw.png` |
| Firewall → services | `/firewall/services` | 200 | `/api/v1/observed/firewall` | 0 | 0 | não | específico/ok | `desktop/firewall_services.png` |
| Firewall → address-lists | `/firewall/address-lists` | 200 | `/api/v1/observed/firewall` | 0 | 0 | não | específico/ok | `desktop/firewall_address-lists.png` |
| Firewall → connections | `/firewall/connections` | 200 | `/api/v1/observed/firewall`, `/api/v1/observed/sessions` | 0 | 0 | não | específico/ok | `desktop/firewall_connections.png` |
| Firewall → explicar | `/firewall/explicar` | 200 | `/api/v1/observed/firewall`, `/api/v1/observed/interfaces` | 0 | 0 | não | específico/ok | `desktop/firewall_explicar.png` |
| VPN → clients | `/vpn/clients` | 200 | `/api/v1/observed/vpn` | 0 | 0 | não | específico/ok | `desktop/vpn_clients.png` |
| VPN → sessions | `/vpn/sessions` | 200 | `/api/v1/observed/vpn` | 0 | 0 | não | específico/ok | `desktop/vpn_sessions.png` |
| VPN → certificates | `/vpn/certificates` | 200 | `/api/v1/observed/vpn` | 0 | 0 | não | específico/ok | `desktop/vpn_certificates.png` |
| VPN → ca | `/vpn/ca` | 200 | `/api/v1/observed/vpn` | 0 | 0 | não | específico/ok | `desktop/vpn_ca.png` |
| VPN → revocation | `/vpn/revocation` | 200 | `/api/v1/observed/vpn` | 0 | 0 | não | específico/ok | `desktop/vpn_revocation.png` |
| VPN → server | `/vpn/server` | 200 | `/api/v1/observed/vpn` | 0 | 0 | não | específico/ok | `desktop/vpn_server.png` |

**Resumo:** 42/42 rotas HTTP 200 · **0 erros de console** · **0 respostas ≥ 400** · nenhum empty state genérico.
"0 B" aparece só onde existe contador real zerado (regra/qdisc com `counter` presente e sem tráfego) — nunca para dado não contabilizado
(conntrack sem accounting mostra `N/A`).
