# UX-ARCHITECTURE

**Princípio:** complexidade no backend, simplicidade no frontend, sem esconder informação crítica (progressive disclosure: simples → detalhado → Avançado).

| Camada | Local | Responsabilidade |
|---|---|---|
| Design system | `frontend/src/design-system` | tokens, temas, componentes acessíveis |
| Produto | `frontend/src/components` | shell, barra do candidato, apply, topologia, cards |
| Candidato | `frontend/src/candidate` | seleção, If-Match/409, CRUD genérico, DnD, dependências |
| Domínios | `frontend/src/features/*` | páginas pequenas por domínio |
| Dados | `frontend/src/api` (TanStack Query) + `lib/live.ts` (SSE `/live`) | cache, invalidação, live limitado |

- Fluxo: React → API → serviços → candidate engine. O browser nunca fala com shell/nft/systemctl.
- Live: **uma** conexão SSE agregada (reconexão com backoff 1–30 s); demais dados com `staleTime` 5–10 s. Estados LIVE/RECONNECTING/OFFLINE.
- Control Plane Offline ≠ Data Plane Down: o banner diz explicitamente que o firewall pode continuar operando.
- Rotas com lazy-loading e chunks manuais (react, query, flow, charts, forms).
- RBAC na UI é só UX (menus/ações ocultos ou desabilitados com motivo); o backend sempre valida.
- i18n em `src/i18n`; timestamps UTC exibidos no fuso do navegador; unidades com tooltip do valor bruto.
- Navegação: sidebar recolhível com submenu animado de Rede; Ctrl+K (comandos + buscas dinâmicas por IP/regra).
