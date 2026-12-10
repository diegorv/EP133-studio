# Especificação de Refinamento Geral de Design e Refatoração da Arquitetura de UI do koko.133studio

> **Documento do upstream.** Tradução de um documento escrito para o [EP-133 Studio](https://github.com/Loosand/EP133-studio), de Loosand, mantida aqui como registro do design dele. Descreve os planos do upstream, não os deste fork, e alguns caminhos e links citados (como `apps/site` e o workflow de deploy na Vercel) não existem mais neste repositório.

> [中文](../../architecture/DESIGN_POLISH_AND_UI_ARCHITECTURE.md) | [English](../../en/architecture/DESIGN_POLISH_AND_UI_ARCHITECTURE.md) | **Português (Brasil)**

- Data do documento: 2026-11-30
- Repositório: [Loosand / EP133-studio](https://github.com/Loosand/EP133-studio)
- Diretório de material de referência: `.local/ko2-reference/` (material de referência local, excluído via `.gitignore`; contém as fotos oficiais em 4K do hardware EP-133 K.O. II da Teenage Engineering, 402 SVGs oficiais, a interface e os estilos computados do EP Sample Tool, a matriz de operações do OS 2.5 e a especificação do display de segmentos)

### Índice completo dos documentos de especificação

| Subdocumento | Fases cobertas | Conteúdo principal |
| :--- | :--- | :--- |
| [01 · Base UI-SDK, Tailwind v4 e Especificação de Animação com Motion](./design-polish/01-UI-SDK-TAILWIND-MOTION-SPEC.md) | **Phase 0** | Fonte única para os tokens `@theme`, lista de componentes faltantes no `@ep133/ui` (incluindo `@ui-sdk/react` e primitivas de instrumento de hardware), aposentadoria arquivo por arquivo do drift e do CSS legado, convenções de `motion` e limites vermelhos de performance |
| [02 · Componentes 1:1 do Aparelho Real EP-133 K.O. II e Especificação da Máquina de Estados do Hardware](./design-polish/02-EP133-HARDWARE-1TO1-SPEC.md) | **Phase 0 + Phase 1** | Arquitetura de fonte única do `@ep133/hardware` unificando os dois apps, reprodução 1:1 das proporções/materiais/knobs 3D/teclas rebaixadas do aparelho real em 4K, máquina de estados de modos do OS 2.5 integrada ao display de segmentos |
| [03 · Especificação de Refinamento do Shell e das Quatro Bancadas](./design-polish/03-WORKBENCHES-AND-SHELL-SPEC.md) | **Phase 1–4** | Enxugamento da barra superior e `InstrumentSection`, integração bidirecional com o sequenciador de batidas, bancada de Som com cara de instrumento e fusão com o Sample Tool, refinamento do Arranjo e das configurações do Dispositivo, fechamento em todo o site |

---

## 1. Objetivos e Princípios de Design de Engenharia

O objetivo deste projeto é refinar o koko.133studio, transformando-o de uma "ferramenta companheira de hardware que funciona" em **uma estação de trabalho de instrumento refinada, cuja sensação, visual e lógica de interação se aproximem de um Teenage Engineering EP-133 K.O. II real**. Não basta o painel da unidade principal ser uma reprodução fiel 1:1; o sequenciamento de batidas, a síntese de som, o gerenciamento de samples, o arranjo de Song e as configurações do dispositivo também precisam seguir a mesma linguagem de design industrial de precisão.

Para que a implementação não continue acumulando dívida histórica e fragmentação visual, toda mudança segue rigorosamente estes quatro princípios de engenharia:

1. **Acabamento de nível hardware (Hardware-Grade Craft)**
   - Proporções do corpo, textura dos materiais, chanfros das teclas, flanges dos knobs, canaletas dos faders, a máquina de estados de 66 ícones do display de segmentos e a lógica de combinações de teclas são todos alinhados às imagens oficiais em `.local/ko2-reference/` e ao manual do OS 2.5. Nada de "estilo adesivo chapado".
   - As bancadas ao redor abandonam a cara de caixa de ferramentas de back-office, com "molduras pretas grossas empilhadas + formulários web padrão", e passam para uma superfície de controle de hardware de precisão (camadas de linhas finas, fundo em grade de engenharia, foco em laranja TE contido, tipografia bilíngue sem cortes).
2. **`@ui-sdk/react` + `@ep133/ui` como a única base de componentes**
   - Todas as primitivas de interação de UI padrão (botões, toggles, sliders, campos numéricos, selects, popovers, tooltips, drawers, diálogos, seletores de arquivo, áreas de rolagem, Toast, atalhos globais) devem ser construídas sobre as máquinas de estado headless e os recursos de acessibilidade do `@ui-sdk/react`, e **expostas de forma unificada pela abstração do `@ep133/ui`**.
   - É proibido que componentes de negócio contornem o `@ep133/ui` importando `@ui-sdk/react/*` diretamente, escrevam `<input>` / `<select>` nativos crus ou reinventem Hooks de interação escritos à mão com lógica de teclado/foco/timer.
3. **Tailwind CSS v4 como a única solução principal de estilo (Tailwind-First)**
   - Aposentar por completo as folhas de estilo `.css` avulsas legadas e os nomes de classe semânticos com prefixo (`ko-*`, `beat-*`, `song-*`, `ep-*`). Todo layout de componente, variantes e estados responsivos são expressos com classes utilitárias do Tailwind v4 + design tokens `@theme` + `cva` / `cn()`.
   - Os arquivos CSS mantêm apenas os tokens `@theme` da camada de entrada e as pouquíssimas texturas de material de hardware ou regras específicas de SVG que não dá para expressar com classes utilitárias.
4. **`motion` (`motion/react`) controla todas as animações**
   - Adotar o `motion` como motor global de animação para cuidar do retorno ao pressionar teclas, do indicador compartilhado de Tab / SegmentedControl (`layoutId`), da entrada/saída de Drawer / Popover / Tooltip / Toast e do feedback interativo; aposentar `@keyframes` escritos à mão e `transition` de CSS espalhados.
   - Em caminhos numéricos de alta frequência, como o espectro de áudio a 60fps, o playhead de steps e o medidor VU em tempo real, é proibido disparar re-layout do React ou animações de layout caras; a renderização deve ficar sem tremores.

---

## 2. Inventário Atual do Código de UI e Lista de Drift

Um inventário completo de `packages/ui`, `packages/hardware`, `apps/studio` e `apps/site` encontrou **5 categorias claras de drift de código e design**, que precisam ser alinhadas e limpas antes de qualquer refinamento em larga escala:

### 2.1 Drift 1: corpo do hardware EP-133 duplicado em dois JSX + gravemente dividido em três CSS

| Camada | Arquivo atual | Tamanho | Problema |
| :--- | :--- | :--- | :--- |
| **Painel de hardware do Studio** | `apps/studio/src/components/beat/Ep133Unit.tsx` | 1.145 linhas | Implementa separadamente, dentro do Studio, o gabinete da unidade inteira, knobs, faders, Pads e o estado de interação |
| **Painel de hardware do Hero do site** | `apps/site/src/components/HeroEp133Unit.tsx` | 1.079 linhas | Copia uma renderização quase paralela do hardware EP-133, que ficou descolada da evolução do Studio |
| **Pacote de hardware compartilhado** | `packages/hardware/src/ep133-screen.tsx` | 353 linhas | O `@ep133/hardware` hoje só extrai `Ep133Screen` e `SCREEN_LAYERS`; não assume o gabinete da unidade nem os controles físicos |
| **Estilos de hardware divididos em três** | `packages/hardware/src/ep133.css` (853 linhas)<br>`apps/studio/src/styles/ep133-panel.css` (713 linhas)<br>`apps/site/src/styles/ep133.css` (252 linhas) | **1.818 linhas no total** | O mesmo aparelho é sobrescrito camada sobre camada por três arquivos CSS (`.ko-unit` / `.ep-unit` etc.); qualquer ajuste local facilmente gera drift visual entre os dois apps |

> **Meta de correção**: concentrar totalmente o `Ep133Unit` e suas primitivas de controle físico no `@ep133/hardware` como fonte única da verdade, com Studio e Site apenas passando estado e callbacks; eliminar os três CSS escritos à mão e convertê-los para Tailwind v4 junto com os componentes.

### 2.2 Drift 2: inchaço de CSS legado escrito à mão (2.640 linhas no total, 171 classes com prefixo customizado)

O repositório tem hoje 8 arquivos CSS (**2.640 linhas** no total), e os componentes de negócio têm **171** ocorrências de nomes de classe legados `ko-*`, `beat-*`, `song-*`, `ep-*`:

| Arquivo CSS | Linhas | Responsabilidade atual | Estratégia de consolidação e aposentadoria |
| :--- | :---: | :--- | :--- |
| `packages/hardware/src/ep133.css` | 853 | `Ep133Screen` e estilos antigos `.ko-*` | Reescrever como classes do Tailwind v4; as pouquíssimas regras de contorno SVG/máscara de segmentos ficam inline ou mantidas de forma enxuta |
| `apps/studio/src/styles/ep133-panel.css` | 713 | Sobrescritas do painel no Studio, estilos de Pad, Fader e knob | **Excluir**; migrar tudo para Tailwind v4 junto com o `@ep133/hardware` |
| `apps/studio/src/styles/beat.css` | 326 | Estilos de `StepGrid`, `PatternList`, `ScoreView` etc. | **Excluir**; migrar tudo para classes do Tailwind v4 nos componentes correspondentes |
| `apps/studio/src/styles/song.css` | 301 | Estilos de `SongArranger`, `SongExportPanel` | **Excluir**; migrar tudo para classes do Tailwind v4 nos componentes correspondentes |
| `apps/site/src/styles/ep133.css` | 252 | Estilos de hardware exclusivos do `HeroEp133Unit` do site | **Excluir**; usar o `@ep133/hardware` de forma unificada |
| `apps/studio/src/styles/index.css` | 92 | Estilos de entrada do Studio, regras de altura do shell, animação `.np-stripe` | Manter uma entrada enxuta (`@import "tailwindcss"` + `@ep133/ui/tokens.css` + fundo pontilhado); remover sobrescritas duplicadas de `@theme`, remover `@keyframes np-stripe`, expressar as restrições do shell com classes do Tailwind sempre que possível |
| `apps/site/src/app/globals.css` | 57 | Estilos de entrada do site, `.ep-grille` e uma sobrescrita `@theme` própria | Remover o `@theme` conflitante e o `.ep-grille`; reutilizar `@ep133/ui/tokens.css` e `@ep133/hardware` |
| `packages/ui/src/tokens.css` | 46 | Fonte única de tokens do design system | Ampliar e consolidar como a única fonte de tokens `@theme` de todo o site |

### 2.3 Drift 3: design tokens sobrescritos nos dois apps (Token Drift)

Comparando `packages/ui/src/tokens.css`, `apps/studio/src/styles/index.css` e `apps/site/src/app/globals.css`, cada um dos três define valores `@theme` diferentes, fazendo com que o mesmo componente apareça com sombras, fundos e fontes diferentes no Studio e no Site:

- **Drift de sombra**: `packages/ui/src/tokens.css` define uma sombra suave e precisa `--shadow-te: 0 1px 2px rgba(24,22,20,0.05), 0 14px 32px -18px rgba(24,22,20,0.18)`, mas `apps/studio/src/styles/index.css` a sobrescreve à força com uma sombra de bloco dura e grosseira `--shadow-te: 5px 5px 0 var(--color-te-ink)`. Esse é um dos motivos diretos de o Studio hoje parecer ter "molduras pretas grossas com cortes duros".
- **Drift de cor de fundo e de texto**: `apps/site/src/app/globals.css` sobrescreve por conta própria `--color-ground: #eceae3`, `--color-paper: #faf9f6`, `--color-te-muted: #75737b`, que não batem com os `#e6e3dc` / `#f8f7f3` / `#86848b` do `tokens.css`.
- **Drift da pilha de fontes**: o `--font-sans` sobrescrito em `apps/studio/src/styles/index.css` deixa de fora `"PingFang SC"` e `"Noto Sans SC"`, enquanto `tokens.css` e `globals.css` já incluem os fallbacks de fonte chinesa.

> **Meta de correção**: só o `packages/ui/src/tokens.css` pode definir os tokens semânticos base; excluir as sobrescritas `@theme` duplicadas em `apps/studio/src/styles/index.css` e `apps/site/src/app/globals.css`.

### 2.4 Drift 4: contornar o `@ep133/ui`, controles de formulário crus e Hooks de estado escritos à mão

O inventário de `apps/studio/src` encontrou as seguintes ocorrências de "contornar ou subutilizar o `@ui-sdk/react`" (o `packages/ui` já tem `@ui-sdk/react@0.1.0-beta.19` instalado; o pacote oferece na prática mais de 50 primitivas, mas hoje só 14 estão encapsuladas e exportadas):

1. **Camada de negócio importando `@ui-sdk/react` diretamente (contornando o `@ep133/ui`)**:
   - `apps/studio/src/components/ui/hover-tip.tsx` → usa `@ui-sdk/react/tooltip` diretamente
   - `apps/studio/src/components/ui/term-tip.tsx` → usa `@ui-sdk/react/popover` diretamente (e ainda escreve à mão um `useState(false)` para o estado `pinned`)
   - `apps/studio/src/components/ui/toast.tsx` → usa `@ui-sdk/react/toast` diretamente
   - `apps/studio/src/components/beat/StepGrid.tsx` → usa `@ui-sdk/react/popover` diretamente
2. **Camada de negócio escrevendo `<input>` nativo cru**:
   - `apps/studio/src/components/shell/RemoteMcpDrawer.tsx` (L178, `<input type="url">` cru) → deveria usar o `<Input>` do `@ep133/ui`
   - `apps/studio/src/components/shell/SampleBankDrawer.tsx` (L327, `<input type="search">` cru) → deveria usar o `<Input>` do `@ep133/ui`
   - `apps/studio/src/components/sounds/SampleLibrary.tsx` (L642), `SampleTab.tsx` (L205), `OfficialArchiveReviewCard.tsx` (L114) com `<input type="file">` cru → deveriam encapsular de forma unificada o `@ui-sdk/react/file-input` em um `<FileInput>` do `@ep133/ui`
3. **Camada de negócio escrevendo `<button>` cru e Hooks à mão**:
   - `Ep133Unit.tsx` e `StepGrid.tsx` têm muitos `<button>` nativos: os gatilhos de UI padrão entre eles (como botões de ação do painel, troca de modo, gatilhos do menu de Step) devem convergir para o `<Button>` / `<Toggle>` do `@ep133/ui`; já as teclas e pads do aparelho real devem ser abstraídos no `@ep133/hardware` como primitivas de controle físico dedicadas (`HardwareKeycap`, `HardwarePad`).
   - `apps/studio/src/components/shell/use-global-shortcuts.ts` escreve à mão `window.addEventListener("keydown")` e a verificação `isEditableTarget` → avaliar a migração para `@ui-sdk/react/shortcuts` (que é naturalmente compatível com o contexto de camadas de `Popover` / `Dialog` / `Menu`).
   - `apps/studio/src/components/sounds/use-confirm-action.ts` escreve à mão um timer de duplo clique → ações perigosas de gravação/exclusão no hardware devem ser tratadas de forma unificada com `@ui-sdk/react/alert-dialog` ou com uma primitiva de confirmação do `@ep133/ui`.
   - **Primitivas do `@ui-sdk/react` ainda não adotadas por completo**: `number-input` (para substituir o ajuste fino escrito à mão de números de pitch/duração/ATK/REL/BPM/slot), `switch`, `toolbar`, `scroll-area`, `meter` (VU/CPU/uso de memória de samples), `separator`, `dialog` / `alert-dialog`, `tooltip`, `toast`, `file-input`, `gesture`.

### 2.5 Drift 5: animações CSS escritas à mão e transições espalhadas

As animações estão hoje espalhadas em CSS escrito à mão, desconectadas da semântica de estado e de interação:

- `apps/studio/src/styles/index.css`: `@keyframes np-stripe` (animação de listras da barra de progresso do `NowPlayingBar`)
- `packages/hardware/src/ep133.css`: `@keyframes ko-svg-flash`, `@keyframes ko-led-pulse`, além de `transition` de CSS espalhados em knobs/teclas
- `apps/studio/src/styles/song.css`: `transition: opacity 0.1s` espalhados

> **Meta de correção**: consolidar tudo em `motion/react` (via o `MotionConfig` fornecido pelo `@ep133/ui` e presets unificados de variantes de animação/parâmetros físicos) e remover os `@keyframes` escritos à mão.

---

## 3. Arquitetura em Camadas Alvo e Sistema de Componentes

```mermaid
flowchart TD
    SDK["@ui-sdk/core + @ui-sdk/react (máquinas de estado headless / A11y / overlays / atalhos)"]
    Motion["motion/react (animações com física de mola / layoutId / AnimatePresence)"]
    TW["Tailwind CSS v4 + @ep133/ui/tokens.css"]

    SDK --> UI
    Motion --> UI
    TW --> UI

    UI["@ep133/ui (a única biblioteca padrão de UI e controles de instrumento)"]
    HW["@ep133/hardware (os únicos componentes do hardware EP-133 K.O. II e de interação física)"]

    UI --> HW
    Motion --> HW
    TW --> HW

    UI --> Studio["apps/studio (bancadas Beat / Sounds / Song / Device)"]
    HW --> Studio
    UI --> Site["apps/site (site oficial / demos interativas)"]
    HW --> Site
```

### 3.1 Lista de complementos e upgrades do `@ep133/ui`

#### A. Primitivas de UI padrão encapsuladas sobre o `@ui-sdk/react` (proibido contorná-las em qualquer parte do site)

| Componente | Módulo `@ui-sdk/react` subjacente | Responsabilidade principal e convergência visual |
| :--- | :--- | :--- |
| `Tooltip` | `@ui-sdk/react/tooltip` | Substitui o Tooltip referenciado diretamente na camada de negócio, suporta entrada/saída com `motion`, absorve o `HoverTip` |
| `Toast` / `Toaster` | `@ui-sdk/react/toast` | Substitui a primitiva de Toast usada crua em `toast.tsx`; oferece ícones de status unificados e animação elástica de entrada/saída |
| `Dialog` / `AlertDialog` | `@ui-sdk/react/dialog`, `alert-dialog` | Para confirmar operações perigosas no hardware (formatar, excluir projeto, sobrescrever slot) e para os diálogos de importação/exportação de projeto |
| `NumberInput` | `@ui-sdk/react/number-input` | Para entrada numérica precisa e incremento de BPM, Swing, Bars, ATK/REL, Midi Channel, Sample Slot etc. |
| `Switch` | `@ui-sdk/react/switch` | Para chave de monitoramento, chave de loop, quantização automática, troca entre modo Pro/Iniciante |
| `FileInput` | `@ui-sdk/react/file-input` | Substitui todos os `<input type="file">` ocultos; unifica uploads locais de WAV/AIFF/FLAC e `.pak`/`.ppak` e as áreas de arrastar e soltar |
| `Toolbar` | `@ui-sdk/react/toolbar` | Para a área de transporte da Topbar, a barra de ferramentas de pincel do StepGrid, a barra de ações do SoundDesigner; gerencia automaticamente o foco itinerante pelas setas |
| `ScrollArea` | `@ui-sdk/react/scroll-area` | Substitui o `.thin-scroll` escrito à mão; oferece uma barra de rolagem fina e precisa consistente e máscara de viewport |
| `Meter` | `@ui-sdk/react/meter` | Para a barra de memória de samples de 128 MB, nível de entrada, barra de velocity dos steps |
| `Separator` | `@ui-sdk/react/separator` | Divisores de linha fina unificados, substituindo a colcha de retalhos inconsistente de `border-*` por toda parte |
| `Tabs` / `SegmentedControl` | `@ui-sdk/react/tabs`, `segmented-control` | Acrescenta um indicador deslizante com `layoutId` do `motion`, mantendo a máquina de estados de teclado e acessibilidade |

#### B. Primitivas de extensão no estilo instrumento de hardware (para substituir sliders crus nas áreas de parâmetros das bancadas)

| Controle | Uso | Requisitos de interação e animação |
| :--- | :--- | :--- |
| `Knob` (knob de precisão) | CutOff / Resonance / Drive / Pan / Detune etc. do sintetizador | Arrastar para cima/baixo para ajustar, segurar `Shift` para ajuste fino de 0.1x, duplo clique para resetar, ajuste fino pela roda do mouse; arco de marcações SVG externo + leitura numérica em tempo real; baseado nos helpers de ponteiro/valor do `@ui-sdk/react` |
| `Fader` (fader de precisão) | Nível de mixagem, Send FX, bancos de faders verticais de ADSR | Trilho rebaixado + marcações + capa de fader sólida; suporta ajuste fino com `Shift` e duplo clique para zerar |
| `InstrumentSection` | Substitui o atual `ModuleCard` empilhado com molduras pretas grossas | Borda de linha fina (linha de engenharia suave de `1px`), selo numerado (`01`, `02`), cabeçalho recolhível, espaço em branco limpo para respirar |
| `StatusPill` | Pílula para status de conexão, modo de reprodução, status de sincronização e dicas curtas em chinês | Substitui grandes blocos de dicas em inglês; oferece um Popover de diagnóstico que expande ao clicar |

### 3.2 Arquitetura de componente único do aparelho real no `@ep133/hardware`

Unificar e refatorar `apps/studio/src/components/beat/Ep133Unit.tsx` e `apps/site/src/components/HeroEp133Unit.tsx` em uma árvore modular de componentes dentro do `@ep133/hardware`:

- `<Ep133Unit />`: contêiner de montagem da unidade inteira, diagramado estritamente na proporção `240 × 176 mm` do aparelho real e na proporção das duas zonas, superior e inferior
- `<Ep133TopBar />`: placa de identificação das 6 conexões no topo (`OUTPUT` / bloco laranja `INPUT` / `SYNC` / `MIDI` / `USB` / `POWER`) e a chave deslizante laranja de energia saliente no canto superior direito + uma matriz de 12×12 furos de alto-falante com profundidade
- `<Ep133Screen />`: LCD de segmentos com aspecto de vidro (com 66 estados de ícones, display de 7 segmentos de 3 dígitos, anéis de nível X/Y, barras VU de 4 cores, padrão sutil embutido dos segmentos apagados e reflexo diagonal de vidro)
- `<Ep133Knob />`: os knobs 3D do aparelho real X (laranja) / Y (preto) / VOLUME (branco) (flange de base + haste cinza + tampa superior brilhante + linha indicadora giratória, com suporte a rotação arrastando o ponteiro e ajuste fino com `Shift`)
- `<Ep133Fader />`: o fader do lado esquerdo do aparelho real (canaleta funda + marcações na linha central + capa de fader sólida + dicas de marcação dos 12 parâmetros)
- `<Ep133Keycap />` / `<Ep133Pad />`: suportam vários tipos de tecla do aparelho real (laranja `RECORD`/`SAMPLE`, cinza-claro `A-D`/`-/+`/`SHIFT`/`ERASE`, pads numéricos carvão-escuro `0-9/./ENTER`), com animação realista de afundar ao pressionar via `motion` e um ponto de LED indicador no topo

### 3.3 Convenções de animação com `motion`

- Envolver o shell raiz em `<MotionConfig reducedMotion="user">` para respeitar a preferência do sistema por movimento reduzido.
- Definir constantes de animação unificadas no `@ep133/ui` (para evitar durações e curvas de Bézier hard-coded por toda parte):
  - **Feedback mecânico de tecla (Tactile Press)**: `whileTap={{ y: 1.5, scale: 0.985 }}`, uma mola de alta rigidez e baixa latência (`stiffness: 650, damping: 32`), que dá a sensação de acionar uma tecla sem ficar arrastada.
  - **Slider de troca de estado (Segmented / Tabs)**: usar animação de layout compartilhado com `layoutId` (`stiffness: 480, damping: 34`).
  - **Overlays e drawers (Drawer / Popover / Tooltip / Toast)**: usar entrada/saída leve e amortecida, atrelada ao estado de abertura do `@ui-sdk/react`, evitando o aparecimento instantâneo e duro.
  - **Caminhos de áudio/steps em tempo real de alta frequência**: o destaque do playhead de Step, as barras de nível VU e o Canvas de forma de onda/espectro continuam com desenho direto por estado/Canvas, sem animação de re-layout do React.

---

## 4. Especificação de Refinamento Visual e de Interação 1:1 Baseada no Material Oficial

Tomando como referência os materiais oficiais em `.local/ko2-reference/`, os padrões de refinamento de cada parte são os seguintes:

### 4.1 Sistema de cores e materiais de superfície (referência: `front-top-view-lit.jpg` & `design-tokens.md`)

- **Ambiente geral das bancadas**: manter a base de papel com grade de engenharia/pontilhado (`#E6E3DC` / `#F1F2F2`); os cards de módulo são separados por linhas finas cinza-claro contidas e sombras sutis em camadas, **sem usar mais a sombra pesada de moldura preta grossa `5px 5px 0`**.
- **Laranja de destaque da marca TE (`#F05A24` / `#F15A22`)**: reservado para estados ativos principais, armar gravação, `INPUT`/`SAMPLE`/`RECORD`, o knob X e os CTAs principais, para chamar a atenção num relance sem inundar a tela.
- **Pintura em dois tons do corpo do EP-133**:
  - Painel superior: painel branco quente fosco (`#E4E3DF`), com `K.O. II`, o japonês laranja `サンプラー` e `128 MB SAMPLER COMPOSER` impressos no canto superior esquerdo (com a mesma hierarquia delicada de relevo/serigrafia do aparelho real).
  - Painel de controle inferior: o **painel cinza-médio jateado do aparelho real (`#A8AAA9`, textura de microgranulado metálico)**, recuperando o forte contraste entre ele e as teclas branco-claro, os pads carvão e o knob laranja.
  - Serigrafia e linhas-guia: as linhas de chamada `BPM — METRONOME`, `GAIN`, `SWING` e os rótulos `LEVEL / PITCH / TIME / LPF / HPF / →FX / ATK / REL / PAN / TUNE / VEL / MOD` acima dos Pads alinhados com precisão (correspondendo a `pads-top-closeup.png` e `xy-knobs-and-lit-lcd.jpg`).

### 4.2 Fechando o ciclo dos controles do aparelho real e da máquina de estados do OS 2.5 (referência: `controls-and-workflow.md` & `lcd-states.md`)

1. **Troca dos modos principais**: os estados `MAIN` / `SOUND` / `TEMPO` / `KEYS` / `FADER` / `SAMPLE` / `TIMING` / `FX` / `ERASE` / `SHIFT` podem ser acionados/combinados no aparelho real, e os 3 dígitos no centro do display de segmentos e os ícones ao redor mudam em sincronia:
   - `MAIN`: mostra o compasso.tempo.step atual (por exemplo `1.1.1`), acendendo `MAIN` + o `GROUP A-D` ativo + `BAR`/`TIC`.
   - `TEMPO`: mostra o BPM inteiro/decimal; toques repetidos suportam Tap Tempo; girar o knob X ajusta o BPM em tempo real (60–180), Y ajusta o volume do metrônomo; `SHIFT + TEMPO` alterna para o modo `LOOP`.
   - `TIMING`: X escolhe a grade de steps (1/1 ~ 1/32), Y ajusta o Swing; o display de segmentos acende `SWING` e `QUANTIZE/FREE`.
   - `FADER`: `FADER + Pad` alterna entre os 12 parâmetros de modulação e acende o LED do Pad correspondente; mover o fader dá feedback em tempo real na barra indicadora de Fader de quatro níveis do display de segmentos e nos anéis X/Y.
   - `SOUND` / `KEYS` / `FX`: clicar em um Pad toca o som/nota da escala correspondente, com acionamento pelo teclado e destaque bidirecional com o MIDI do hardware.

### 4.3 Requisitos de refinamento das quatro bancadas

1. **Bancada de Batidas (Beat Workbench)**
   - Integração bidirecional entre o aparelho real à esquerda e o sequenciador à direita: trocar de Group, clicar em Pads, alterar BPM/Swing/Grid e o step em reprodução fazem o LCD e os LEDs dos Pads do aparelho real reagirem em sincronia.
   - Trilhas com afinação (como `jbass` / `wurli` / `flute`) passam de edição em texto puro para uma interação de steps de pitch compacta e intuitiva/popover de ajuste fino (baseado em Popover + NumberInput do `@ep133/ui`).
   - Recolher o grande aviso em inglês de conflito de canal MIDI na parte de baixo em uma pílula de status interativa em chinês (por exemplo "3 trilhas sobrepõem notas dos pads · clique para resolver" (「3 个音轨与打击垫音符重叠 · 点击处理」)), para não ocupar a área principal do sequenciador.
2. **Bancada de Som (Sound Designer & Sample Library)**
   - **Painel de parâmetros do sintetizador com cara de instrumento**: refatorar por completo a atual coluna longa de sliders finos e rótulos em chinês cortados, transformando-a em conjuntos de knobs de precisão e faders verticais agrupados por motor / nível e pitch / envelope / filtro, garantindo que todos os rótulos em chinês e inglês fiquem completos e legíveis.
   - **Refinamento das visualizações de forma de onda/espectro/ADSR**: manter o estilo de osciloscópio de instrumento com fundo escuro e acrescentar marcações de grade mais nítidas e feedback visual integrado ao envelope.
   - **Sample Library adota a linguagem de design do EP Sample Tool**: incorporar a sensação de tabela com réguas e o índice de categorias em estilo marcador à direita (`KICK / SNARE / CYMB / PERC / BASS / MELOD / LOOP / USER / SFX`) de `.local/ko2-reference/ui-and-design/sample-tool-disconnected.png`, tudo controlado de forma unificada por `Input`, `FileInput` e `Meter` do `@ep133/ui`.
3. **Bancada de Arranjo (Song Arranger)**
   - Reforçar a sensação de instrumento da Timeline: acrescentar uma régua de compassos clara, um playhead em tempo real, blocos com as cores TE mais contidos, incremento do número de repetições (no estilo `NumberInput`) e continuidade conceitual com o `COMMIT` / `Song List` do aparelho real.
   - Reorganizar o peso visual da seção inferior "Seções disponíveis" (“可用段落”) e da seção à direita "Exportar e arquivar" (“导出与存档”), eliminando a sensação rígida de tabela.
4. **Dispositivo e Sistema (Device & System)**
   - Reorganizar o layout de acordo com `midi-system-and-specs.md` e a especificação das configurações `SYSTEM`: a barra de memória de samples de 128 MB (`Meter`), as configurações de porta e canal do Web MIDI (`Select` / `Switch`), o fluxo do monitor MIDI e o painel de backup/restauração de `.pak`/`.ppak` adotam todos a mesma especificação de card de instrumento de precisão.
5. **Barra superior e shell de navegação (Topbar & Shell)**
   - Reduzir a densidade de botões da barra superior: substituir a atual fileira apertada de mais de 15 botões por grupos claros (marca + as Tabs das quatro bancadas | área central de transporte | conexão do dispositivo + drawers auxiliares/idioma/modo Iniciante (新手模式)); as Tabs usam um indicador com `motion`.

---

## 5. Roteiro de Implementação em Fases (Phase 0 → Phase 4)

### Phase 0: Organização preliminar e eliminação do drift (trabalho de fundação, sem misturar mudanças de funcionalidades de negócio)
1. **Introduzir o `motion` e estabelecer uma fonte única de animação e tokens no `@ep133/ui`**
   - Instalar o `motion` em `packages/ui` e em `apps/studio` / `apps/site`, e limpar as sobrescritas conflitantes de `@theme` em `apps/studio/src/styles/index.css` e `apps/site/src/app/globals.css`.
2. **Completar o encapsulamento do `@ui-sdk/react` no `@ep133/ui` e os controles de instrumento**
   - Completar `Tooltip`, `Toast`, `Dialog`/`AlertDialog`, `NumberInput`, `Switch`, `FileInput`, `Toolbar`, `ScrollArea`, `Meter`, `Separator`.
   - Adicionar controles de instrumento de hardware: `Knob`, `Fader`, `InstrumentSection`, `StatusPill`.
3. **Limpar os desvios da camada de negócio e as implementações duplicadas do hardware**
   - Limpar as 4 importações diretas de `@ui-sdk/react/*` e os 5 `<input>` crus em `apps/studio`; avaliar a migração do `use-global-shortcuts.ts` para `@ui-sdk/react/shortcuts`.
   - Unificar `Ep133Unit` e `HeroEp133Unit` em uma única implementação no `@ep133/hardware`.
   - Reescrever `beat.css`, `song.css`, `ep133-panel.css`, `apps/site/src/styles/ep133.css`, `packages/hardware/src/ep133.css` em Tailwind v4, excluir os arquivos CSS redundantes e remover todos os `@keyframes` escritos à mão.

### Phase 1: Upgrade da base visual de todo o site + esculpir 1:1 o corpo do aparelho real EP-133
- Refazer a `Topbar`, o `ViewLayout` e a base dos cards `InstrumentSection`, estabelecendo um tom visual de instrumento de precisão TE de alta fidelidade.
- Concluir a reconstrução visual 1:1 do `<Ep133Unit />` com base nas imagens originais do hardware em 4K (corpo jateado em dois tons, profundidade dos furos do alto-falante, blocos coloridos das 6 conexões no topo e chave deslizante de energia, knobs 3D X/Y/VOLUME, teclas rebaixadas, display de segmentos com reflexo de vidro).
- Implementar o arrastar com o mouse de knobs/faders do aparelho real, o ajuste fino com `Shift`, a sensação física de pressionar com `motion` e a máquina de estados de modos do OS 2.5.

### Phase 2: Refinamento da bancada de batidas e do sequenciador
- Refatorar `StepGrid`, `PatternList`, `ScoreView`, `PianoStrip`: unificar em Tailwind v4 + controles do `@ep133/ui`, refazer a interação de steps de pitch e a pílula de conflito MIDI em chinês, e conectar a integração bidirecional com o LCD/LEDs/teclas do aparelho real à esquerda.

### Phase 3: Refinamento da bancada de som e samples
- Refatorar a área de parâmetros do `SoundDesigner` com `Knob` / `Fader` / `SegmentedControl` / `NumberInput`, eliminando os cortes de texto e o aperto das listas longas.
- Refazer o `PadMapPanel` e a `SampleLibrary`, incorporando o índice de categorias e o estilo visual de slots do EP Sample Tool oficial.

### Phase 4: Arranjo, configurações do dispositivo e fechamento em todo o site
- Refinar `SongArranger`, `SongExportPanel` e o grupo de painéis de `Device` (identidade do dispositivo, monitor MIDI, backup de snapshots, configurações `SYSTEM`).
- Fechar a unificação da tipografia em chinês e inglês, o drawer de guia para iniciantes, os breakpoints responsivos, a navegação acessível por teclado e os testes de performance.

---

## 6. Critérios de Aceitação (Definition of Done)

Cada fase e o fechamento final precisam atender aos seguintes indicadores verificáveis:

1. **Verificação de zero drift de arquitetura**
   - **Zero importações diretas de `@ui-sdk/*`** em `apps/studio/src` e `apps/site/src` (tudo passa pelo `@ep133/ui`).
   - **Zero `<input>` / `<select>` / `<textarea>` nativos crus** na camada de negócio; o `Ep133Unit` usa a mesma implementação única do `@ep133/hardware` no Studio e no Site.
   - `beat.css`, `song.css`, `ep133-panel.css`, `apps/site/src/styles/ep133.css` foram aposentados e excluídos; o código inteiro tem **zero `@keyframes` escritos à mão** e nenhum resquício das folhas de estilo legadas `ko-*`/`beat-*`/`song-*`/`ep-*`.
2. **Build e testes de engenharia todos verdes**
   - `pnpm typecheck`, `pnpm lint:studio`, `pnpm test:studio`, `pnpm build:studio`, `pnpm build:site` passam todos.
3. **Revisão visual e de interação com o aparelho real**
   - Conferir item por item as proporções do corpo, os valores de cor, os ícones do display de segmentos e a sensação de precisão das bancadas com as capturas em `.local/ko2-reference/hardware-photos/` e `ui-and-design/`.
   - Verificar item por item a integração de teclas, knobs, faders e estados de modo com `.local/ko2-reference/manual-and-specs/controls-and-workflow.md`.
