# 01 · Base UI-SDK, Tailwind v4 e especificação de animações com Motion

> **Documento do upstream.** Tradução de um documento escrito para o [EP-133 Studio](https://github.com/Loosand/EP133-studio), de Loosand, mantida aqui como registro do design dele. Descreve os planos do upstream, não os deste fork, e alguns caminhos e links citados (como `apps/site` e o workflow de deploy na Vercel) não existem mais neste repositório.

> [中文](../../../architecture/design-polish/01-UI-SDK-TAILWIND-MOTION-SPEC.md) | [English](../../../en/architecture/design-polish/01-UI-SDK-TAILWIND-MOTION-SPEC.md) | **Português (Brasil)**

- Plano geral: [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](../DESIGN_POLISH_AND_UI_ARCHITECTURE.md)
- Fase correspondente: **Phase 0 (organização preliminar e eliminação de drift)**

---

## 1. Fonte única para os design tokens (`packages/ui/src/tokens.css`)

Hoje existem três declarações `@theme` conflitantes: `packages/ui/src/tokens.css`, `apps/studio/src/styles/index.css` (que sobrescreve com a sombra dura em bloco preto `--shadow-te: 5px 5px 0 var(--color-te-ink)` e perde o fallback de fontes chinesas) e `apps/site/src/app/globals.css` (que sobrescreve `--color-ground` / `--color-paper` / `--color-te-muted`).

### 1.1 Regras de convergência
1. **Fonte única de `@theme`**: somente `packages/ui/src/tokens.css` pode definir os tokens globais de cor semântica, fonte, sombra e paleta de hardware.
2. **Remover sobrescritas conflitantes**:
   - Apagar o bloco `@theme` das linhas 12–19 de `apps/studio/src/styles/index.css` e o `@keyframes np-stripe` / `.np-fill-active` das linhas 45–59.
   - Apagar o bloco `@theme` das linhas 9–21 de `apps/site/src/app/globals.css` e o `.ep-grille` das linhas 45–57.
3. **Definição unificada dos tokens principais** (alinhada com `.local/ko2-reference/ui-and-design/design-tokens.md` e com os valores de cor medidos no aparelho real em 4K):

```css
@theme {
  /* Ambiente da bancada e camadas de papel */
  --color-ground: #e6e3dc;
  --color-ground-dot: rgba(35, 31, 32, 0.11);
  --color-paper: #f8f7f3;
  --color-paper-2: #ecebe5;
  --color-paper-3: #d9d7cf;

  /* Chassi e superfícies do hardware EP-133 */
  --color-te-chassis: #e4e3df;       /* painel superior branco quente fosco */
  --color-te-deck: #a8aaa9;          /* painel de controle inferior cinza-médio jateado (1:1 com o hardware) */
  --color-te-plate: #f1f2f2;         /* fundo cinza-claro de guias/Sample Tool */
  --color-te-line-soft: #d1d3d4;     /* linha divisória técnica fina */
  --color-te-grey: #989fa5;
  --color-te-grey-dark: #818e95;
  --color-te-ink: #231f20;
  --color-te-ink-2: #4a4950;
  --color-te-muted: #75737b;
  --color-te-pad: #221f1f;           /* pads preto-carvão */
  --color-te-pad-text: #ebe8de;

  /* cores de sinal TE (uso contido: só para estados ativos principais e elementos do hardware) */
  --color-te-orange: #f05a24;
  --color-te-orange-hot: #f15a22;
  --color-te-orange-soft: #ffd8c7;
  --color-te-blue: #5394b5;
  --color-te-red: #e52817;

  /* display de segmentos (LCD) */
  --color-te-screen: #050506;
  --color-te-screen-text: #ffffff;
  --color-te-screen-orange: #f05424;
  --color-te-screen-blue: #5394b5;
  --color-te-screen-magenta: #bc487d;
  --color-te-screen-sand: #dda574;

  /* cores semânticas de status */
  --color-good: #3fa96b;
  --color-warn: #efb02e;

  /* pilha de fontes (mantém suporte completo a chinês e a números tabulares) */
  --font-num: "DIN Alternate", "Bahnschrift", "D-DIN", "Barlow Semi Condensed", "Arial Narrow", sans-serif;
  --font-sans: "Helvetica Neue", Helvetica, "PingFang SC", "Noto Sans SC", Arial, sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;

  /* sombras de instrumento de precisão (substituem a sombra dura e pesada de 5px 5px 0) */
  --shadow-te: 0 1px 2px rgba(24, 22, 20, 0.05), 0 14px 32px -18px rgba(24, 22, 20, 0.16);
  --shadow-te-sm: 0 1px 2px rgba(24, 22, 20, 0.05), 0 6px 16px -12px rgba(24, 22, 20, 0.12);
  --shadow-te-key: 0 1.5px 0 rgba(35, 31, 32, 0.28);
}
```

---

## 2. Especificação da biblioteca de componentes `@ep133/ui` (com `@ui-sdk/react` como única base de interação)

Hoje `packages/ui` exporta apenas 14 componentes, mas `@ui-sdk/react@0.1.0-beta.19` já traz mais de 50 primitivas headless. Todas as **capacidades de interação padrão e as máquinas de estado de overlays/formulários/atalhos** devem ser fornecidas por meio de wrappers em `@ep133/ui`; a camada de aplicação não pode importar `@ui-sdk/react/*` diretamente.

### 2.1 Componentes existentes: manter e refinar visualmente (14)

| Módulo exportado | `@ui-sdk/react` subjacente | Pontos de refinamento |
| :--- | :--- | :--- |
| `./button` (`Button`, `PlainButton`, `buttonVariants`) | `@ui-sdk/react/button` | Unificar a borda fina e o sutil brilho interno no topo; adicionar feedback opcional de toque leve com `motion`; aposentar o `MINI_BTN_CLS` definido de forma espalhada na camada de aplicação |
| `./checkbox` | `@ui-sdk/react/checkbox` | Alinhar com a moldura fina de 1px e a transição de marcação |
| `./collapsible` | `@ui-sdk/react/collapsible` | Combinar com transições de altura/opacidade ao expandir via `motion`, usado em `InstrumentSection` e nos grupos do sintetizador |
| `./drawer` | `@ui-sdk/react/drawer` | Remover a sombra dura `shadow-[-6px_0_0_rgba(35,31,32,0.18)]`, trocando por uma sombra lateral de deslize precisa e suave + entrada/saída com `motion` |
| `./input` (`Input`, `Textarea`) | `@ui-sdk/react/input` | Unificar os tamanhos compacto/padrão, os slots de prefixo de busca e URL, cobrindo todos os campos de texto do site |
| `./menu` | `@ui-sdk/react/menu` | Unificar a entrada/saída dos menus pop-up e o estado de foco dos itens |
| `./popover` | `@ui-sdk/react/popover` | Absorver a semântica de hover/clique para fixar do `TermTip`, aposentando o estado de pin `useState(false)` escrito à mão na camada de aplicação |
| `./resizable` | `@ui-sdk/react/resizable` | Estilo fino para a alça do divisor (linha de sulco fina + linha laranja destacada no hover) |
| `./segmented-control` | `@ui-sdk/react/segmented-control` | Introduzir um indicador deslizante com `motion` `layoutId`, substituindo a troca em degrau feita só com CSS |
| `./select` | `@ui-sdk/react/select` | Substituir todos os `<select>` nativos e os `PARAM_SELECT_CLS` / `ADDER_SELECT_CLS` escritos à mão |
| `./slider` | `@ui-sdk/react/slider` | Manter para sliders de ajuste fino horizontais/verticais; os parâmetros principais da bancada ficam com os `Knob` / `Fader` abaixo |
| `./surface` (`Card`, `Panel`) | Contêiner puramente de estilo | Alinhar com linhas finas + brilho interno de painel de engenharia; adicionar `InstrumentSection` para substituir a borda preta dura do `ModuleCard` |
| `./tabs` | `@ui-sdk/react/tabs` | Suportar indicador com `motion` `layoutId` |
| `./toggle` | `@ui-sdk/react/toggle` | Unificar os estados de step do sequenciador e os botões de alternância como mute/solo/loop |

### 2.2 Wrappers padrão de `@ui-sdk/react` que precisam ser adicionados (10 novos exports)

| Novo export | `@ui-sdk/react` subjacente | Código cru/com drift que substitui | Especificação de design principal |
| :--- | :--- | :--- | :--- |
| `./tooltip` (`Tooltip`, `TooltipTrigger`, `TooltipContent`) | `@ui-sdk/react/tooltip` | `apps/studio/src/components/ui/hover-tip.tsx` importa `@ui-sdk/react/tooltip` diretamente | Unificar o visual do card `HoverTip` (borda fina de 1px + sombra suave + `<kbd>` de atalho) e o fade-in com `motion` |
| `./toast` (`ToastRegion`, `Toast`, `createToaster`) | `@ui-sdk/react/toast` | `apps/studio/src/components/ui/toast.tsx` importa `@ui-sdk/react/toast` diretamente | Unificar a borda do card de Toast, a faixa de cor de status e a entrada/saída deslizante elástica com `AnimatePresence` |
| `./dialog` (`Dialog`, `AlertDialog`, …) | `@ui-sdk/react/dialog`, `@ui-sdk/react/alert-dialog` | Substitui confirmações por segundo clique escritas à mão / diálogos de confirmação nativos do navegador | Usado para restaurar padrões de fábrica/formatar, sobrescrever slots do hardware e confirmar importação/exportação |
| `./number-input` (`NumberInput`) | `@ui-sdk/react/number-input` | `editingExact` escrito à mão em `DesignControls.tsx`, incremento/decremento escrito à mão em `StepGrid.tsx`, campos numéricos de BPM/Bars/Slot | Steppers `−`/`+` embutidos, ajuste fino pelas setas do teclado, passo de 10x com `Shift` e validação ao perder o foco, com suporte a `--font-num` monoespaçada |
| `./switch` (`Switch`) | `@ui-sdk/react/switch` | Chaves simuladas com `Button` (ex.: quantização automática, monitoramento, alternância iniciante/profissional, permitir gravação no hardware) | Visual de chave de alavanca de hardware de precisão (deslizador de curso curto + estado ativo em laranja TE) |
| `./file-input` (`FileInput`) | `@ui-sdk/react/file-input` | `<input type="file">` ocultos em `SampleLibrary.tsx` / `SampleTab.tsx` / `OfficialArchiveReviewCard.tsx` | Botão de acionamento unificado + estados da área de arrastar e soltar (moldura laranja destacada com `data-[dragging]`) e mensagens de validação de arquivo |
| `./toolbar` (`Toolbar`, `ToolbarButton`, `ToolbarSeparator`) | `@ui-sdk/react/toolbar` | Área de transporte da Topbar, barra de ferramentas de pincel do StepGrid, barra de ações do SoundDesigner | O SDK gerencia automaticamente o foco itinerante pelas setas esquerda/direita e o `role="toolbar"` acessível |
| `./scroll-area` (`ScrollArea`) | `@ui-sdk/react/scroll-area` | `.thin-scroll` em `apps/studio/src/styles/index.css` | Trilho de barra de rolagem fina e estados de interação unificados |
| `./meter` (`Meter`) | `@ui-sdk/react/meter` | Divs de porcentagem escritas à mão (barra de armazenamento de samples de 128 MB, barra de nível de entrada, barra de velocity dos steps) | `aria-valuemin/max/now` embutidos e estilo de marcações segmentadas |
| `./separator` (`Separator`) | `@ui-sdk/react/separator` | `border-l` / `h-4 w-px` espalhados | Divisores finos de engenharia horizontais/verticais unificados |
| `./shortcuts` (`ShortcutsProvider`, `useShortcut`) | `@ui-sdk/react/shortcuts` | `apps/studio/src/components/shell/use-global-shortcuts.ts` | O SDK trata de forma unificada o bloqueio em campos de entrada, o isolamento de escopo dos overlays e o registro de atalhos |

### 2.3 Controles de extensão para instrumentos de hardware (4 novos exports, construídos sobre as capacidades de `@ui-sdk/react`)

| Novo export | Uso | Especificação de interação e visual |
| :--- | :--- | :--- |
| `./knob` (`Knob`) | Parâmetros rotativos do sintetizador como frequência/ressonância/drive/pan/detune | Suporta arrastar o ponteiro na vertical (curso de 270°), ajuste fino pela roda do mouse, ajuste de precisão de 0.1x com `Shift`, duplo clique para voltar ao valor padrão; arco de marcações em SVG no anel externo + linha indicadora + rótulo de parâmetro sem truncamento e leitura em `--font-num` |
| `./fader` (`Fader`) | Envelope ADSR do som, nível de canal, faders de envio de efeitos | Encapsula `@ui-sdk/react/slider` (vertical/horizontal), adicionando trilho rebaixado, escala graduada, capa de fader sólida e ajuste fino com `Shift` |
| `./instrument-section` (`InstrumentSection`) | Contêiner de painel da bancada que substitui o `ModuleCard` | 1px `border-te-ink/15` + brilho interno suave no topo; selo numerado à esquerda (`01` / `02`) + título + slot de ações à direita; integra `Collapsible` |
| `./status-pill` (`StatusPill`) | Pílula de status de conexão, alertas de canal e avisos de conflito MIDI | Pílula compacta que exibe o status principal (em chinês); ao clicar, abre via `@ep133/ui/popover` o diagnóstico detalhado e a correção com um clique |

---

## 3. Lista de aposentadoria de drift e código legado, arquivo por arquivo

### 3.1 Código que contorna `@ep133/ui` e formulários crus

| Caminho do arquivo | Violação atual | Alvo de migração da Phase 0 |
| :--- | :--- | :--- |
| `apps/studio/src/components/ui/hover-tip.tsx` | `import { ... } from "@ui-sdk/react/tooltip"` | Passar a importar de `@ep133/ui/tooltip` |
| `apps/studio/src/components/ui/term-tip.tsx` | `import { ... } from "@ui-sdk/react/popover"` + pin com `useState` escrito à mão | Passar a importar de `@ep133/ui/popover` e simplificar a lógica controlada |
| `apps/studio/src/components/ui/toast.tsx` | `import { ... } from "@ui-sdk/react/toast"` | Passar a importar de `@ep133/ui/toast` |
| `apps/studio/src/components/beat/StepGrid.tsx` | `import { ... } from "@ui-sdk/react/popover"` + células de step com `<button>` nativo | Popover passa a vir de `@ep133/ui/popover`; as ações de step e o seletor de velocity usam componentes de `@ep133/ui` |
| `apps/studio/src/components/shell/RemoteMcpDrawer.tsx` | `<input type="url">` cru na linha 178 | Substituir por `@ep133/ui/input` `<Input type="url" />` |
| `apps/studio/src/components/shell/SampleBankDrawer.tsx` | `<input type="search">` cru na linha 327 | Substituir por `@ep133/ui/input` `<Input type="search" />` |
| `apps/studio/src/components/sounds/SampleLibrary.tsx` | `<input type="file">` cru na linha 642 | Substituir por `@ep133/ui/file-input` `<FileInput />` |
| `apps/studio/src/components/sounds/SampleTab.tsx` | `<input type="file">` cru na linha 205 | Substituir por `@ep133/ui/file-input` `<FileInput />` |
| `apps/studio/src/components/device/OfficialArchiveReviewCard.tsx` | `<input type="file">` cru na linha 114 | Substituir por `@ep133/ui/file-input` `<FileInput />` |
| `apps/studio/src/components/shell/use-global-shortcuts.ts` | `window.addEventListener("keydown")` + `isEditableTarget` escritos à mão | Migrar para `@ep133/ui/shortcuts` |
| `apps/studio/src/components/sounds/use-confirm-action.ts` | Segunda confirmação com timer escrita à mão | Gravações perigosas no hardware passam a usar `@ep133/ui/dialog` (`AlertDialog`) de forma unificada; onde o modo de confirmação leve for mantido, ele é encapsulado apenas como estado visual |
| `apps/studio/src/components/beat/Ep133Unit.tsx` & `apps/site/src/components/HeroEp133Unit.tsx` | Dois componentes paralelos de aparelho real com 1.100 linhas cada + muitos `<button>` crus | Unificar em `@ep133/hardware` `<Ep133Unit />`, com as teclas físicas usando de forma unificada `<Ep133Keycap />` / `<Ep133Pad />` |

### 3.2 Lista de aposentadoria de arquivos CSS legados e migração para Tailwind v4 (2.640 linhas → ponto de entrada mínimo)

| Arquivo CSS original | Linhas | Destino |
| :--- | :---: | :--- |
| `apps/studio/src/styles/ep133-panel.css` | 713 | **Apagar**: todas as regras viram classes utilitárias do Tailwind v4 junto com a refatoração de `@ep133/hardware` |
| `apps/site/src/styles/ep133.css` | 252 | **Apagar**: a home do site oficial reutiliza `@ep133/hardware` diretamente |
| `apps/studio/src/styles/beat.css` | 326 | **Apagar**: migrar para classes Tailwind dentro de componentes como `StepGrid`, `PatternList`, `ScoreView` |
| `apps/studio/src/styles/song.css` | 301 | **Apagar**: migrar para classes Tailwind dentro dos componentes `SongArranger` e `SongExportPanel` |
| `packages/hardware/src/ep133.css` | 853 | **Desmontar e enxugar (meta < 60 linhas ou inline)**: layout, carcaça e botões passam todos para Tailwind v4; manter só pouquíssimas regras que não dá para expressar como utilitárias, como sombras/máscaras do display de segmentos em SVG; apagar `@keyframes ko-svg-flash` e `@keyframes ko-led-pulse` |
| `apps/studio/src/styles/index.css` | 92 | **Enxugar (< 45 linhas)**: manter só `@import "tailwindcss"`, `@import "@ep133/ui/tokens.css"`, o fundo pontilhado e as regras do contêiner de viewport; remover o `@theme` duplicado e o `@keyframes np-stripe` |
| `apps/site/src/app/globals.css` | 57 | **Enxugar (< 30 linhas)**: remover o `@theme` duplicado e o `.ep-grille` |

---

## 4. Especificação do sistema de animações `motion/react`

Adotar `motion` de forma unificada em `packages/ui`, `packages/hardware`, `apps/studio` e `apps/site`, com `@ep133/ui/motion` exportando as curvas físicas globais do site. É terminantemente proibido escrever à mão `@keyframes` espalhados ou valores de `duration` inconsistentes dentro de cada componente.

### 4.1 Presets de animação unificados (`@ep133/ui/motion`)

```ts
// exportações planejadas de packages/ui/src/motion.ts
export { AnimatePresence, MotionConfig, motion } from "motion/react";

export const SPRING_KEYCAP = {
  type: "spring" as const,
  stiffness: 680,
  damping: 32,
  mass: 0.6,
};

export const SPRING_INDICATOR = {
  type: "spring" as const,
  stiffness: 500,
  damping: 36,
};

export const SPRING_OVERLAY = {
  type: "spring" as const,
  stiffness: 420,
  damping: 34,
};

export const TACTILE_PRESS = {
  y: 1.5,
  scale: 0.985,
};
```

### 4.2 Cenários de uso e limites de desempenho

| Cenário | Implementação com Motion | Restrição de desempenho |
| :--- | :--- | :--- |
| **Pressionar teclas e pads do aparelho real** | `motion.button` + `whileTap={TACTILE_PRESS}` + `transition={SPRING_KEYCAP}`; acionamentos pelo teclado disparam `animate` em sincronia | Alterar só `transform`, zero reflow |
| **Topbar / Tab da bancada / SegmentedControl** | `motion.span layoutId="..."` + `transition={SPRING_INDICATOR}` | `layoutId` único dentro do mesmo grupo, para evitar que o indicador voe por engano entre views |
| **Drawer / Popover / Tooltip / Dialog / Toast** | Transições leves e ágeis de escala/deslocamento, combinando o estado de `@ui-sdk/react` com `AnimatePresence` | Suporta `<MotionConfig reducedMotion="user">` |
| **Listras de progresso da NowPlayingBar** | Usar `motion.div` no lugar do antigo `@keyframes np-stripe` em CSS (`animate={{ backgroundPositionX: ["0px", "16px"] }}`) | Roda só durante a reprodução; a animação é desmontada imediatamente quando a reprodução para |
| **Caminhos de áudio de alta frequência (limite de 60fps)** | Destaque do playhead do StepGrid, barras de VU em 4 cores do Ep133Screen, Canvas de forma de onda/FFT do SoundDesigner | **Proibido** anexar animações de layout do `motion` às células de step ou segmentos de VU que atualizam em alta frequência; continuar usando desenho direto no Canvas ou atualização de atributos SVG |
