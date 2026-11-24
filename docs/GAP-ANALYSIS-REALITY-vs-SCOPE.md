# GAP ANALYSIS — REALIDADE vs ESCOPO (Correção de rumo executiva)

> Gerado em 2026-11-21 (antes de qualquer edição de código desta missão). Atualizar ao final de cada bloco.
> Escopo: requisitos da "CORREÇÃO DE RUMO EXECUTIVA" (itens 1–118). Features congeladas (SD-WAN, probes, qualidade de links,
> load balancing, failover, bonding, novos módulos) **fora** desta matriz.

## Baseline

| Item | Valor |
|---|---|
| Versão instalada | `fw-control 0.1.4` (dpkg: install ok installed) |
| Source HEAD | `dd25926` (develop) |
| Pacote atual | `dist/fw-control_0.1.4_all.deb` |
| Serviços | api, collector, history, snapshot-helper.socket = active |
| Backend tests | 69 passed (`pytest -m "not lab"`) |
| Frontend tests | 23 passed (vitest, 4 arquivos) |
| Browser | Playwright 1.48.2 presente em `/var/lib/fwctl-build/work/frontend`, **sem navegador baixado** → BLOCKED (download de Chromium = hard stop, aguarda owner) |
| Fingerprint | `PRE-REALITY-20261121T204602` vs `POST-CHG002-20261121T191204` → `NO UNAUTHORIZED CHANGE` |

## Fatos observados no host (somente leitura, 2026-11-21 ~20:46 local)

| Fato | Valor | Fonte |
|---|---|---|
| `net.netfilter.nf_conntrack_acct` | **0 (OFF)** | /proc/sys |
| `nf_conntrack_udp_timeout` / `_stream` | **30 s** / 120 s | /proc/sys |
| conntrack count / max | 443 / 65536 | /proc/sys |
| enp1s0 | `DOWN`, flags `NO-CARRIER,…,UP` → **carrier down** (administrativamente UP) | `ip -br link` |
| Interfaces | enp3s0, enp4s0, enp4s0.20, enp4s0.30, tun0, tailscale0 (UP/UNKNOWN) | `ip -br link` |
| Tabelas de rota | main 16 · **52 (Tailscale) 28** · local 29 | `ip route show table all` |
| `link-watch-inframais.sh` | presente em /usr/local/sbin (7606 B), **sem unit/timer/cron** | ls, systemctl, /etc/cron* |
| `config.drift` | **96 eventos** em ~1h34 (23:12Z→00:46Z), payload só `{current, baseline}` (hashes) | history.db |
| `collector.error` | 16× `Permission denied` (link.stats e geral) 21:58–21:59Z; 1× `snapshot op sysctl failed: -9` 23:54Z | journal seg-000001 |

## Matriz

Legenda: S=SOURCE_EXISTS · A=API_EXISTS · RD=REAL_DATA · M=MENU · R=ROUTE · BR=BROWSER_RENDER · T=AUTOMATED_TEST · PK=PACKAGE_INSTALLED.
Nenhum requisito de UI pode ser PASS enquanto BR estiver BLOCKED.

### P0 — Verdade dos dados

| ID | FEATURE (item) | S | A | RD | M/R | BR | T | PK | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P0-01 | Detectar nf_conntrack_acct (8) | Y | Y | Y | – | – | Y | Y | PASS | host: acct=0 → observed/accounting.json state=OFF, 362 fluxos; 0.1.5 instalada; browser real 20261121-v0.1.5 (0 console/0 HTTP≥400, sem "0 B" em 29 rotas) | – |
| P0-02 | Top por sessões quando acct OFF + aviso (8,38) | Y | Y | Y | Y | Y | Y | Y | PASS | Dashboard/Top Talkers ordenados por sessões, badge "bytes N/A"; 0.1.5 instalada; browser real 20261121-v0.1.5 (0 console/0 HTTP≥400, sem "0 B" em 29 rotas) | – |
| P0-03 | bytes = N/A, nunca 0 B (8,39) | Y | Y | Y | Y | Y | Y | Y | PASS | results.json shows_zero_bytes=false em todas as rotas; 0.1.5 instalada; browser real 20261121-v0.1.5 (0 console/0 HTTP≥400, sem "0 B" em 29 rotas) | – |
| P0-04 | Testes acct ON/OFF (9) | – | – | – | – | Y | Y | Y | PASS | test_accounting.py (12), accounting.test.tsx (3), visual-qualification.spec.ts (0 B) | – |
| P0-05 | Drift: EXPECTED/UNEXPECTED/UNKNOWN_ORIGIN (10-13) | Y | Y | Y | Y | Y | Y | Y | PASS | drift.py classify; Incidentes; test_drift.py; 0.1.12 instalada; browser 20261121-v0.1.12 (42 rotas, 0 console/HTTP) | – |
| P0-06 | Writers por discovery real, sem hardcode (11) | Y | Y | Y | Y | Y | Y | Y | PASS | descoberta por PROCESSO via kernel: registros NETFILTER_CFG (auditd) unidos ao SYSCALL do evento → executável, processo-pai, lançado por serviço ou sessão de login, usuário; alterações em netns isolado (unshare/nsenter) separadas; sockets NETLINK_NETFILTER abertos (/proc/net/netlink → pid/unit). Padrão por nome de tabela mantido só como INFERRED para tabelas sem alteração na janela. audit_writers.py; test_audit_writers.py (4) + test_writers_qos_api.py; 0.1.20 instalada, dados reais (mooo_input ← /usr/sbin/nft ← bash, sessão suporte, 21/11 22:52:36 = CHG-003); browser v0120-writers (0 console/0 HTTP≥400). Limite: janela = audit.log + audit.log.1; depende do auditd ativo | – |
| P0-07 | Drift com BEFORE/AFTER e objetos alterados (14) | Y | Y | Y | Y | Y | Y | Y | PASS | diff por objeto (regras +/−, reordenação, objetos criados/removidos) em ruleset e rotas; DiffView unificado/lado a lado; BEFORE do baseline legado declarado indisponível | – |
| P0-08 | Dedup (occurrences/first/last) (15) | Y | Y | Y | Y | Y | Y | Y | PASS | grupos por assinatura; 216 eventos legados consolidados; test_same_drift_repeated_is_deduplicated | – |
| P0-09 | Testes do drift (7 cenários) (16) | – | – | – | – | – | Y | Y | PASS | test_drift.py: known manager, unknown, repeated, resolved, multiple, reorder, route change | – |
| P0-10 | DATA_PLANE_HEALTH ≠ MANAGEABILITY (17-20) | Y | Y | Y | – | Y | Y | Y | PASS | /system/health.dimensions; MULTIPLE_MANAGERS/drift/opaque → MANAGEABILITY ATTENTION; data plane só ATTENTION por enp1s0 sem carrier; test_health.py (5) | – |
| P0-11 | Health UI em 4 dimensões (21) | Y | Y | Y | Y | Y | Y | Y | PASS | HealthStrip (Data/Mgmt/Obs/Ctrl) com popover de checagens; derive.test.ts; screenshot dashboard | – |
| P0-12 | Rotas agrupadas por tabela, main primeiro (22) | Y | Y | Y | Y | Y | Y | Y | PASS | RoutingPage: grupos main→52→local; família pelo endereço (test_route_family_from_address); 0.1.10 instalada; browser 20261121-v0.1.10 (42 rotas, 0 console/HTTP) | – |
| P0-13 | Table 52 Tailscale recolhível (23) | PASS | grupo 'Tailscale — table 52' recolhido por padrão; routing.test.ts (DEFAULT_COLLAPSED, ordem main→52→local); 0.1.18 instalada; browser 20261121-v0.1.18 (42 rotas, 0 console/HTTP) | – |
| P0-14 | Filtros table/family/proto/iface/type/source (24) | PASS | groupRoutes (função testada usada pela tela); routing.test.ts; 0.1.18 instalada; browser 20261121-v0.1.18 (42 rotas, 0 console/HTTP) | – |
| P0-15 | Detalhe: prefix/gw/dev/src/metric/proto/table/scope/type (25) | Y | Y | Y | Y | Y | Y | Y | PASS | API com scope/prefsrc/flags; drawer de rota; 0.1.10 instalada; browser 20261121-v0.1.10 (42 rotas, 0 console/HTTP) | – |

### A — Incidentes / Forense

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| A-01 | Drift no forense com diff, atribuição, ocorrências, timeline (26) | PASS | Incidentes (drawer com diff/gerenciador/ocorrências/primeiro/último) + Forense (timeline agrupada); 0.1.12 instalada; browser 20261121-v0.1.12 (42 rotas, 0 console/HTTP) | – |
| A-02 | Investigar collector.error (27) | PASS | causas: Permission denied pré-0.1.3 (não recorre); rc=-9 falso erro corrigido em 0.1.7; exibidas na UI | – |
| A-03 | Classificar RESOLVED/ACTIVE/UNKNOWN (28) | PASS | /observability/collector-errors + cards em Incidentes | – |

### C — Conformidade

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| C-01 | Nenhum PASS sem evidência (29) | PASS | C-FW-03 sem PASS duplo; ICMP NAT = UNKNOWN até LAB; OpenVPN derivado da config observada; test_compliance_rules.py; 0.1.17 instalada; browser 20261121-v0.1.17 (42 rotas, 0 console/HTTP); docs/UI-REALITY-AUDIT.md | – |
| C-02 | PASS_OBSERVED vs PASS_BEHAVIORAL (30) | PASS | estado PASS_BEHAVIORAL no motor e na UI (nenhum item o atinge sem LAB, por desenho) | – |
| C-03 | RFC 4787 REQ-5 com udp_timeout=30 s → POTENTIAL_DEVIATION (31) | PASS | rule_nat_udp: observado 30 s × requisito 120 s, impacto descrito; host não alterado | – |
| C-04 | Teste por regra (input/evidence/expected) (32) | PASS | test_compliance_rules.py | – |

### D — Auditoria / IP real

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| D-01 | IP real atrás do proxy (33) | PASS | Caddy envia X-Real-IP {remote_host} e remove XFF; API aceita só de 127.0.0.1; auditoria mostra 192.168.50.11 (VPN) | – |
| D-02 | Trusted proxy só local (34) | PASS | TRUSTED_PROXIES={127.0.0.1,::1}; test_untrusted_peer_cannot_spoof | – |
| D-03 | client_ip_real + proxy_ip em todo evento (35) | PASS | coluna audit.proxy_ip (migração 8), hash compatível; test_proxy_chain_and_mfa_enroll_ip | – |
| D-04 | IP em user.mfa.enroll (36) | PASS | eventos sem IP herdam o IP real da requisição (logout/mfa/recovery) | – |
| D-05 | Explicar 172.16.0.1 / 127.0.0.1 (37) | PASS | 127.0.0.1 = acesso direto local (túnel/testes); 172.16.0.1 = o próprio firewall via Caddy; vazio = CLI; Auditoria classifica a origem | – |

### E — Inteligência / Sessões

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| E-01 | "Por bytes" indisponível sem acct; default sessões (38) | PASS | Top Talkers: Por sessões default, Por bytes desabilitado com motivo; 0.1.5 instalada; browser real 20261121-v0.1.5 (0 console/0 HTTP≥400, sem "0 B" em 29 rotas) | – |
| E-02 | N/A em vez de 0 B (39) | PASS | ctBytes() nas 6 ocorrências; nenhum "0 B" no browser | – |

### P1 — Toda tela abre no observado

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| P1-01 | Páginas operacionais abrem no OBSERVADO (40) | PASS | todas as telas operacionais abrem no observado (Objetos e QoS incluídos); 0.1.17 instalada; browser 20261121-v0.1.17 (42 rotas, 0 console/HTTP); docs/UI-REALITY-AUDIT.md | – |
| P1-02 | Header OBSERVADO/CANDIDATO/DIFF + OBSERVE ONLY (41) | PASS | badges observado/candidato/diff (→ Histórico) + OBSERVE ONLY na topbar; 0.1.18 instalada; browser 20261121-v0.1.18 (42 rotas, 0 console/HTTP) | – |
| P1-03 | Firewall agrupado table/family/chain/hook (42) | PASS | rules_view + RulesExplorer (grupos por chain em ordem de avaliação); test_rules_view.py; 0.1.10 instalada; browser 20261121-v0.1.10 (42 rotas, 0 console/HTTP) | – |
| P1-04 | Visão humana Source/Dest/Service/Action/Counters/Chain/Origin (43) | PASS | colunas Ação/Proto/Origem/Sport/Destino/Dport/In/Out/Estado/Pacotes/Bytes + frase humana no drawer | – |
| P1-05 | Políticas default INPUT/FORWARD/OUTPUT (44) | PASS | PolicyStrip com semântica netfilter (drop em qualquer base chain = final; sem chain = accept implícito); test_default_policies_netfilter_semantics | – |
| P1-06 | Origem por regra com evidência (incl. UFW) (45) | PASS | manager por regra a partir do prefixo da chain (ufw-*, ts-*, f2b-*, …) ou do dono da tabela, com evidência no drawer; test_per_rule_origin_from_chain_prefix | – |
| P1-07 | OPAQUE_UNMANAGED com raw só em Avançado (46) | PASS | badge OPQ + motivos; raw só no colapsável Avançado do drawer; test_opaque_rules_keep_raw_and_reason | – |
| P1-08 | Counters só quando disponíveis (47) | PASS | packets/bytes do counter nft ou N/A; test_counters_never_invented | – |
| P1-09 | Zonas inferidas + badge INFERRED (48-49) | PASS | WAN/LAN/VLAN20/VLAN30/VPN/TAILSCALE com evidência + tooltip INFERRED; 0.1.11 instalada; browser 20261121-v0.1.11 (42 rotas, 0 console/HTTP); test_network_view.py | – |
| P1-10 | Links de Internet observados (50) | PASS | enp3s0: carrier, admin, IP, DHCP, gateway 192.168.0.1, rota default métrica 100, MTU; 0.1.11 instalada; browser 20261121-v0.1.11 (42 rotas, 0 console/HTTP); test_network_view.py | – |
| P1-11 | enp1s0 DOWN explicado (51) | PASS | 'Interfaces físicas sem papel comprovado': enp1s0 DOWN, carrier down, admin UP; 0.1.11 instalada; browser 20261121-v0.1.11 (42 rotas, 0 console/HTTP); test_network_view.py | – |
| P1-12 | link-watch legado detectado (52) | PASS | arquivo lido (não executado), unit/cron verificados → dormant; resumo do cabeçalho e tabelas 101/102; 0.1.11 instalada; browser 20261121-v0.1.11 (42 rotas, 0 console/HTTP); test_network_view.py | – |
| P1-13 | Redes internas observadas (53) | PASS | CIDR/gateway local/zona por segmento (LAN, VLAN20, VLAN30, VPN); 0.1.11 instalada; browser 20261121-v0.1.11 (42 rotas, 0 console/HTTP); test_network_view.py | – |
| P1-14 | Quem serve DHCP/DNS (54) | PASS | /proc (sem privilégio): dhcpd pid/config/unit — sinaliza 'fora de unit systemd' (session-7545.scope); unbound.service; test_dhcp_process_outside_systemd_is_flagged; 0.1.18 instalada; browser 20261121-v0.1.18 (42 rotas, 0 console/HTTP) | – |
| P1-15 | Interceptação DNS :53 (55) | PASS | REDIRECT tcp,udp/53 em enp4s0,enp4s0.20,enp4s0.30 (mooo_emerg/emerg_pre #2) exibido em Redes Internas; 0.1.11 instalada; browser 20261121-v0.1.11 (42 rotas, 0 console/HTTP); test_network_view.py | – |
| P1-16 | Objetos observados (sets/ipsets) (56) | PASS | sets nft listados (0 no host); ipset: módulo ip_set não carregado (lido de /proc/modules, sem executar ipset) | – |
| P1-17 | Empty state de objetos (57) | PASS | "Nenhuma address list (set nftables) foi identificada no ruleset atual" + motivo + próximo passo; browser | – |
| P1-18 | Proteção com métricas reais (58) | PASS | /observed/protection (conntrack, INVALID/drop acumulados, erros por interface, regras DROP com contador, bans f2b); 0.1.17 instalada; browser 20261121-v0.1.17 (42 rotas, 0 console/HTTP); docs/UI-REALITY-AUDIT.md | – |
| P1-19 | Sem UNDER_ATTACK falso (59) | PASS | 'Classificação de ameaça não habilitada' explícito; nenhum estado de ataque inferido | – |
| P1-20 | QoS observado (qdisc/class/filter) (60) | PASS | op tc.perif no helper: interfaces lidas do kernel (/sys/class/net, regex), argv fixo só `show` (class, filter, filter ingress); falha de leitura = UNKNOWN (nunca 0); 8/8 interfaces lidas: 0 classes, 0 filtros; test_helper (tc.perif) + test_writers_qos_api; 0.1.20 instalada; browser v0120-writers | – |
| P1-21 | Empty state QoS (61) | PASS | 'Nenhuma política QoS/Traffic Control observada nesta interface' | – |

### B — Logs

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| B-01 | Visualizador journald READ ONLY (62) | PASS | hostlog.py + /logs/host(+units); ring 2×4 MiB; ≤500/página, varredura ≤60k, timeout 2 s; test_hostlog.py; 0.1.12 instalada; browser 20261121-v0.1.12 (42 rotas, 0 console/HTTP) | – |
| B-02 | Abas Host / Telemetria interna (63) | PASS | hostlog.py + /logs/host(+units); ring 2×4 MiB; ≤500/página, varredura ≤60k, timeout 2 s; test_hostlog.py; 0.1.12 instalada; browser 20261121-v0.1.12 (42 rotas, 0 console/HTTP) | – |
| B-03 | Units descobertas (64) | PASS | hostlog.py + /logs/host(+units); ring 2×4 MiB; ≤500/página, varredura ≤60k, timeout 2 s; test_hostlog.py; 0.1.12 instalada; browser 20261121-v0.1.12 (42 rotas, 0 console/HTTP) | – |
| B-04 | Filtros unit/severidade/período/texto/boot (65) | PASS | hostlog.py + /logs/host(+units); ring 2×4 MiB; ≤500/página, varredura ≤60k, timeout 2 s; test_hostlog.py; 0.1.12 instalada; browser 20261121-v0.1.12 (42 rotas, 0 console/HTTP) | – |
| B-05 | Paginação no servidor (66) | PASS | hostlog.py + /logs/host(+units); ring 2×4 MiB; ≤500/página, varredura ≤60k, timeout 2 s; test_hostlog.py; 0.1.12 instalada; browser 20261121-v0.1.12 (42 rotas, 0 console/HTTP) | – |
| B-06 | Limites max entries/timeout/janela (67) | PASS | hostlog.py + /logs/host(+units); ring 2×4 MiB; ≤500/página, varredura ≤60k, timeout 2 s; test_hostlog.py; 0.1.12 instalada; browser 20261121-v0.1.12 (42 rotas, 0 console/HTTP) | – |

### F / G — Sistema, Histórico, Aprovações

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| F-01 | Sem gate duplicado (68) | PASS | gate_catalog: QOS uma vez; test_gate_catalog_unique_and_future_marked | – |
| F-02 | Gates futuros = FUTURE (69) | PASS | SD-WAN/bonding/bridging/QoS/XDP = FUTURE na tela Sistema | – |
| G-01 | Empty state explicado (70) | PASS | Aprovações/Histórico explicam OBSERVE_ONLY | – |
| G-02 | "O que vai aparecer aqui" (71) | PASS | solicitação, diff, solicitante, aprovador, status e resultado | – |

### P2 — UX

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| P2-01 | Hostname completo + tooltip (72) | PASS | 0.1.6 instalada: hostname completo "fw-inframais" + tooltip com node_id; browser 20261121-v0.1.6 | – |
| P2-02 | Usuário truncado + tooltip (73) | PASS | TopBar truncate + title/tooltip; visto no browser instalado | – |
| P2-03 | Empty states com motivo + próximo passo (74) | PASS | browser 0.1.17: nenhum empty state genérico em 42 rotas | – |
| P2-04 | Sem "sem dados"/"Nenhum registro" genérico (75) | PASS | idem (verificado automaticamente no spec) | – |

### H / I / P3

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| H-01 | Não carregar veth/br_netfilter (76,79) | PASS (restrição) | `lsmod` sem veth/br_netfilter; fingerprint SAME kernel_modules | manter |
| H-02 | docs/hard-stops/HS-1-VETH-MODULE.md (77-78) | PASS | documento com lsmod, o que muda/não muda, riscos, prova br_netfilter, rollback → READY_FOR_OWNER_APPROVAL | aprovação do owner |
| I-01 | Sem download automático de dataset (80) | PASS (restrição) | nenhum código de download | manter |
| I-02 | Runbook GEO-ASN-OFFLINE-DATASET (81-82) | PASS | docs/runbooks/GEO-ASN-OFFLINE-DATASET.md | – |
| I-03 | Geo/ASN = NOT_AVAILABLE sem dataset (83) | PASS | API/UI sem valores falsos; test_asn_dataset_absent_is_not_available | – |
| P3-01 | Readiness report VPN (85) | PASS | docs/gates/VPN_CLIENT_LIFECYCLE-READINESS.md → READY_FOR_OWNER_REVIEW: NO (falta LAB) | LAB |
| P3-02 | Procedimento manual reconstruído (86) | PASS | mooo-vpn documentado no readiness | – |
| P3-03 | Create dry-run lado a lado (87) | PASS | tabela manual×dry-run + test_create_dry_run_matches_procedure_and_executes_nothing | – |
| P3-04 | Revoke dry-run lado a lado (88) | PASS | tabela + test_revoke_dry_run_crl_and_disconnect_on_cert_instance_only | – |
| P3-05 | .ovpn equivalente no LAB (89) | BLOCKED_EXTERNAL | LAB indisponível (HS-1) | — |
| P3-06 | Plano de backup PKI (90) | PASS | itens, permissões, validação e restore no readiness (não executado) | – |
| P3-07 | Teste de ciclo VPN no LAB (91) | BLOCKED_EXTERNAL | LAB indisponível | — |

### Qualidade / evidência

| ID | FEATURE | STATUS | EVIDENCE | NEXT_ACTION |
|---|---|---|---|---|
| Q-01 | UI-REALITY-AUDIT + screenshots (4-5) | PASS | docs/UI-REALITY-AUDIT.md + screenshots das 42 rotas (pacote instalado) | – |
| Q-02 | BROWSER-QUALIFICATION (99-101) | PASS | docs/BROWSER-QUALIFICATION.md (pacote instalado, Playwright, 29 rotas) | repetir por bloco |
| Q-03 | TEST-TRACEABILITY (93-94) | PASS | docs/TEST-TRACEABILITY.md (158 testes mapeados) | – |
| Q-04 | Fingerprint por bloco (95-97) | PASS | PRE-REALITY-20261121T204602 | repetir por bloco |

## Contagem (requisitos objetivos)

| | Total | PASS | PARTIAL | NOT_IMPLEMENTED | BLOCKED_EXTERNAL |
|---|---|---|---|---|---|
| P0 | 15 | 0 | 8 | 7 | 0 |
| A+C+D+E | 14 | 0 | 8 | 6 | 0 |
| P1 | 21 | 0 | 7 | 14 | 0 |
| B | 6 | 0 | 0 | 6 | 0 |
| F+G | 4 | 0 | 0 | 4 | 0 |
| P2 | 4 | 0 | 2 | 2 | 0 |
| H+I | 5 | 2 | 1 | 2 | 0 |
| P3 | 7 | 0 | 3 | 2 | 2 |
| Qualidade | 4 | 1 | 0 | 1 | 2 |
| **Total** | **80** | **3** | **29** | **44** | **4** |

**3 / 80 PASS** (todos de restrição/processo; nenhuma feature de produto é PASS).

## Atualização — bloco P0/accounting (2026-11-21 21:02)

- Fingerprint `POST-P0ACCT-20261121T210240` vs `PRE-REALITY-20261121T204602`: **NO UNAUTHORIZED CHANGE**.
- Backend 81 passed (+12) · Frontend 26 passed (+3) · tsc OK.
- Nada empacotado/instalado ainda: P0-01..04/E-01/E-02 ficam PARTIAL até PACKAGE→INSTALLED→BROWSER.
- **3 / 80 PASS.**

## Atualização — 0.1.5 instalada + browser real (2026-11-21 21:35)

- Fingerprints: PRE-015-20261121T212253 → POST-015-20261121T212355: **NO UNAUTHORIZED CHANGE** (apt de libs do Chromium e dpkg do produto não alteram rede/módulos/listeners).
- Backend 86 · Frontend 35 · Playwright (instalado) 29/29 rotas, 0 erros.
- Contagem recalculada a partir das linhas: **13 / 80 PASS** · PARTIAL 23 · NOT_IMPLEMENTED 42 · BLOCKED_EXTERNAL 2.

## Atualização — Firewall/VPN/Routing/Interfaces (0.1.10)
- **22 / 80 PASS** · PARTIAL 20 · NOT_IMPLEMENTED 36 · BLOCKED_EXTERNAL 2. Fingerprint por release: NO UNAUTHORIZED CHANGE.

## Atualização — rede observada (0.1.11)
- **28 / 80 PASS** · PARTIAL 20 · NOT_IMPLEMENTED 30 · BLOCKED_EXTERNAL 2.
- Achado operacional (sem mutação): `dhcpd -cf /etc/dhcp/dhcpd.conf.emerg-wifi` roda em `session-7545.scope` (sessão de usuário), não em unit systemd.

## Atualização — drift/incidentes/logs (0.1.12)
- **41 / 80 PASS** · PARTIAL 19 · NOT_IMPLEMENTED 18 · BLOCKED_EXTERNAL 2.
- Fingerprint da janela 0.1.12: mudança EXTERNA (EXT-001, remoção do OpenVPN teste-ad por sessão root), não do produto.

## Fechamento desta rodada (0.1.17)
- **70 / 80 PASS** · PARTIAL 8 · NOT_IMPLEMENTED 0 · BLOCKED_EXTERNAL 2.
- Pendentes: P0-06, P0-13, P0-14, P1-02, P1-06, P1-14, P1-16, P1-20, P3-05, P3-07.

## Resultado final desta missão (0.1.18)
- **76 / 80 PASS** · PARTIAL 2 · NOT_IMPLEMENTED 0 · BLOCKED_EXTERNAL 2.
- Não-PASS: P0-06 (PARTIAL), P1-20 (PARTIAL), P3-05 (BLOCKED_EXTERNAL), P3-07 (BLOCKED_EXTERNAL).
  - P0-06: escritores atribuídos por padrão de tabela/chain + unit ativa; descoberta por processo que escreve no netlink não implementada.
  - P1-20: tc class/filter exigem listagem por interface (não coletados).
  - P3-05/P3-07: dependem do LAB (HS-1 veth aguardando aprovação, ou LAB externo).

## Atualização 0.1.20 (22/11/2026)
- **78 / 80 PASS** · PARTIAL 0 · NOT_IMPLEMENTED 0 · BLOCKED_EXTERNAL 2.
- P0-06 → PASS (escritores por processo via auditoria do kernel). P1-20 → PASS (tc class/filter por interface).
- Achado durante a validação: a suíte de testes do produto cria tabelas nft em namespace de rede ISOLADO (`unshare --net`); o kernel registra
  essas alterações no audit sem indicar o namespace. O parser agora reconhece a cadeia de processos (unshare/nsenter) e as separa — sem isso a
  tela atribuiria 52 alterações falsas ao firewall de produção.
- Bug pego na validação em produção (0.1.19): o coletor tinha allowlist própria e recusava as ops novas → dados vazios. Corrigido em 0.1.20
  com teste de regressão (test_collector_accepts_every_op_it_calls) que falha no código antigo.
- Restantes: P3-05/P3-07 (BLOCKED_EXTERNAL: LAB/HS-1).

## Atualização 0.1.24 (23/11/2026)
- VPN por certificado: criar/revogar/baixar .ovpn pela web (CHG-004, autorizado pelo owner; já usado em produção: GuilhermeEng recriado às 17:16).
- VPN → Logs: histórico de conexões por usuário (journald 90 d via op fixa `journal.openvpn.history`), reconciliado com o status atual;
  nova conexão do mesmo certificado encerra a anterior (sem duplicate-cn) → 295 sessões, 0 com fim desconhecido; CSV; log ao vivo do servidor.
- Interfaces: velocidade/duplex reais do sysfs (físicas; VLAN herda da mãe; túneis = virtual; sem cabo = "sem link").

## Atualização 0.1.26 (23/11/2026)
- Dashboard: histórico de tráfego 1h/6h/24h/7d (history.db, retenção 7 d) — média por balde + pico tracejado; lacuna = sem coleta (nunca 0);
  abre em 1h (tela nunca vazia). API GET /api/v1/history/traffic.
- Incidentes: "Aceitar como nova baseline" — ação do PRODUTO (não altera firewall): config.approve + reautenticação + motivo; vinculada ao
  hash revisado; aplicada pelo coletor só se o estado atual ainda for o mesmo hash (senão recusa); grupos viram ACCEPTED com autor/motivo; auditada.

## Atualização 0.1.28 (23/11/2026)
- Links de Internet: por WAN — tráfego agora, pico e volume estimado 24 h, gráfico 24 h, erros/drops, "gateway responde?" pela entrada ARP
  do kernel (evidência PASSIVA; nenhum ping/probe). API: /history/traffic/all; gateway_neighbor em /observed/network.
- Dashboard: números e mini-gráficos preenchidos pelo histórico da última hora até o stream ao vivo conectar (nunca vazio ao abrir).
- Geo/ASN: estado vazio explicativo (por que, o que é preciso, passos do runbook, atalho para Top Talkers). Ativação depende de aprovação do
  owner para trazer o dataset público ip2asn (iptoasn.com, PDDL) — integração externa.

## Atualização 0.1.30 (23/11/2026)
- Histórico: versões OBSERVADAS do firewall (ruleset sem contadores) e das rotas — uma por mudança real de hash, gravadas pelo coletor
  (observed/versions, máx. 200 versões/30 MB, baseline preservada na poda); comparação A×B por objeto (mesmo diff dos incidentes);
  autoria por versão = eventos NETFILTER_CFG do kernel entre a versão anterior e a atual (netns isolado excluído); download do texto (auditado).
  Aba "Candidatos" mantém o histórico do modelo candidato.

### Atualização 0.1.36 (2026-11-23)
- NAT operacional (publicação/saída/hairpin/evidência do destino), deep link de regra, Sessões com filtro NAT por URL.
- Contagem inalterada: **78 / 80 PASS** · BLOCKED_EXTERNAL 2 (P3-05/P3-07, LAB/HS-1).
