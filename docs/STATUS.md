# STATUS — FIREWALL CONTROL

> Leia este arquivo primeiro. Atualizado ao fim de cada marco.

**CURRENT MILESTONE:** M2/M3/M4 em paralelo (M0 e M1 concluídos)
**PRODUCT MODE:** OBSERVE_ONLY · **GATE:** ADOPTION_NOT_AUTHORIZED (todos os gates granulares fechados)

## DONE
- M0: discovery forense, ownership (`FIREWALL_OWNERSHIP_CONFLICT`), baseline v1 + v4 (módulos, listeners, manifesto), arqueologia
- M1: arquitetura canônica, adoption gate, matriz de standards (status do RFC Editor verificado em 2026-11-21)
- Core M4: modelo canônico, compilador nft (atômico, por tabela própria), validação/analyzer, simulador,
  importer read-only (SUPPORTED/OPAQUE), round-trip (4 tabelas custom EQUIVALENT; 6 Tailscale NOT_REPRESENTABLE),
  explicador de caminho sobre o snapshot real (policy routing incluído)
- Journal segmentado; collector read-only (allowlist de comandos)

## IN PROGRESS
- API (FastAPI) + auth/MFA/RBAC/audit (M2) · snapshot-helper (v4 §39) · motor de conformidade read-only

## PENDING
- Frontend: **só o código-fonte**; build exige npm (HARD STOP v4 §13/§14)
- LAB funcional local: exige módulo `veth` (não carregado) → **HARD STOP**
- Pacote .deb (build) · VPN model/dry-run (M7) · Geo/ASN dataset

## HARD STOPS (aguardando owner)
| ID | Pedido | Motivo |
|---|---|---|
| HS-1 | Carregar `veth` (LAB funcional local) | v4 §6/§8 |
| HS-2 | Build do frontend (npm install como usuário `fwctl-build`, ou build off-host) | v4 §13/§14 |
| HS-3 | Criar usuários de sistema / instalar o .deb / primeiro start de serviço | v4 §10 |

## EXTERNAL LAB STATUS
NOT AVAILABLE → QoS, proteção e RFC 9411: `PENDING_EXTERNAL_LAB`

## PRODUCTION MUTATIONS
Firewall/rotas/interfaces/tc/sysctl/VPN: **0**. Kernel modules: **5 carregados por autoload (INC-001)**, inativos.
Restarts não autorizados: 0.

## DECISIONS
- ClickHouse: `DEFERRED_BY_BUDGET` (3,7 GiB RAM). Histórico curto em SQLite (AnalyticsRepository).
- TLS: RFC 9846 substitui RFC 8446 (RFC Editor, jul/2026); o prompt cita 8446, a documentação oficial prevalece (v4 §115).
- Portas do produto: 127.0.0.1:8743 (nginx) e 127.0.0.1:8744 (api). Caddy mantém 80/443/9443/8181.
