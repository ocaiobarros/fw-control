# ARCHITECTURE_CANONICAL_SPEC — FIREWALL CONTROL

Status: v0.2 (Prompt Mestre v6; `ADOPTION_NOT_AUTHORIZED`). Fonte da verdade: **host operacional**.

> Atualização v4/v5: o processo único `fw-control-broker` foi dividido. `fw-control-snapshot-helper` (único com CAP_NET_ADMIN, listagens
> enumeradas via AF_UNIX), `fw-control-diagnostics` (futuro, CAP_NET_RAW) e `fw-control-broker-write` (**só LAB**, ausente do pacote
> do firewall real). Novo plano: **NETWORK ORCHESTRATION & SD-WAN** (ver §10). Detalhes: PRIVILEGE-BOUNDARY.md.

## 1. Planos

```
            ┌──────────────── CONTROL PLANE (sem root) ────────────────┐
 Browser ─► nginx 127.0.0.1:8743 ─► SPA React/TS (estático)             │
            │                  └──► fw-control-api (FastAPI/uvicorn     │
            │                        127.0.0.1:8744, user fw-control)   │
            │                          │  SQLite WAL control.db          │
            └──────────────────────────┼─────────────────────────────────┘
                     AF_UNIX (SO_PEERCRED) │ JSON tipado, 1 req/conn
            ┌─────────── PRIVILEGED OPERATIONS PLANE ───────────┐
            │ fw-control-broker (root, CAP_NET_ADMIN/NET_RAW/    │
            │ SYS_ADMIN p/ netns) /run/fw-control/broker.sock    │
            │  read.*  → produção (somente leitura)              │
            │  lab.*   → somente netns ^fwc-lab-                 │
            └────────────────────────────────────────────────────┘
            ┌─── NETWORK INTELLIGENCE / OBSERVABILITY ───┐
            │ fw-control-collector (CAP_NET_ADMIN só p/   │
            │ leitura de netlink; sem código de escrita)  │──► journal segmentado ──► consumidores
            └─────────────────────────────────────────────┘      (history.db rollups; ClickHouse opcional)
 DATA PLANE (externo ao produto): Netfilter/nftables · conntrack · routing · tc · VPN · DHCP/DNS
```

| Plano | Componente | Pode escrever no host? |
|---|---|---|
| Control | fw-control-api, nginx, SPA | Não (só `control.db`) |
| Privileged Ops | fw-control-broker | Somente LAB nesta fase |
| Data Plane | kernel + serviços existentes | — (não é software do produto) |
| Intelligence & Protection | collector, analyzers, (XDP no LAB) | Não |
| Observability/History | journal, history.db, ClickHouse opcional | Só os próprios arquivos |
| Persistence | control.db (SQLite WAL), backups | Só os próprios arquivos |
| Integrations | webhooks, syslog RFC 5424, IPFIX (futuro) | Não |

Nenhum banco nem API participa do caminho dos pacotes. Se a API/coletor/broker cair, o firewall segue igual.

## 2. Portas
Caddy ocupa 80/443/9443/8181. O produto usa **127.0.0.1:8743 (nginx)** e **127.0.0.1:8744 (api)**.
Acesso: `https://fwcontrol.inframais.srv.br` via Caddy existente (CHG-001) ou túnel `ssh -L 8743:127.0.0.1:8744`. Nenhuma regra de firewall é criada para expor a UI.
TLS: só com certificado do operador; sem self-signed automático. HSTS só com HTTPS válido.

## 3. Modelo de configuração
Estados: `OBSERVED → IMPORTED → CANDIDATE → STAGED → RUNNING`, mais `LAST_KNOWN_GOOD`, `ROLLED_BACK`, `FAILED`.
Fluxo: EDIT → CANDIDATE → VALIDATE → SIMULATE → DIFF → APPROVE (four-eyes opcional) → BACKUP → STAGE → APPLY →
VERIFY → COMMIT (commit-confirmed com watchdog; rollback automático para LKG).
Nesta fase APPLY só existe para `target = lab:<netns>`. Para `target = production`: `403 ADOPTION_NOT_AUTHORIZED`.

Drift: o collector calcula o hash canônico do ruleset de produção a cada ciclo; uma mudança vira `DRIFT_DETECTED`
(audit + alerta). O banco nunca "corrige" a produção.

## 4. Escopo
Cada objeto carrega `site_id`/`node_id` (default `local`/`fw-inframais`). Organization só como metadata.
Pronto para um futuro Firewall Control Manager separado (PostgreSQL, multi-tenant) — fora do appliance.

## 5. Renderização nftables
Uma tabela própria por alvo: `table inet fwcontrol` (+ `ip fwcontrol_nat`/`ip6` quando necessário).
Aplicação = **um** arquivo `nft -f` contendo `table inet fwcontrol {}` + `delete table inet fwcontrol` + definição completa
(substituição atômica de uma tabela; nunca `flush ruleset`). Toda regra leva `comment "fwc:<uuid-curto>"` para correlação.
Verificação prévia com `nft -c -f` dentro do netns.

## 6. Importer
`nft -j list ruleset` → modelo canônico por regra: `source_syntax`, `canonical`, `confidence (0–1)`,
`status ∈ {MANAGED_CANDIDATE, OPAQUE_UNMANAGED}`, `unsupported[]`. Tabelas de terceiros (Tailscale, fail2ban)
são classificadas por dono e nunca "convertidas". Round-trip: importar → renderizar → carregar no LAB → comparar
semanticamente (`nft -j` normalizado).

## 7. Segurança
Argon2id (argon2-cffi, m=64 MiB, t=3, p=1, calibrado no install); senhas ≥ 12 caracteres, checagem contra lista
de senhas comuns (NIST SP 800-63B). Bootstrap one-time (hash + `must_change_password`). TOTP (RFC 6238) obrigatório
para SUPER_ADMIN/NETWORK_ADMIN/SECURITY_ADMIN; recovery codes com hash. Sessões: token aleatório de 256 bits,
cookie `HttpOnly; SameSite=Strict; Secure` (quando HTTPS), rotação no login, idle 30 min, absoluto 12 h; CSRF por
double-submit header. Rate-limit de login. Audit append-only com hash-chain (evidência de adulteração, não imutabilidade).

## 8. Observabilidade
collector → journal segmentado (segmentos de 16 MiB, hard cap, cursor por consumidor, registro de gaps, estado de
pressão) → consumidores independentes. Circuit breakers por ordem de prioridade (Data Plane > Protection > Control >
Essential telemetry > Analytics > UI enrichment). Ausência de dado = `GAP`, nunca zero.

## 9. Health
Global `OPERATIONAL | DEGRADED | CRITICAL`, subsistemas: Data Plane (nft legível, conntrack respondendo, default route),
Control Plane (API, DB integrity), Observability (collector progredindo), History, Security Plane, Integrations.
Unidade ativa não conta como saudável: cada check testa a função real.

## 10. NETWORK ORCHESTRATION & SD-WAN PLANE (v5)

| Componente | Arquivo | Função |
|---|---|---|
| Modelo canônico | `fwcontrol/network.py` | WanLink (trânsito ≠ blocos roteados), LinkGroup (FAILOVER/LOAD_BALANCE/SDWAN + histerese), Vlan, Trunk, LanNetwork, Bond, ProbeSet (quorum, ≥ 2 alvos), QualityProfile, SdwanPolicy |
| Motor | `fwcontrol/sdwan.py` | quorum + BLACKHOLE/DNS_DEGRADED, janelas curta/média/longa, EWMA, máquina UP/DEGRADED/DOWN/RECOVERING/QUARANTINED, score 0–100 por perfil, ranking, peso efetivo = capacidade × qualidade × política |
| Explicador | `explain_steering` | "Por que usou este link?" com razões numéricas, nunca "IA escolheu" |
| Validação | `validate_network` | IP duplicado, overlap, gateway fora do trânsito, VLAN duplicada, MTU/PPPoE (POTENTIAL_MTU_BLACKHOLE), MSS, conflito DHCP, rp_filter strict + multi-WAN, colisão com Tailscale, caminho de gerência |
| Plano candidato | `generate_plan` | iproute2/nft gerados por intenção (tabelas 1001+, marks no byte baixo, prioridades 10000+; não colide com Tailscale), **nunca aplicado** |
| Probes | catálogo `data/probe_catalog.json` | resolvedores públicos documentados; SaaS = NOT_LOADED/NOT_PROBEABLE_DIRECTLY. Probes ativos: **HARD STOP** (tráfego para terceiros) |

Gates de networking independentes: INTERFACE_MANAGEMENT, VLAN_MANAGEMENT, WAN_LINK_MANAGEMENT, LAN_MANAGEMENT, STATIC_ROUTING,
POLICY_ROUTING, SDWAN_FAILOVER, SDWAN_LOAD_BALANCE, QOS, BONDING, BRIDGING, DHCP_SERVER, IPV6_RA_DHCPV6 — todos `False` em `gate.NETWORK_GATES`.
ECMP/load balance distribui **fluxos**; não agrega banda de um único fluxo (WAN_BONDING_OVERLAY é feature futura separada).
LINK FAILOVER ≠ SESSION PRESERVATION (sessões NAT de um link que caiu morrem).

## 11. Apply seguro (v6, UX)
Estado: PRECHECK → VALIDATING → SIMULATING → MANAGEMENT SAFETY CHECK → BACKUP → STAGING → APPLYING → VERIFYING →
WAITING_CONFIRMATION → COMMITTED | ROLLING_BACK → RESTORED. Implementado para LAB em `broker_write.LabTransaction`; o watchdog é um
timer transitório do systemd (`systemd-run --on-active`), independente de API/DB/browser. Lockout analyzer
(`changes.lockout_analysis`): OK / UNVERIFIED / HIGH_RISK / BLOCK_APPLY sobre o conjunto crítico (cliente web, sessões SSH, gerência configurada).
Risco: LOW/MEDIUM/HIGH/CRITICAL (`changes.risk`). Motivo obrigatório; four-eyes opcional (`FWC_FOUR_EYES=1`).
