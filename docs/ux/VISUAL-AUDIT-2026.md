# VISUAL AUDIT 2026 — FIREWALL CONTROL frontend

> 2026-11-21. Auditoria do **source** (`frontend/src`, 0.1.4 + bloco P0/accounting). Screenshots BEFORE: **BLOCKED**,
> porque não há navegador no host (Playwright 1.48.2 sem Chromium; baixar o navegador é HARD STOP). Este documento será completado
> com evidência visual assim que houver browser aprovado (no host ou off-host/LAB).

## Stack atual

| Camada | Atual | Observação |
|---|---|---|
| React | **18.3.1** (react-dom 18.3.1) | alvo 19.3 exige upgrade (HARD STOP: dependência nova) |
| Build | Vite 5.4.10, TS 5.6.3 strict | ok |
| Estilo | **CSS próprio** com tokens (`design-system/tokens.css`, `base.css`, `components.css`, 110 linhas) | sem Tailwind; tema claro como padrão, escuro via `[data-theme=dark]` |
| Componentes | design-system próprio (Button, Badge, Card, DataTable, Tabs, Overlay, Tooltip, Toast, CommandPalette, Field, MultiSelect, Gauge, Viewers, States) | sem Radix/Base UI: foco, portal e ARIA feitos à mão |
| Gráficos | **Recharts 2.13.3** (chunk `charts` 392 KB) | um wrapper só (`Charts.tsx`), então migrar para ECharts é local |
| Tabelas | `DataTable` próprio + **TanStack Virtual 3.10.8** | sem TanStack Table: sem column chooser, sorting, filtros por coluna |
| Grafo | @xyflow/react 12.3.2 (`TopologyCanvas`, chunk 156 KB) | ok |
| Motion | motion 11.11.17 | usado pontualmente (Geo, Toast) |
| Forms | react-hook-form 7.60 + zod 4.6.7 | ok |
| DnD | dnd-kit 6/8 | ok (candidato) |
| Fontes | `"Inter"`, `"JetBrains Mono"` declaradas, **nenhum arquivo de fonte empacotado** | cai em fonte do sistema: tipografia varia por cliente |
| Ícones | nenhum icon set (texto/glifos) | alvo: Lucide (HARD STOP: dependência nova) |

Rotas: 33 (ver docs/GAP-ANALYSIS-REALITY-vs-SCOPE.md §rotas); 6 delas são features congeladas (SD-WAN, Qualidade, Bonding, QoS-wizard, …).

## Problemas transversais

1. **Tema claro por padrão.** Produto de NOC/SOC deveria nascer escuro. A paleta escura existe mas não tem degraus de superfície suficientes (3 níveis) nem bordas sutis/fortes separadas.
2. **Sem identidade.** É cinza-azulado genérico, `--brand` azul padrão, sem iconografia nem tipografia própria (sem fontes empacotadas).
3. **Baixa densidade.** `fs-md 14px`, cards com padding de 16 a 24px, MetricCard grande para um número. Não há modo Compact.
4. **Hierarquia fraca.** Page header = título + subtítulo + badges de fonte; faltam ícone, status e ações. A topbar mostra `node_id` em vez do hostname (TopBar.tsx:21).
5. **Navegação.** Sidebar com 33 itens planos em grupos genéricos ("Rede", …); recolhimento só com ícone-texto; features congeladas aparecem como páginas reais.
6. **Command palette** só navega para páginas: não busca IP/CIDR/regra/sessão.
7. **Tabelas** sem toolbar (busca, filtros rápidos, colunas, densidade, export) e sem inspeção em drawer padronizada.
8. **Gráficos** Recharts com tema mínimo: sem crosshair/zoom/janela de tempo.
9. **Empty states genéricos** ("Nenhum registro.", "sem dados"): DataTable.tsx:13, format.ts:2.
10. **Motion** quase ausente: sem transição de rota, de drawer padronizada nem feedback de lista.
11. **Telas operacionais abrem em candidato/wizard** (Firewall, Zonas, Links, Redes Internas, Objetos, QoS), o que contradiz P1.

## Por tela

| Tela | Problemas atuais | Densidade | Empty/Loading/Error | Mobile | Direção |
|---|---|---|---|---|---|
| App shell | topbar 56px sem hostname real, sem health strip; sidebar 248px | baixa | – | sidebar some | shell escuro, sidebar 232/56px recolhível com grupos OVERVIEW/NETWORK/SECURITY/INTELLIGENCE/OPERATIONS/ADMINISTRATION, health strip, OBSERVE ONLY fixo |
| Visão geral | grid de widgets iguais; Top por bytes (corrigido no P0) | baixa | Unknown genérico | empilha | Health strip + hero metrics compactas + Live Traffic + interfaces densas + eventos |
| Interfaces | cards grandes, sem carrier/role/zone | média | ok | ok | cards densos com dot+texto, RX/TX mono, erros/drops |
| Routing | tabela plana, filtro só família | média | genérico | quebra | grupos por tabela (main aberta, 52 Tailscale recolhida) |
| Firewall | abre no candidato; regra observada em raw | baixa | NeedCandidate | ruim | explorer observado: tabela virtual + drawer (human/raw/counters/origin) |
| NAT | raw sempre visível | média | genérico | ruim | before → after visual |
| Zonas / Redes internas / Objetos / QoS | candidato/wizard por padrão | – | genérico | – | observado + empty states específicos (depende de API P1) |
| Sessões | tabela virtual ok, sem quick filters | média | ok | ruim | explorer denso + drawer de fluxo |
| VPN | ok | média | ok | ok | cards de sessão + certificados |
| Logs | só telemetria interna | baixa | ok | – | log explorer (depende de API B) |
| Incidentes/Forense | timeline plana, sem ocorrências | baixa | ok | – | timeline com severidade/ocorrências/diff (depende de P0 drift) |
| Geo/ASN | mapa SVG simples | média | bom (dataset ausente explicado) | ok | ranking por sessões + barras |
| Conformidade | contadores fixos | média | ok | – | cards por domínio, estados com evidência |
| Auditoria | tabela simples | média | genérico | ruim | timeline filtrável |
| Sistema | gates duplicados (QOS) | baixa | – | – | appliance status por seções |
| Usuários | ok funcional | média | genérico | – | tabela densa |

## Componentes

- **Reaproveitar:** QueryView/States (estrutura), DataTable (virtualização), Overlay/Drawer (lógica), TopologyCanvas, LiveContext (SSE), api/* (hooks), schemas.
- **Reconstruir:** tokens, base/components CSS, AppShell, Sidebar, TopBar, PageHeader, Card/MetricCard, Badge/StatusBadge, CommandPalette (busca de entidades), Charts (tema e interação), EmptyState (gramática de 4 partes), OverviewPage/widgets.

## Dependências (documentar antes de mudar; nada instalado)

| Pacote | Atual | Alvo | Breaking | Motivo |
|---|---|---|---|---|
| react / react-dom | 18.3.1 | 19.x | tipos, `ref` como prop, `forwardRef` dispensável, testing-library ≥16.1 | pedido do owner; ViewTransition |
| @types/react(-dom) | 18.3 | 19.x | tipos JSX | acompanha React |
| tailwindcss + @tailwindcss/vite | – | 4.1.x (4.3 exige Node ≥ 20; host tem Node 18) | novo | utilitários + tokens `@theme` |
| lucide-react | – | atual | novo | ícones consistentes |
| @fontsource-variable/geist(-mono) ou `geist` | – | atual | novo | tipografia empacotada (offline) |
| @radix-ui/* (via shadcn) | – | atual | novo | primitives acessíveis |
| @tanstack/react-table | – | 8.x | novo | toolbar/sort/colunas |
| echarts (+ echarts-for-react opcional) | – | 5.x/6.x | novo | gráficos densos (substitui Recharts gradualmente) |

**Todas são HARD STOP no host de produção** (npm baixa pacotes novos). Recomendação: aprovar no host com o mesmo protocolo da HS-2
(usuário `fwctl-build`, `--ignore-scripts`, nice/ionice/MemoryMax) ou buildar off-host.

## Mudança de dependências APROVADA (owner, 2026-11-21, protocolo HS-2 no host)

| Pacote | CURRENT | TARGET | BREAKING CHANGES | REASON |
|---|---|---|---|---|
| react / react-dom | 18.3.1 | 19.3.1 | `ref` como prop; tipos JSX globais removidos; `useRef()` exige argumento; testing-library ≥16.1 | React 19 / ViewTransition |
| @types/react / @types/react-dom | 18.3.x | 19.3.0 | tipos acima | acompanha React |
| @testing-library/react | 16.0.1 | 16.3.3 | nenhum para o uso atual | suporte React 19 |
| motion | 11.11.17 | 14.14.0 | peer React 19; API `motion/react` igual | 11.x tem peer só React 18 |
| recharts | 2.13.3 | 2.15.4 (temporário) | nenhum | peer React 19; será removido após migração p/ ECharts |
| tailwindcss + @tailwindcss/vite | – | 4.1.18 | novo | tokens `@theme` + utilitários. **4.3.x exige Node ≥ 20 (host: 18.19) → fixado em 4.1.18** |
| lucide-react | – | 1.77.0 | novo | um único icon set |
| @fontsource-variable/geist, geist-mono | – | 5.3.0 | novo | fontes empacotadas (offline, sem CDN) |
| @radix-ui/react-{dialog,tooltip,popover,dropdown-menu,collapsible} | – | atuais | novo | primitives acessíveis (base shadcn) |
| cmdk | – | 1.1.1 | novo | command palette |
| class-variance-authority, clsx, tailwind-merge | – | 0.7.1 / 2.1.1 / 3.x | novo | variantes de componente estilo shadcn |
| @tanstack/react-table | – | 8.21.3 (v9 ainda recente) | novo | explorer de regras/sessões |
| echarts | – | 6.1.0 | novo | gráficos densos (Live Traffic) |

Decisão de primitives: **Radix** (não Base UI) para Dialog/Tooltip/Popover/DropdownMenu/Collapsible; cmdk para a palette.
