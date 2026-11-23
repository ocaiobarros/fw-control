# VISUAL QUALIFICATION 2026

> BEFORE: **não capturado**. A versão 0.1.4 foi substituída antes de haver navegador no host (libs do Chromium aprovadas depois).
> A referência BEFORE é a auditoria de source (`VISUAL-AUDIT-2026.md`). AFTER: pacote 0.1.5 instalado + iterações por
> interceptação de assets (API real instalada), `/var/lib/fwctl-build/evidence/{20261121-v0.1.5,iter1,iter2,iter3}/`.

| SCREEN | BEFORE | AFTER | DATA REAL | RESPONSIVE | A11Y | PERFORMANCE | STATUS |
|---|---|---|---|---|---|---|---|
| App shell | só source (tema claro, 33 itens planos, node_id no lugar do hostname, sem ícones) | sidebar agrupada + FUTURE, topbar com hostname completo (tooltip), faixa de 4 dimensões com evidência por checagem, OBSERVE ONLY, densidade, transição de rota | sim (health/dimensions da API) | desktop ok; mobile com drawer (iter3) | landmarks, aria-label, foco visível, reduced-motion | – | **PARTIAL**: iter3 ainda não empacotada (0.1.5 instalada tem hostname truncado "fw…") |
| Dashboard | grid de widgets iguais, Top por bytes (0 B) | macro → meso → interfaces → micro; ECharts RX/TX; findings críticos; drawer de interface | sim: enp1s0 NO CARRIER, conntrack 0,5–0,9%, VPN 3, top por sessões, "bytes N/A" | 1440 ok; 390 ok (iter3) | status sempre com texto; tooltips; reduced-motion | chunk echarts 200 KB gz (lazy na rota) | **PARTIAL**: mesmo motivo acima |
| Demais 27 telas | – | herdam tokens/shell; layout próprio ainda legado | – | – | – | – | NOT STARTED (ordem §105) |

## Problemas encontrados SÓ com browser real (corrigidos)
1. CSS legado fora de `@layer` vencia os utilitários Tailwind (h2 gigantes, links sublinhados, bullets, botões nativos com borda branca). Correção: legado em `@layer legacy` + reset mínimo em `@layer base`.
2. `text-[var(--fs-metric)]` interpretado como cor → `text-[length:var(--fs-metric)]`.
3. Topbar sobrecarregada em 1440 px (OBSERVE ONLY sobre o pill CTRL; hostname "fw…").
4. Sino com emoji (fonte sem glifo) → ícone lucide.
5. Mobile: sidebar ocupava 100% → drawer Radix.

## Fechamento (0.1.18)
| SCREEN | AFTER | DATA REAL | RESPONSIVE | A11Y | STATUS |
|---|---|---|---|---|---|
| Shell, Dashboard, Firewall (Rules/NAT/Mangle/Raw/Serviços/Address Lists/Conexões), Routing, Interfaces, Zonas, Links, Redes Internas, VPN (8 abas + Login com Active Directory), Conexões, Logs, Incidentes, Forense, Proteção, QoS, Conformidade, Sistema, Objetos, Auditoria, Usuários | design system 2026 (tokens, Geist, lucide, Radix, Motion, ECharts) | sim (APIs /observed, /vpn, /logs) | desktop 1440 + mobile 390 (shell com drawer) | landmarks, foco visível, status sempre com texto, reduced-motion | **PASS** (browser 20261121-v0.1.18: 42 rotas, 0 console, 0 HTTP≥400, 0 empty genérico) |
| Topologia, VLANs, Policy Routing, Ownership, Top Talkers, Geo, ASN, Histórico, Aprovações | componentes compartilhados (cabeçalho/página/botões/cartões) no padrão 2026 | sim | idem | idem | **PASS** |
BEFORE: não capturado (0.1.4 substituída antes de haver navegador); referência = VISUAL-AUDIT-2026.md.

## Qualificação 0.1.21 (22/11/2026) — evidência `/var/lib/fwctl-build/evidence/v0121-full`
- 42 rotas no pacote instalado: 0 erros de console, 0 HTTP ≥ 400, 0 estados vazios genéricos.
- `shows_zero_bytes` em 3 rotas (/qos, /protecao, /firewall/nat): verificado — são **contadores reais do kernel** com valor zero
  (enp1s0 sem cabo: `NO-CARRIER`, RX/TX 0 em `ip -s link`; qdisc noqueue das VLANs; 15 regras nft `counter` ainda sem match).
  Não é byte inventado: a regra P0-03 (N/A quando conntrack acct = 0) continua valendo para sessões/Top Talkers.
- Novas telas: Ownership → "Quem alterou cada tabela (kernel)" e "Processos com socket netfilter"; QoS → classes/filtros por interface.
