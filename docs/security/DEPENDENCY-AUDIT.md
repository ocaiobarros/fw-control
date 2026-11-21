# DEPENDENCY-AUDIT — frontend (npm audit --omit=dev, 2026-11-21)

Build feito como usuário sem privilégio `fwctl-build`, `npm install --ignore-scripts` (nenhum script de pacote executado),
nice 19 / IO idle / MemoryMax 1200M / CPUQuota 100% (systemd-run). Lockfile versionado: `frontend/package-lock.json`.

| Pacote | Achado | Ação |
|---|---|---|
| react-router-dom 6.28.0 | HIGH: open redirect/XSS (GHSA-2w69-qvjg-hvjx, GHSA-2j2x-hqr9-3h42, GHSA-9jcx-v3wj-wh4m) | **Atualizado para 6.30.6** |
| zod 3.23.8 | HIGH: exaustão de memória (GHSA-mrhx-c7xc-m3w5) | **Atualizado para 4.6.7** (+ @hookform/resolvers 5.9.2, react-hook-form 7.60.0; API v4 ajustada) |
| react-router 6.30.x | MODERATE: open redirect via barra invertida em `<Link>`/`useNavigate` (GHSA-wrjc-x8rr-h8h6, GHSA-337j-9hxr-rhxg); correção só na v7 | **Risco aceito e documentado**: o app só navega para rotas estáticas definidas no código (verificado: nenhuma navegação a partir de URL/entrada do usuário). Migração para react-router 7 planejada. |

Resultado: 0 high, 0 critical, 2 moderate (não exploráveis no uso atual). Testes de componentes: 23/23 PASS. `tsc --noEmit`: 0 erros.
