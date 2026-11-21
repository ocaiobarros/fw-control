# LAB-QUALIFICATION

| Escopo | Onde | Estado |
|---|---|---|
| Modelo, compilador, analyzer, simulador, importer, explicador, SD-WAN, API, broker LAB (kernel simulado) | testes offline `backend/tests` (56) | **PASS** |
| Sintaxe nft do candidato | `unshare --net nft -c` com guarda de módulos | **PASS** (módulos necessários já carregados; ver INC-001) |
| Round-trip das tabelas custom da produção | `unshare --net` (tabela carregada em netns descartável) | **EQUIVALENT** ×4; Tailscale NOT_REPRESENTABLE ×6 |
| LAB funcional (veth/netns): allow/drop/reject, stateful, ICMP/ICMPv6, PMTUD, NAT, hairpin, apply/rollback real | `lab/up.sh` | **BLOCKED — HS-1** (módulo `veth` não carregado) |
| Carga, proteção (SYN/UDP/ICMP), QoS, conntrack pressure, RFC 9411, SD-WAN real, escala 1000 interfaces | LAB externo | **PENDING_EXTERNAL_LAB** |
| E2E de browser (Playwright) | máquina de build com browser | **PENDING** (HS-2) |

Testes LAB definidos (IDs referenciados na matriz): LAB-FW-STATEFUL, LAB-FW-INVALID, LAB-IPV4-PMTUD, LAB-IPV6-PMTUD, LAB-IPV6-ND,
LAB-NAT-UDP, LAB-NAT-TCP, LAB-NAT-ICMP, LAB-DNS-UDP, LAB-DNS-TCP. Nenhum deles foi marcado PASS sem execução.
