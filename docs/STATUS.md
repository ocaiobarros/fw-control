# STATUS — FIREWALL CONTROL

> Leia este arquivo primeiro. Prompt vigente: `docs/prompts/FIREWALL_CONTROL_ENTERPRISE_PROMPT_v6.md`.

**CURRENT MILESTONE:** M8 (pacote/instalador OBSERVE_ONLY) — aguardando hard stops do owner
**PRODUCT MODE:** OBSERVE_ONLY · **GATE:** ADOPTION_NOT_AUTHORIZED (todos os gates de firewall e networking fechados)

## DONE
- M0 discovery (ownership MULTIPLE_MANAGERS, arqueologia, baselines v1/v4) · M1 arquitetura v0.2, adoption gates granulares, STANDARDS-MATRIX (117 entradas, RFC Editor 2026-11-21)
- M2 API: Argon2id (concorrência limitada), TOTP obrigatório p/ papéis privilegiados, recovery codes HMAC one-time, sessões rotativas,
  CSRF, rate-limit (429), RFC 9457, RBAC hierárquico, reauth com TOTP, auditoria append-only + hash chain incremental
- M3 collector sem privilégio + snapshot-helper (CAP_NET_ADMIN isolada, ops enumeradas, saída limitada) · viewers observados
- M4 modelo canônico, compilador nft (atômico, teto de regras), analyzer, simulador, importer (SUPPORTED/OPAQUE),
  round-trip (4 EQUIVALENT / 6 NOT_REPRESENTABLE), explicador de caminho na produção (policy routing incluído), conformidade read-only
- M5 (offline) broker de escrita só-LAB com commit-confirmed + watchdog independente; lab/up.sh/down.sh
- M6 journal segmentado, histórico curto SQLite (AnalyticsRepository), SSE agregado limitado
- M7 VPN: observação + dry-run fiel ao `mooo-vpn`
- Networking/SD-WAN (v5): modelo, motor de qualidade/histerese, explicador "por que este link", validação, plano candidato
- M8 `.deb` (sem broker de escrita), units endurecidas, nginx loopback, SBOM CycloneDX
- Revisão de segurança independente: 13 achados corrigidos com testes de regressão (66 testes no total)

## IN PROGRESS
- Frontend: passada de UX (design system, react-query, dnd-kit, apply seguro) — código-fonte; não compilado

## HARD STOPS (aguardando owner)
| ID | Pedido | Motivo |
|---|---|---|
| HS-1 | Carregar `veth` (LAB funcional local) | v4 §6/§8 |
| HS-2 | Build do frontend (npm) — off-host ou usuário `fwctl-build` | v4 §13/§14 |
| HS-3 | Criar usuário `fw-control`, instalar o .deb, primeiro start, listeners 127.0.0.1:8743/8744 | v4 §10 |
| HS-4 | Probes SD-WAN ativos (tráfego para terceiros) | v4 §10 |

## EXTERNAL LAB STATUS
NOT AVAILABLE → QoS, proteção, RFC 9411, SD-WAN real, escala 1000 interfaces: `PENDING_EXTERNAL_LAB`

## PRODUCTION MUTATIONS
Firewall/rotas/interfaces/tc/sysctl/VPN/listeners/config manifest: **0** (último compare: NO UNAUTHORIZED CHANGE).
Kernel modules: +5 por autoload (INC-001), inativos. Restarts não autorizados: 0.

## DECISIONS
ClickHouse DEFERRED_BY_BUDGET · TLS = RFC 9846 (8446 obsoleta) · portas 127.0.0.1:8743/8744 · Caddy intocado.
