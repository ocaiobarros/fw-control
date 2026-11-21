# STATUS — FIREWALL CONTROL

> Leia este arquivo primeiro. Prompt vigente: `docs/prompts/FIREWALL_CONTROL_ENTERPRISE_PROMPT_v6.md`.

**CURRENT MILESTONE:** M8 concluído — fw-control 0.1.3 INSTALADO e em execução (OBSERVE_ONLY)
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

## INSTALADO (2026-11-21, autorização do owner HS-2/HS-3)
- Build do frontend como `fwctl-build` (npm --ignore-scripts, nice/ionice/MemoryMax): tsc 0 erros, vitest 23/23, audit 0 high
- `fw-control` 0.1.3: usuário `fw-control`, units habilitadas (snapshot-helper.socket, collector, history, api), admin bootstrap criado
- Acesso: https://fwcontrol.inframais.srv.br (Caddy existente, tls internal, só LAN/VPN/Tailscale; autorizado pelo owner 2026-11-21)
- Alternativa: `ssh -L 8743:127.0.0.1:8744 <usuario>@<firewall>` → http://127.0.0.1:8743 (a API serve a SPA)
- Prova pós-instalação: única diferença = listener autorizado `127.0.0.1:8744` (POST-INSTALL-20261121T180210)

## HARD STOPS (aguardando owner)
| ID | Pedido | Motivo |
|---|---|---|
| HS-1 | Carregar `veth` (LAB funcional local) | v4 §6/§8 |
| HS-2 | ~~Build do frontend~~ | **AUTORIZADO e concluído** |
| HS-3 | ~~Instalar/iniciar~~ | **AUTORIZADO e concluído** (listener único 127.0.0.1:8744) |
| HS-4 | Probes SD-WAN ativos (tráfego para terceiros) | v4 §10 |

## EXTERNAL LAB STATUS
NOT AVAILABLE → QoS, proteção, RFC 9411, SD-WAN real, escala 1000 interfaces: `PENDING_EXTERNAL_LAB`

## PRODUCTION MUTATIONS
Firewall: **1 mudança autorizada** (CHG-002, 20261121T191204: INVALID drop no forward + rate limit no log WAN; ver runbooks/CHG-002-invalid-e-log.md).
Rotas/interfaces/tc/sysctl/VPN/módulos: **0**. Config manifest: +Caddyfile (bloco fwcontrol) e +unbound fwcontrol.conf,
autorizados pelo owner (CHG-001, 20261121T190726; reload gracioso do Caddy, registro unbound em runtime sem reload). Listeners: +1 autorizado (127.0.0.1:8744). Ver INC-002 (processo).
Kernel modules: +5 por autoload (INC-001), inativos. Restarts não autorizados: 0.

## DECISIONS
ClickHouse DEFERRED_BY_BUDGET · TLS = RFC 9846 (8446 obsoleta) · API 127.0.0.1:8744 · publicação via Caddy existente (bloco próprio, demais sites intocados; ver runbooks/publicacao-caddy.md).
