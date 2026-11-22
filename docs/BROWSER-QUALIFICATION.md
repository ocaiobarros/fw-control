# BROWSER QUALIFICATION

> Pacote **instalado** `fw-control 0.1.5` em `http://127.0.0.1:8744` (nginx → API → SPA do pacote), Chromium headless (Playwright 1.48.2),
> login real com TOTP (conta temporária `qa-browser2`). Execução 2026-11-21 ~21:27 (local). Spec: `frontend/e2e/visual-qualification.spec.ts`.
> Evidências (fora do runtime do produto): `/var/lib/fwctl-build/evidence/20261121-v0.1.5/` (desktop 1440×900 full-page, mobile 390×844, `results.json`).

| ROUTE | HTTP | API calls | CONSOLE ERRORS | HTTP ERRORS (≥400) | "0 B" | EMPTY STATE | SCREENSHOT |
|---|---|---|---|---|---|---|---|
| `/` | 200 | 9 | 0 | 0 | não | ok | desktop/dashboard.png |
| `/rede` | 200 | 7 | 0 | 0 | não | ok | desktop/rede.png |
| `/rede/interfaces` | 200 | 6 | 0 | 0 | não | ok | desktop/rede_interfaces.png |
| `/rede/links` | 200 | 7 | 0 | 0 | não | ok | desktop/rede_links.png |
| `/rede/internas` | 200 | 6 | 0 | 0 | não | ok | desktop/rede_internas.png |
| `/rede/vlans` | 200 | 6 | 0 | 0 | não | ok | desktop/rede_vlans.png |
| `/rede/zonas` | 200 | 7 | 0 | 0 | não | ok | desktop/rede_zonas.png |
| `/rede/routing` | 200 | 6 | 0 | 0 | não | ok | desktop/rede_routing.png |
| `/rede/policy-routing` | 200 | 7 | 0 | 0 | não | ok | desktop/rede_policy-routing.png |
| `/rede/avancado` | 200 | 7 | 0 | 0 | não | ok | desktop/rede_avancado.png |
| `/firewall` | 200 | 6 | 0 | 0 | não | ok | desktop/firewall.png |
| `/objetos` | 200 | 6 | 0 | 0 | não | ok | desktop/objetos.png |
| `/nat` | 200 | 6 | 0 | 0 | não | ok | desktop/nat.png |
| `/protecao` | 200 | 5 | 0 | 0 | não | ok | desktop/protecao.png |
| `/qos` | 200 | 6 | 0 | 0 | não | ok | desktop/qos.png |
| `/vpn` | 200 | 6 | 0 | 0 | não | ok | desktop/vpn.png |
| `/sessoes` | 200 | 6 | 0 | 0 | não | ok | desktop/sessoes.png |
| `/inteligencia` | 200 | 6 | 0 | 0 | não | ok | desktop/inteligencia.png |
| `/geo` | 200 | 6 | 0 | 0 | não | ok | desktop/geo.png |
| `/asn` | 200 | 6 | 0 | 0 | não | ok | desktop/asn.png |
| `/incidentes` | 200 | 5 | 0 | 0 | não | ok | desktop/incidentes.png |
| `/forense` | 200 | 5 | 0 | 0 | não | ok | desktop/forense.png |
| `/conformidade` | 200 | 7 | 0 | 0 | não | ok | desktop/conformidade.png |
| `/logs` | 200 | 6 | 0 | 0 | não | ok | desktop/logs.png |
| `/historico` | 200 | 6 | 0 | 0 | não | genérico | desktop/historico.png |
| `/aprovacoes` | 200 | 6 | 0 | 0 | não | ok | desktop/aprovacoes.png |
| `/usuarios` | 200 | 7 | 0 | 0 | não | ok | desktop/usuarios.png |
| `/auditoria` | 200 | 6 | 0 | 0 | não | ok | desktop/auditoria.png |
| `/sistema` | 200 | 7 | 0 | 0 | não | ok | desktop/sistema.png |

**Resultado:** 29/29 rotas renderizam (HTTP 200); **0 erros de console; 0 respostas ≥ 400; nenhuma tela exibe "0 B"**.
Pendência visível: `/historico` ainda usa empty state genérico (G-01).
Esta tabela qualifica NAVIGATION/ROUTE/HTTP/RENDER/CONSOLE. PASS por requisito de produto está na matriz de gap (precisa também de dado real e teste).

## Requalificação 0.1.17
42 rotas (inclui abas do Firewall e da VPN) · console 0 · HTTP≥400 0 · empty genérico 0. Evidência `/var/lib/fwctl-build/evidence/20261121-v0.1.17`.
