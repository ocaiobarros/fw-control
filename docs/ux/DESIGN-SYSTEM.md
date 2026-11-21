# DESIGN-SYSTEM

- **Tokens** (`tokens.css`): espaçamento 4–48 px, raios, sombras/elevação, tipografia, z-index por camada, durações (zeradas com reduced motion),
  cores semânticas (ok/warn/crit/info/unknown) e de origem (observed/candidate), paleta de gráficos.
- **Temas:** LIGHT, DARK (projetado: superfícies grafite-azuladas, status dessaturados com contraste AA; não é inversão) e SYSTEM.
- **Status nunca só por cor:** `StatusBadge` = ícone + texto (✓ ! × ? ◉ ●, spinner para APPLYING).
- **Componentes:** Button/IconButton (motivo de desabilitado em tooltip), Input/TextArea/Select/Switch/Checkbox/RadioGroup/Slider,
  MultiSelect/Combobox (busca, teclado, "+ Criar"), Badge/StatusBadge/SourceBadge, Card/MetricCard, DataTable (virtualiza > 200 linhas),
  Tabs (ARIA, setas), Modal/Drawer (focus trap, Esc), Tooltip/Popover, Toast (+ status persistente para operações críticas),
  CommandPalette, Breadcrumb, Stepper, Timeline, TreeView, DiffViewer (HUMANO/TÉCNICO), CodeViewer, Gauge (null = SEM MEDIÇÃO),
  Skeleton/EmptyState/ErrorState/QueryView, SeriesChart/Sparkline/BarList.
- **Animação:** Motion para transições de página/drawer/modal/linhas/ranking/caminho do pacote. Nenhuma animação esconde estado real;
  `MotionConfig reducedMotion` + preferência do usuário (Sistema → Preferências).
