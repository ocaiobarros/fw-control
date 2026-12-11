# STATUS — FIREWALL CONTROL

> Leia este arquivo primeiro. Prompt vigente: `docs/prompts/FIREWALL_CONTROL_ENTERPRISE_PROMPT_v6.md`.

**CURRENT MILESTONE:** Correção de rumo (realidade) + redesign 2026 + VPN com Active Directory — fw-control **0.1.42 INSTALADO** (ESCRITA: Regras do painel — CHG-005; rotas e dois links — CHG-006; NAT operacional; VPN pela web — CHG-004) (OBSERVE_ONLY). Matriz: docs/GAP-ANALYSIS-REALITY-vs-SCOPE.md (**78/80 PASS**)
**PRODUCT MODE:** escrita LIMITADA · **GATE:** FIREWALL_MANAGED_RULES autorizado (CHG-005); demais gates de firewall/rede fechados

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

## 2026-11-21 — correção de rumo / redesign
- DONE: verdade do accounting (acct=0 → sessões, bytes N/A), health em 4 dimensões (ownership ≠ data plane), fix rc=-9 do helper,
  React 19.3 + Tailwind 4.1 + Radix + lucide + Geist + ECharts (aprovado), shell + dashboard de observabilidade, qualificação Playwright
  no pacote instalado (29 rotas, 0 erros). Libs do Chromium via apt (aprovado).
- PARTIAL: hostname/mobile corrigidos no source após a instalação (precisa 0.1.6); demais telas ainda no layout legado.
- PENDENTE OWNER: contas QA `qa-browser` (órfã, senha desconhecida, sem login possível) e `qa-browser2` (QA ativo; segredo só no
  scratchpad da sessão) — hierarquia impede remoção por API; desativar como owner/admin bootstrap.
- NEXT: P0 drift (atribuição/diff/dedup) e routing agrupado; redesign telas na ordem §105 (Interfaces → Routing → Firewall …).

## 2026-11-21 (fim do dia) — entregue
- Todas as telas redesenhadas e abrindo no OBSERVADO; browser real no pacote instalado: 42 rotas, 0 erros (docs/UI-REALITY-AUDIT.md).
- Drift com autoria/diff/dedup; logs do host (journald limitado); incidentes/forense; proteção/QoS/conformidade/sistema reais.
- CHG-003: VPN com login do Active Directory (UDP 1195) + painel; helper LDAP dedicado (TCP só ao DC) e tela de configuração do AD.
- Auditoria com IP real + proxy_ip; IP em mfa/logout.
- Pendências: P0-06, P1-20 (PARTIAL); P3-05/07 (LAB). HS-1 documentado (docs/hard-stops/HS-1-VETH-MODULE.md) aguardando owner.
- Achados para o owner: dhcpd fora de unit systemd (session-7545.scope); contas QA qa-browser/qa-browser2 a desativar; EXT-001.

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

## 2026-11-23 (noite) — 0.1.34 → 0.1.36
- NAT redesenhado (`/nat`): publicações/redirecionamentos (DNAT, REDIRECT) agrupados por destino com portas e contadores;
  saída (SNAT/MASQUERADE) com IP efetivo da interface; hairpin ligado ao DNAT que atende; conexões com NAT (amostra do conntrack).
  Evidência do destino: RULE (na regra) · CONNTRACK (visto em conexão real) · UNKNOWN (opaca sem conexão — nunca inventado).
- Achado: 8 DNAT em `ip nat PREROUTING` criados por iptables-nft (alvo xt; destino não exposto pelo nft) para 129.121.42.254
  (portas 110/143/587/465/995/993/443) e 100.99.42.92:443. Sem script em /usr/local/sbin nem registro no audit (fora da janela).
  :443 com 4.203 pacotes e :993 com 541 → em uso. Para o owner: identificar quem criou e para onde redireciona.
- Regras: alvo xt opaco mantém a AÇÃO real (DNAT, não CONTINUE); `?rule=<id>` abre o detalhe da regra por link.
- Sessões: `?nat=1`, timeout legível (4d 12h), coluna NAT sem corte.
- Testes: backend 174, frontend 60. Fingerprint por release: NO UNAUTHORIZED CHANGE; VPN PIDs 1032/1205211 inalterados.

## 2026-12-02 — 0.1.37 → 0.1.39 — ESCRITA EM PRODUÇÃO (CHG-005)
- Firewall → Regras do painel: liberar/bloquear entrada, liberar/bloquear passagem, redirecionar porta. Plano com o nft exato,
  reautenticação, aplicação atômica, barra global de confirmação, desfazer automático em 120 s, histórico, reaplicação após os scripts.
- Prova em produção: desfazer automático (15:05:02→15:07:02) e confirmar/remover OK. Painel vazio ao final.
- VPN AD 1195: firewall OK nos dois caminhos (WAN enp3s0 e VPS via Tailscale); nada chega — faltam encaminhamentos no roteador
  (UDP 1195 → 192.168.0.36) e na VPS (→ 100.109.137.40:1195). Captura de 15 min: 0 pacotes. Perfil inalterado.
- Próximo: rotas/links (gate separado), NAT do painel integrado à tela NAT.
- Testes: backend 198, frontend 65.

## 2026-12-11 — 0.1.41 → 0.1.42 — EXCEÇÕES DE DNS POR ORIGEM (CHG-009)
- Tela Security › Exceções de DNS: libera nomes bloqueados pelo unbound para UMA máquina (view própria = cópia da view dela +
  transparent nos nomes). Helper `apply` ganhou o domínio `dns` (checkconf + reload_keep_cache + verificação + desfazer em 120 s).
- Unit do apply-helper: `ReadWritePaths=-/etc/unbound/unbound.conf.d`. Testes: backend 229 ✓, frontend 72 ✓.
- Exceção da Helena (172.16.1.204 → graph.facebook.com) migrada para o painel (tx 187da9a9dfa4).

## 2026-12-02 (tarde) — 0.1.40 → 0.1.41 — ROTAS E DOIS LINKS (CHG-006)
- Rede → Links de Internet: dois links com saúde medida por dentro de cada um (linkmon), failover com histerese, rotas do painel (proto 250).
- Produção: "respostas pelo mesmo link" aplicado e confirmado; navegação idêntica (12 casos). Link 2 (MikroTik) sem internet → failover bloqueado.
- Pendente (owner/MikroTik): masquerade de 10.255.255.0/30 no MikroTik. Depois: ligar failover + regras de passagem/masquerade para enp1s0.
- Testes: backend 215+, frontend 68.
