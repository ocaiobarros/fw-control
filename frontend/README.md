# FIREWALL CONTROL — Frontend (SPA)

SPA em React 18 + TypeScript + Vite. Interface em português do Brasil; identificadores de código em inglês.
Fonte da verdade da API: `docs/features/API-CONTRACT.md` (API v1, base `/api/v1`).

> **Estado do build: PENDENTE DE AUTORIZAÇÃO DO OWNER (HS-2).**
> Este diretório contém apenas código-fonte. Nenhum `npm install`/`npm ci` foi executado neste host
> (firewall de produção). O build só pode ocorrer **fora do host** ou, no host, como o usuário sem privilégios
> `fwctl-build`, sempre a partir de lockfile (`package-lock.json`) — ver `docs/STATUS.md` (HARD STOPS).

## Build (quando autorizado)

```sh
# off-host (recomendado) ou como usuário fwctl-build, com lockfile versionado
npm ci            # gera node_modules a partir do package-lock.json
npm run build     # tsc --noEmit (strict) + vite build  →  dist/
```

O primeiro `npm install` (para gerar o `package-lock.json`) também deve ocorrer off-host; o lockfile resultante é
revisado e versionado. As versões em `package.json` são fixas (sem `^`/`~`). Dependências de runtime: somente
`react`, `react-dom`, `react-router-dom` e `@xyflow/react` (sem kits de UI nem bibliotecas de gráficos — os gráficos
são SVG inline).

`dist/` é servido como estático pelo nginx em `127.0.0.1:8743`, que encaminha `/api` para a API em
`127.0.0.1:8744`. Desenvolvimento (`npm run dev`) escuta apenas em `127.0.0.1:5173` com proxy de `/api` para
`http://127.0.0.1:8744`.

## Estrutura

```
index.html, vite.config.ts, tsconfig.json, package.json
src/
  main.tsx, App.tsx          entrada, rotas, guardas de autenticação/permissão
  nav.ts                     menu (ordem fixa), submenu Rede, permissões por tela/coleção
  format.ts                  formatação; ausência de dado = "sem dados" (nunca 0)
  styles.css                 folha de estilo única (variáveis CSS, acessível, desktop-first)
  api/client.ts              fetch wrapper: cookies same-origin, CSRF, problem+json → ApiError,
                             401 → login, 403 PASSWORD_CHANGE_REQUIRED / MFA_ENROLLMENT_REQUIRED → telas,
                             403 REAUTH_REQUIRED → modal de senha + 1 nova tentativa
  api/types.ts               tipos do contrato + modelo canônico (backend/fwcontrol/model.py)
  auth/                      AuthContext (/auth/me), ReauthProvider (/auth/reauth)
  hooks/useApi.ts            GET com loading/erro/polling
  candidate/                 versão candidata: seletor (/configs), editor genérico de coleções
                             (CRUD, reordenação drag-and-drop), ações Validar/Renderizar/Diff/Aplicar
  components/                ui (badges, estados, tabs, modal…), charts (SVG), observed (ruleset/NAT/rotas),
                             TopologyGraph (React Flow), TimelineView, JournalStatusView, Layout, Banner
  data/countryCentroids.ts   centróides aproximados (~65 países) para a visão Geo
  pages/                     uma tela por arquivo; firewall/ (políticas, simulador, explicador de caminho);
                             network/ (seção Rede); auth/ (login, troca de senha, MFA)
```

## Princípios de interface

- Banner permanente: `MODO OBSERVE_ONLY — ADOPTION_NOT_AUTHORIZED` + saúde global (`/system/health`).
- Toda tela operacional identifica a origem: **OBSERVADO** (host real, somente leitura) ou **CANDIDATO**.
- "Aplicar ao firewall de produção" está sempre desabilitado (`ADOPTION_NOT_AUTHORIZED`). "Aplicar no LAB" chama
  `apply` com `target: "lab:fwc-lab-fw"` e exibe `LAB_UNAVAILABLE` de forma clara.
- Regras OPAQUE/UNMANAGED são destacadas; detalhes de nftables (handle, hook, priority) só com "Avançado".
- Telemetria ausente aparece como "sem dados"/GAP; métricas de links sem probes aparecem como "SEM MEDIÇÃO".
- Sem tokens em `localStorage`. A única informação persistida no navegador é o id da versão candidata
  selecionada, em `sessionStorage`.
- Não existe botão "Corrigir tudo"; a conformidade é somente leitura (`production_change: NONE`).
