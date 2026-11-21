# FIREWALL CONTROL — Frontend (React + TypeScript + Vite)

SPA do produto em **pt-BR**. Estado: **código-fonte apenas — nunca compilado neste host**.

> **HS-2 (hard stop):** `npm install/ci` e o build **não** rodam no firewall de produção. Faça o build off-host (CI/LAB) ou,
> se autorizado, como usuário sem privilégio `fwctl-build` (nice/ionice), gerando `package-lock.json` e SBOM.
> Versões fixadas em `package.json` **devem ser confirmadas contra a documentação atual no build off-host (HS-2), §331**.

## Build (off-host)
```sh
npm ci            # gera/usa lockfile
npm run typecheck # primeira checagem real de tipos (nunca rodou aqui)
npm test          # vitest (componentes, schemas)
npm run build     # -> dist/  (copiado para /usr/share/fw-control/www pelo tools/build-deb)
```

## Estrutura
- `src/design-system/` tokens (CSS vars, temas LIGHT/DARK/SYSTEM), componentes base (Button, Field, MultiSelect/Combobox, Badge/StatusBadge,
  Card/MetricCard, DataTable virtualizada, Tabs, Modal/Drawer, Tooltip/Popover, Toast, CommandPalette, Stepper, Timeline, TreeView,
  DiffViewer/CodeViewer, Gauge, Skeleton/EmptyState/ErrorState, gráficos).
- `src/components/` peças de produto: AppShell, Sidebar, TopBar, HealthPanel, ConnectionStatus, NotificationCenter, CandidateBar,
  ApplyModal, ApplyProgress, ManagementPathPreview, TopologyCanvas/Node, Interface/Wan/Policy/Incident cards.
- `src/candidate/` contexto do candidato (If-Match/409), CollectionPanel, SortableList (dnd-kit), ConflictDialog, dependências.
- `src/features/<domínio>/` páginas pequenas por domínio. `src/api/` hooks TanStack Query (único acesso a dados). `src/schemas/` zod.
- `src/i18n/` strings (pt-BR; estrutura pronta para outros idiomas).

## Garantias de UX/segurança
- Todo dado operacional mostra **OBSERVADO** ou **CANDIDATO**; banner **OBSERVE_ONLY**; badges de gate por módulo.
- Drag-and-drop, toggles e wizards só alteram o **candidato**; reordenação mostra ordem antiga × nova.
- Apply: modal com mudanças, impacto, risco, caminhos de gerência (web/SSH), motivo obrigatório, commit-confirmed; **BLOCK_APPLY**
  desabilita; produção sempre desabilitada ("Aplicação ao host ainda não foi autorizada para este módulo."). Só estados reportados pelo backend.
- Sem tokens em storage (cookie HttpOnly + CSRF). localStorage só para preferências (tema, layout, filtros).
- Ausência de dado nunca vira 0 ("sem dados", "SEM MEDIÇÃO", INGEST_GAP). `prefers-reduced-motion` respeitado.

## Testes
- Componentes (vitest + Testing Library): `src/**/__tests__` — **PENDING** (precisa de `npm ci` off-host).
- E2E (Playwright): `e2e/` — **PENDING**: requer build + browser + backend de LAB. Nunca no firewall de produção.
  Variáveis: `FWC_E2E_URL`, `FWC_E2E_USER`, `FWC_E2E_PASS`, `FWC_E2E_NEWPASS`, `FWC_E2E_TOTP_SECRET`.
