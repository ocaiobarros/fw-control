# FIREWALL RULES — MULTI-VIEW QUALIFICATION (0.1.33, 23/11/2026)

| Item | Resultado |
|---|---|
| DEFAULT VIEW | LIST (persistida por navegador; `?view=` na URL) |
| LIST VIEW | PASS — tabela contínua, # = DISPLAY_INDEX (tooltip), coluna CHAIN (+tabela/família), hits/bytes reais ou N/A, último hit, aviso "lista consolidada", banner ao ordenar |
| CHAIN VIEW | PASS — family/table/chain, hook, prio, policy, nº de regras, source; ORD = ordem real local (tooltip); JUMP/GOTO clicável rola até a chain alvo; colapso persistido |
| FLOW VIEW | PASS — hook (input/forward/output; NAT/mangle/raw com seus hooks) × família (IPv4/IPv6); base chains por prioridade; JUMP expande e volta, GOTO não volta, RETURN, policy da base chain; regras não decisivas ocultas sob demanda; empate de prioridade sinalizado ("ordem não garantida") |
| TOTAL RULES | 85 observadas (63 filter, 18 NAT, 4 mangle) |
| TOTAL CHAINS | 26 (16 com regras de filtro) |
| OPAQUE | 17 (2 em filter) |
| DISPLAY INDEX | VISUAL ONLY — calculado sobre o dataset completo do tipo (rank da chain, ORD); filtros não renumeram; não persistido nem auditado |
| RULE ID | STABLE — sha1(family/table/chain/handle) do kernel; mostrado no drawer (Resumo/Avançado) |
| CHAIN ORDER | PRESERVED — ORD = posição real (`order`), testado |
| NFT SEMANTICS | PRESERVED — chain identificada por family/table/chain; jump≠goto; base×regular; policy só em base chain |
| UNUSED | só com ≥ 24 h de observação sem aumento do contador (rule_hits, coletor 60 s); nunca por 0 instantâneo |
| DRAWER | PASS — único para as 3 visões; abas Resumo · Origem/Destino · Contadores · Avaliação · Raw · Avançado |
| FILTERS/SEARCH | PASS — ALLOW/DROP/REJECT/JUMP, TCP/UDP/ICMP, IPv4/IPv6, Gerência/VPN/DNS, Com hits/Ativa/Sem uso/Sem contador/OPAQUE, interface; estado na URL, preservado entre visões |
| BROWSER | PASS — pacote instalado, 0 erros de console, 0 HTTP ≥ 400 (evidência /var/lib/fwctl-build/evidence/v0133-rules) |
| TESTS | frontend 56 (rulesModel 8 + RulesExplorer 6 novos), backend 166 (rule_hits novo) |
| PRODUCTION MUTATIONS | 0 (fingerprint NO UNAUTHORIZED CHANGE em 0.1.31–0.1.33; VPNs com o mesmo PID) |
| FINAL STATUS | MULTI_VIEW_READY |

Observação real encontrada: no hook INPUT, `ip filter/INPUT` (tailscaled) e `ip mooo_input/input` têm a MESMA prioridade (0); a ordem
entre elas depende do registro no kernel e não é exposta pelo nftables — a visão Fluxo sinaliza isso em vez de afirmar uma ordem.
Pendente (fora do escopo observado): drag-and-drop e "mover para chain" só existirão no CANDIDATO quando a escrita for autorizada.
