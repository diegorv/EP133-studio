# Avaliação Completa e Plano de Redesign da UI do koko.133studio (STUDIO_UI_REDESIGN_PLAN)

> **Documento do upstream.** Tradução de um documento escrito para o [EP-133 Studio](https://github.com/Loosand/EP133-studio), de Loosand, mantida aqui como registro do design dele. Descreve os planos do upstream, não os deste fork, e alguns caminhos e links citados (como `apps/site` e o workflow de deploy na Vercel) não existem mais neste repositório.

> [中文](../../architecture/STUDIO_UI_REDESIGN_PLAN.md) | [English](../../en/architecture/STUDIO_UI_REDESIGN_PLAN.md) | **Português (Brasil)**

> **Escopo do documento**: este é um **relatório de avaliação do estado atual e plano de implementação em fases**, voltado à execução de engenharia. O tom visual de todo o site, o orçamento de cores, a profundidade espacial e as linhas vermelhas de design seguem integralmente o [DESIGN.md](../../../DESIGN.md) da raiz; para o registro de migração da base, veja [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](./DESIGN_POLISH_AND_UI_ARCHITECTURE.md).

---

## 1. Escopo do Documento e Índice de Assets de Referência

### 1.1 Divisão de Responsabilidades
| Documento | Escopo de responsabilidade | Público-alvo |
| :--- | :--- | :--- |
| [DESIGN.md](../../../DESIGN.md) | Especificação de design do estado final (tom, cor, profundidade, tipografia, linguagem gráfica, direção por módulo e linhas vermelhas) | Designers, devs frontend e colaboradores de IA |
| **Este documento (STUDIO_UI_REDESIGN_PLAN.md)** | Diagnóstico dos problemas medidos no estado atual, mapeamento de código M0–M7 e blueprint de redesign de componentes, plano de implementação Phase 0–4 | Engenheiros / Agents que executam o redesign e a aceitação de regressão |
| [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](./DESIGN_POLISH_AND_UI_ARCHITECTURE.md) | Checklist de migração de engenharia de baixo nível para `@ui-sdk/react`, Tailwind v4 e `motion` | Engenheiros responsáveis por consolidar a base da biblioteca de componentes |
| [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md) | Arquitetura de tela dividida 50/50 da view `learn` independente, pipeline de compilação de regras em quatro estágios, 5 arquétipos de página e limites da verificação com o aparelho real | Engenheiros que implementam e mantêm o tutorial oficial integrado |

### 1.2 Assets de Referência Medidos
- **Assets em alta resolução da página oficial do produto**: `docs/.local/ep133-reference/assets/product-page/` (28 imagens WebP em alta resolução + desenhos vetoriais de engenharia).
- **Biblioteca vetorial completa de ensino do OS 2.5**: `docs/.local/ep133-reference/assets/` (420 SVGs otimizados, guia com 17 capítulos e 68 seções; estatísticas: traço de tinta principal `#231f20` usado como stroke 3.912 vezes, espessura de traço predominante `1.75`, raios de canto pequenos `rx=2/2.5/5`).
- **Atlas do LCD Super Segment**: `docs/.local/ep133-reference/assets/03-screen/652aefdb07d0cb5536e0edd2_opt.svg` & `68b18e6515c8d9516a4fa88e_opt.svg` (sistema de 66 ícones).
- **Primitivas oficiais de legenda de operação**: `docs/.local/ep133-reference/assets/05-guide-conventions/` (17 legendas de toque simples / combinação / sequência / toque longo / knob / fader).
- **Visão geral do arranjo de trilhas `PROJECT.01`**: `docs/.local/ep133-reference/assets/06-workflow/67ecee1d61aab54920723f42_opt.svg` & `shared/67f6576fa83b625d845c6643_opt.svg`.
- **EP Sample Tool**: a referência oficial na web para gerenciamento de samples e interação com abas de fichário.

---

## 2. Avaliação Medida do Estado Atual e Diagnóstico de Problemas

Comparando a renderização real em `http://localhost:3000/studio` com uma auditoria do código-fonte em `apps/studio/src`, a bancada atual tem **6 grandes problemas de interação e visual**, que dão ao produto uma forte sensação de "demo / formulário de painel administrativo":

### 2.1 Seis Problemas Centrais (com localização no código)
1. **Contêineres aninhados e sombras de moldura grossa**: painéis como `apps/studio/src/components/ui/module-card.tsx` empilham na página camada sobre camada de caixas, cada uma com cantos arredondados, barra de título própria e sombra; caches de build antigos ainda carregam até uma sombra preta dura `5px 5px 0 #231f20`, perdendo a leveza de um desenho de engenharia da TE.
2. **Cara de formulário CRUD de painel administrativo**:
   - `apps/studio/src/components/sounds/DesignControls.tsx` (994 linhas): empilha 15+ parâmetros acústicos contínuos numa coluna de sliders laranja de largura total, e a primeira coluna estreita corta à força os rótulos mistos em chinês/inglês (por exemplo `unison voic...`, `基准音高 Pit...` ("Altura base Pit...")).
   - `apps/studio/src/components/beat/StepGrid.tsx` (779 linhas): expõe diretamente uma DSL ASCII de programador (pincéis `↻ x X o – ·`, linhas inteiras de strings de altura no rodapé, um formulário `[kick v] [+ 添加]` ("[+ Adicionar]") e longos avisos em inglês `see DEVICE.md`).
   - `apps/studio/src/components/song/SongArranger.tsx` (595 linhas): a timeline se reduz a uma tabela 2D vazia + blocos chapados em cinco cores de arco-íris + um `<textarea>` cru sempre visível no rodapé (`intro x2, verse x4`); não dá para ver nenhuma grade de pontos de batidas nem forma de onda de áudio.
3. **Shell achatado e sem foco, com corte no desktop**:
   - `Topbar.tsx` + `TransportControls.tsx` + `Sidebar.tsx` espalham lado a lado mais de dez botões com moldura, e toda página tem no topo um banner laranja `ViewGuideBanner.tsx` permanente.
   - **Medido na largura comum de tela dividida de `1041px`, o lado direito da view `Beat` sofre um corte horizontal visível** (o botão `?` à direita, `新建` ("Novo") e os compassos `1.3` / `1.4` transbordam a viewport).
4. **Controles duplicados e zonas mortas vazias na página Sounds**:
   - Em cima, `SampleLibrary.tsx` + `SampleLibraryInspector.tsx` já contêm um `真机 Pad (4×3)` ("Pad do aparelho (4×3)"), enquanto embaixo `PadMapPanel.tsx` (`01 打击垫映射`, "01 Mapeamento de pads") exibe uma segunda grade `4×3` duplicada.
   - Sem o aparelho físico conectado, aparecem grandes tabelas vazias e caixas de forma de onda vazias em preto puro; os 10 botões de categoria ficam dispostos como blocos cinza chapados, e o texto de dica "Clique em 'Ler a biblioteca de samples do aparelho' à esquerda" (「点击左侧『读取机内采样库』」) não bate com a posição real do botão (que fica na página Device).
5. **Tutoriais, ícones e traduções fragmentados**: o repositório já tem 420 SVGs oficiais, mas `GuideDrawer.tsx` e `TutorialWorkbench.tsx` continuam centrados em texto; ícones de interrogação `(?)` aparecem amontoados em vários pontos das barras de ferramentas; a grade de 2 colunas da página `Device` deixa um espaço vazio desequilibrado no canto inferior direito; a UI em chinês em `apps/studio/src/stores/device-store.ts` ainda tem o resquício `"Choose a sample to inspect"`; muitos botões têm rótulos duplicados como `保存 Save`.
6. **Ponto de entrada do AI Agent com cara de ferramenta e sem senso de colaboração**: o `RemoteMcpDrawer.tsx` atual é apenas uma gaveta de configuração para desenvolvedores (digitar a Relay URL, copiar o comando da CLI, listar logs), totalmente isolada da bancada de criação, da audição e do ensino com o aparelho real.

### 2.2 Comparação de Causas Raiz em Quatro Dimensões: "as capturas do Studio destoam no site oficial"

| Dimensão visual | Galeria do site oficial `apps/site` | Estado atual de `apps/studio` | Meta de correção planejada |
| :--- | :--- | :--- | :--- |
| **Temperatura de cor e papel de fundo** | Branco puro `#ffffff` + vitrine neutra fria `#f5f5f4` + `#111111` | Bege quente amarelado `#e6e3dc` com fundo de grade de pontos grandes | Trocar por uma base de corte neutra fria `#eceeed` + grade de engenharia ortogonal fina de `24px` |
| **Densidade do laranja de sinal** | Acentos contidos na página inteira, usados em pouquíssima área | Banner, 15 sliders e botões secundários todos em laranja vivo | Limitado rigorosamente a **≤ 8%**; 90%+ volta ao cinza-branco neutro e às linhas de tinta `#231f20` |
| **Riqueza de conteúdo** | Cada quadro foca em hardware e fluxos de trabalho reais | Grandes tabelas vazias e caixas pretas mortas sem hardware conectado | Projeto Lo-Fi pré-carregado offline + 222 samples CC0 embutidos + formas de onda / grades de pontos reais |
| **Ordem estrutural** | Ordem minimalista de galeria, zero ruído | Várias fileiras de caixas na barra superior + Pads duplicados + `(?)` por toda parte | Barra superior de transporte em linha única de 44px + seções `flush` com linhas finas + uma única matriz de Pads |

---

## 3. Diagrama de Arquitetura Panorâmico dos 7 Módulos do Produto

```mermaid
flowchart TD
  Shell["M0 · Shell global do instrumento (trilho de ícones minimalista + barra superior de transporte LCD de 44px)"] --> M1["M1 · Hardware 1:1 e simulação tátil (@ep133/hardware)"]
  Shell --> M2["M2 · Batidas e sequenciamento por passos (Beat Workbench)"]
  Shell --> M3["M3 · Arranjo de trilhas e estrutura de Song (PROJECT.01 Arranger)"]
  Shell --> M4["M4 · Síntese de timbres e osciloscópio acústico (Sound Synth Lab)"]
  Shell --> M5["M5 · Gerenciamento de timbres e biblioteca de samples (fichário do EP Sample Tool)"]
  Shell --> M6["M6 · Conexão de hardware, monitor MIDI e configurações do sistema (Device Telemetry)"]
  Shell --> M7A["M7A · Patch bay do agente de IA (MCP evolui de forma independente)"]
  Shell --> M7B["M7B · Tutorial oficial integrado (tela dividida 50/50 do learn, zero dependências de IA)"]

  M1 <-->|"sincronização bidirecional de Group / Pad / X·Y / playhead"| M2
  M1 <-->|"toque no hardware ↔ pré-escuta do slot"| M5
  M1 <-->|"destaque direto de passos / busca reversa de capítulo / LCD PREVIEW"| M7B
  M4 -->|"síntese renderizada em WAV de 46,875 kHz para a biblioteca"| M5
  M2 -->|"grade de pontos do Pattern embutida na Scene"| M3
  M7A -->|"chamadas de ferramentas MCP controlam diretamente"| M2
  M7A -->|"gravação de timbres/samples via MCP"| M4
  M7A -.->|"cards de aula podem ser conectados depois, se necessário"| M7B
```

---

## 4. Blueprint de Redesign por Módulo × Componente Detalhado (M0–M7)

### M0 · Shell Global e Transporte (`apps/studio/src/components/shell/`, `ViewLayout.tsx`)
- **Arquivos existentes envolvidos**: `Sidebar.tsx`, `Topbar.tsx`, `TransportControls.tsx`, `NowPlayingBar.tsx`, `LiveStripBar.tsx`, `ViewLayout.tsx`, `view-guide-banner.tsx`.
- **Wireframe espacial alvo**:
```text
+----+-------------------------------------------------------------------------------+
|133 | [BEAT Batida] [ ▶ PAT  ▶ SONG  ■  ↻ 120.0 BPM | 1.2.4 | ▇▇ ]   [● USB] [🤖 MCP] |
+----+-------------------------------------------------------------------------------+
| ▤  |              Área principal da bancada (Level 0 base de corte)                |
```

| Componente alvo | Especificação visual e de construção | Pontos de interação e redesign |
| :--- | :--- | :--- |
| **`MinimalIconRail`** | Trilho estreito à esquerda (recolhido `52px` / expandido `184px`), fundo `#f1f2f2` + borda direita de `1px`; uma linha marcadora laranja de `2px` destaca a view atual | Menus de idioma, trava de layout, logs e configurações ficam agrupados no rodapé; suporta `1–5` para trocar de tela |
| **`SingleRowTopbar`** | Linha única estrita com `44px` de altura: esquerda (nome da view + nome do projeto), centro (pill de transporte integrada), direita (pills de conexão e de Agent) | **Remover o `ViewGuideBanner` permanente**; zero quebra de linha e zero corte em largura total entre `1024px–1440px` |
| **`LcdTransportCluster`** | Pill preta `#050506` embutida no centro da barra superior, unindo `TransportControls` + `NowPlayingBar` + um mini medidor de nível `LiveStrip` | **Arrastar para cima/baixo sobre a leitura de BPM muda o andamento diretamente**; o nível de monitoramento USB fica embutido à direita, sem forçar uma segunda linha |
| **`GlobalUtilityCluster`** | Reduzido a duas pills compactas, `DeviceLinkPill` e `AgentLinkPill` | No hover mostra porta / taxa de amostragem / ferramenta MCP atual; o clique abre o popover ou a gaveta correspondente |

---

### M1 · Simulação 1:1 do Hardware (`packages/hardware/src/`)
- **Arquivos existentes envolvidos**: `ep133-unit.tsx`, `ep133-screen.tsx`, `ep133-screen-data.ts`, `PianoStrip.tsx`.

| Componente alvo | Especificação visual e de construção | Pontos de interação e redesign |
| :--- | :--- | :--- |
| **`ChassisShell`** | Manter `176×240mm` (`1:1.3636`) e as proporções fluidas em `cqw`; placa de identificação anodizada `#e4e3df` + grade de alto-falante 14×12 em cima, chassi jateado `#a8aaa9` embaixo | Em larguras de tela dividida `< 1200px` (como a view Beat em `1041px`), reduzir proporcionalmente para `300–320px` para não espremer o sequenciador à direita |
| **`TopIoJackStrip`** | 6 blocos de portas de I/O no topo (`OUTPUT` / `INPUT` / `SYNC` / `MIDI` / `USB` / `POWER`) | Luzes das portas e Tooltips acendem em tempo real quando áudio / clock / MIDI externo está ativo |
| **`SuperSegmentLcd`** | Fundo preto polarizado `#050506`, 66 ícones oficiais, barras de nível por Group e dígitos principais de 7 segmentos (segmentos apagados como sombra de `9%`) | Escreve progresso de reprodução e níveis diretamente a 60fps; sincronizado com o estado das combinações de teclas do OS 2.5 |
| **`SplitModeKeycap`** | Keycaps divididas em duas cores como `SOUND/EDIT`, `MAIN/COMMIT`, `TEMPO/LOOP` + borda inferior 2.5D | Alterna com toque curto / combinado com `SHIFT`; ao pressionar, afunda `1.5px` |
| **`RotaryEncoder`** | Knobs 3D com flange `VOLUME` (branco), `KNOB X` (laranja), `KNOB Y` (preto) | Arraste vertical + roda do mouse + ajuste fino 0.1x com `Shift` + duplo clique para resetar; sob `TEMPO`, vinculado a `BPM/Swing` à direita |
| **`HardwareFader`** | Fader vertical rebaixado à esquerda + serigrafia de 12 destinos (`LEVEL`/`PITCH`/`LPF` etc.) | `FADER` + Pad vincula um destino e suporta gravação do fader em tempo real |
| **`VelocityPadMatrix`** | Group `A/B/C/D` + pads 4×3 `#221f1f` sensíveis à pressão + serigrafia de parâmetros entre as fileiras | Disparos por software acendem em laranja de sinal `#f15a22`; toques no aparelho físico acendem em azul-ciano de engenharia `#5394b5` |
| **`QwertyLegendToggle` & `CollapsiblePianoStrip`** | Alternador de serigrafia do teclado no rodapé (sobrepõe `123/QWE/ASD/ZXC`) + faixa de piano `C0–C4` recolhível | No modo `KEYS` a faixa de piano se expande automaticamente e destaca a oitava vinculada |

---

### M2 · Batidas e Sequenciamento por Steps (`apps/studio/src/components/beat/`)
- **Arquivos existentes envolvidos**: `PatternEditor.tsx`, `StepGrid.tsx`, `PatternList.tsx`, `ScoreView.tsx`, `PatternText.tsx`.
- **Wireframe espacial alvo**:
```text
+------------------------------------------------------------------------------+
| [ luvsic_pt1 ] [● Salvar] [Novo] [↶][↷] 1/16 4 Bars [Grade|Part.|Cód.] [Exp▾]|
+------------------------------------------------------------------------------+
| Trilha\Grid|1 . . . 2 . . . 3 . . . 4 . . .| (playhead laranja 60fps)        |
| [A] kick   | ▉ · · · ▉ · ░ · · · ▉ · · · ▓ · | (arraste: vel.; borda: liga)  |
| [B] jbass  | [F#1]── · [A1] · [C#2] [B1] · · | (notas; clique abre teclado)  |
+------------------------------------------------------------------------------+
|  + Trilha / alias MIDI  [ ⚠ 3 trilhas melódicas sobrepõem pads · Usar Ch 1 ] |
+------------------------------------------------------------------------------+
```

| Componente alvo | Especificação visual e de construção | Pontos de interação e redesign |
| :--- | :--- | :--- |
| **`PatternToolbar`** | Linha única: nome do projeto + o único `保存` ("Salvar") laranja + `新建` ("Novo") / desfazer-refazer + SegmentedControl `格子/乐谱/代码` ("Grade/Partitura/Código") + menu `导出` ("Exportar") | Remover os `(?)` supérfluos; layout compacto automático em `1041px`, eliminando de vez o corte dos botões |
| **`GrooveRulerHeader`** | `Grid`, `Bars` (`NumberInput`), `BPM/Swing` sincronizados e régua de compasso/tempo em duas camadas colada ao topo da grade | O início de cada compasso na régua tem uma marca laranja, com o playhead de `60fps` atravessando por baixo |
| **`TrackControlRail`** | Cabeçalho de trilha fixo à esquerda (`168px`): etiqueta de cor do Group + nome monoespaçado + número do slot + `M`/`S`/audição no hover | Clicar para ouvir e selecionar o Pad vinculado do aparelho; duplo clique no nome da trilha renomeia inline (aposentando o `window.prompt`) |
| **`DirectStepCell`** | Célula quadrada de `30px` com uma **barra de velocity** crescendo do fundo (Ghost 35% cinza / Hit 75% carvão / Accent 100% laranja); Hold atravessa a borda direita | **Manipulação direta no lugar dos pincéis ASCII forçados**: clique liga/desliga, **segurar e arrastar para cima/baixo ajusta a velocity `1–127`**, **segurar a borda direita e arrastar liga notas**, clique direito apaga |
| **`PitchNoteCapsule` & `ChordPopover`** | As células das trilhas de melodia/baixo renderizam diretamente badges compactos de altura (como `F#3` / `Am9`), aposentando as strings longas de linha inteira no rodapé | Clicar abre um mini teclado `PianoStrip` e um seletor de acorde/oitava |
| **`MidiConflictStatusPill`** | Junta os vários avisos de conflito em inglês `see DEVICE.md` em **1 `StatusPill` em chinês** no canto inferior direito | Clicar expande um Popover de diagnóstico em chinês com um botão para **trocar tudo para MIDI Ch 1 com um clique** |
| **`PatternShelfStrip`** | Lista de ritmos salvos, cada um com uma miniatura em grade de pontos `MiniStepMatrix` de 4 linhas e badges de compassos/BPM | Carregar no editor com um clique, ou arrastar direto para a bancada de arranjo `M3` |

---

### M3 · Arranjo de Trilhas e Estrutura de Song (`apps/studio/src/components/song/`)
- **Arquivos existentes envolvidos**: `SongArranger.tsx`, `SongExportPanel.tsx`.
- **Wireframe espacial alvo (modelado de perto no `PROJECT.01`)**:
```text
+---------------------------------------------------------------------------------+
| [ ▓▓▓ PROJECT.01 ▓▓▓ ] [ Songs ▾ ] [ Salvar ] [ Exportar MIDI ] [Tempo|Texto]   |
+---------------------------------------------------------------------------------+
| ⏱ 120 BPM  | INTRO (S.01) ×1 |     VERSE (S.02) ×2      | BREAK (S.03) ×1 | (+) |
| Total 01:32|1   2   3   4   |1   2   3   4   5   6  7  8|1   2   3   4   |     |
+------------+-----------------+--------------------------+-----------------+-----+
| [A] Bateria| [Clip MIDI]     | [Clip MIDI] [onda]       | [Clip MIDI]     |     |
| [B] Baixo  |                 | [━━●━━●━━○━ curva FADER] | [onda Bass]     |     |
| [C] Melodia| [===== onda simétrica SAMPLE 1 =====]      | [onda S2]       |     |
+---------------------------------------------------------------------------------+
|  ▾ Seções: [ 🔍 Buscar ] [boombap_v1 ⠿] [luvsic_full ⠿] [reflection_piano ⠿]    |
+---------------------------------------------------------------------------------+
```

| Componente alvo | Especificação visual e de construção | Pontos de interação e redesign |
| :--- | :--- | :--- |
| **`ProjectStackHeader`** | Banner de projeto empilhado em laranja de sinal `#f15a22` (com contorno de 2 camadas de folhas de papel); à direita, seletor de projeto / salvar / exportar e alternador `时间轴 / 文本` ("Timeline / Texto") | **Remover o `<textarea>` cru sempre exposto no rodapé**; o arranjo em texto passa a ser uma view secundária alternável |
| **`TimelineCornerLcd`** | Célula de canto no topo esquerdo da timeline: mini metrônomo com fundo preto e dígitos vermelhos + BPM + duração total `01:32` | Modelado no selo de canto do `PROJECT.01`; o clique se vincula ao transporte |
| **`SceneRulerBar`** | Cabeçalho de Scene em cima (`INTRO (S.01)` etc. + passo de loop `− ×2 +` + microações); régua de compasso/tempo de alta precisão embaixo | Larguras das colunas escalam proporcionalmente à duração física; Scenes podem ser reordenadas arrastando |
| **`GroupKeycapRail`** | Trilho de cabeçalhos à esquerda com keycaps quadradas extrudadas em 2.5D (`A`/`B`/`C`/`D` ou o nome da trilha) + luzes LED de atividade | Arrastar para reordenar, tocar para ouvir, Mute/Solo |
| **`ClipCapsule`** | Pill arredondada `#e5e5e5` + moldura `1px #231f20`, com três estados de conteúdo: **micro grade de pontos `midi-grid` / onda de eixo central em linha de tinta `ink-wave` / curva de pontos vazados `automation-curve`** | Aposenta os blocos chapados de arco-íris; clique simples sobrepõe, **duplo clique pula direto para a edição Beat do M2**; durante a reprodução, uma linha vertical laranja de sinal varre a coluna inteira |
| **`PatternDockDrawer`** | Gaveta recolhível de seções disponíveis, mostrando miniaturas em grade de pontos de todos os Patterns | Arrastar direto para qualquer coluna de Scene, ou para o `[+]` à direita para criar uma nova Scene |

---

### M4 · Síntese de Timbres e Osciloscópio Acústico (`apps/studio/src/components/sounds/`)
- **Arquivos existentes envolvidos**: `SoundDesigner.tsx`, `DesignControls.tsx`, `SampleTab.tsx`, `design-draw.ts`.

| Componente alvo | Especificação visual e de construção | Pontos de interação e redesign |
| :--- | :--- | :--- |
| **`DarkLcdScopeDeck`** | Área de osciloscópio com fundo preto `#050506` + régua de linha única no topo, alternando entre **forma de onda / espectro de 72dB / espectrograma**; suporta marcadores de Trim / Loop / Chop | Sem nada carregado, mostra uma grade de referência de engenharia em cruz bem clara em vez de uma caixa preta vazia e morta |
| **`AcousticMetricsStrip`** | Faixa compacta monoespaçada de leituras: duração, altura em cents, LUFS, pico, tamanho em `46.875 kHz` e tempo estimado de transferência por USB | Suporta comparação automática por audição com o som mais próximo do aparelho |
| **`LayerRackStrip`** | Slots horizontais de abas de múltiplas camadas (1–6 camadas) + `Solo` / duplicar / troca de engine (`analog` / `fm` / `wavetable` etc.) | `+ 添加层` ("+ Adicionar camada") vira um menu popup claro |
| **`OscKnobBank`** | **Aposentar de vez os 15 sliders de largura total**: usar 3–4 colunas de knobs com flange em três cores (branco/laranja/preto), **rótulo completo em cima + knob no meio + valor em `--font-num` embaixo** | Elimina totalmente o corte de texto em chinês; suporta arraste vertical, `Shift` 0.1x e duplo clique para resetar |
| **`AdsrFaderBank`** | `A / H / D / S / R` viram **5 faders físicos verticais rebaixados**, vinculados em tempo real a um gráfico de envelope com pontos de controle de centro branco à direita | Faders e curva se arrastam de forma bidirecional e sincronizada |
| **`VaryMorphConsole`** | Grade de seis pads quadrados de audição `Vary ×6` + chaves de trava de módulo + fader de mistura de duas fontes `Morph` | Teclas numéricas `1–6` para ouvir variações rapidamente; adotar e gravar no slot com um clique |
| **`SamplerCaptureDeck`** | Grupo de chaves de captura (`● 录制 EP-133` ("● Gravar EP-133") em vermelho de alerta, `麦克风` ("Microfone"), `标签页音频` ("Áudio da aba"), `内录 Bounce` ("Bounce interno")) + knob de fatiamento `Chop` por transientes | Depois de gravar, recortar / normalizar / fatiar automaticamente direto no osciloscópio e enviar para o M5 |

---

### M5 · Gerenciamento de Timbres e Samples (`apps/studio/src/components/sounds/`)
- **Arquivos existentes envolvidos**: `SampleLibrary.tsx`, `SampleLibraryInspector.tsx`, `PadMapPanel.tsx`, `KitTab.tsx`, `PackListPanel.tsx`.
- **Wireframe espacial alvo (modelado de perto no EP Sample Tool)**:
```text
+------------------------------+-----------------------------------------------+--+
| [ P1 2 3 4 5 6 7 8 9 ] [Ler] | SAMPLE LIBRARY ◐42,1/128MB [Enviar][Atualizar]|K |
| [A]  [B]  [C]  [D]           +-----------------------------------------------+I |
| +-------+ +-------+ +-------+| 🔍 Buscar nome ou 001–999 [○ Só ocupados]     |C |
| | 7 perc| | 8 ride| | 9 rid2||-----------------------------------------------+K |
| +-------+ +-------+ +-------+| ● 001  MICRO KICK             0.21s  19KB [▶]  |S |
| ...                          | ● 014  KICK 9X9 DIRT D [▶]   0.32s  35KB [×][↓]|N | ←(moldura laranja)
| | . kick| | 0 kic2| | E clap|+-----------------------------------------------+A |
| +-------+ +-------+ +-------+| Onda: ──◆──◆─── (traço) [Atribuir A.] [Gravar]|R |
| [A. kick thud #018] Vol/Pan  |===============================================|E |
|   [Desfazer]  [Gravar no HW] |  [ HELP ]    [ PACKS instalar ]  [ BACKUP ]   |  |
+------------------------------+-----------------------------------------------+--+
```

| Componente alvo | Especificação visual e de construção | Pontos de interação e redesign |
| :--- | :--- | :--- |
| **`UnifiedPadMatrix`** | **Junta os dois conjuntos duplicados de Pads numa única matriz `4×3` de pads autoritativa à esquerda, a única da página** (incluindo `P1–P9` e as teclas `A/B/C/D`) | Arrastar e soltar samples da lista à direita ou da área de trabalho direto num Pad para atribuir na hora; destaque vinculado ao aparelho com moldura azul |
| **`PadInspectorStrip`** | Área compacta de ajuste por pad abaixo da matriz: `PLAY MODE`, `LEVEL`, `PAN`, `ATK`, `REL`, `MIDI CH` + `撤销 / 写入设备` ("Desfazer / Gravar no aparelho") | Substitui os campos de entrada soltos por `NumberInput` e mini faders |
| **`SampleBinder`** | Contêiner de fichário 2.5D: lombada laranja `#f15a22` no topo (`SAMPLE LIBRARY` + medidor circular de capacidade `MemoryDial`) + linhas de papel empilhado na borda inferior | **Sem aparelho conectado, mostra por padrão e sem interrupção os 222 samples CC0 embutidos e os Kits**, eliminando de vez tabelas vazias mortas e dicas fora de lugar |
| **`SampleBinderRow`** | Linha única compacta de `28px`: ponto de status + `001–999` + nome monoespaçado em maiúsculas + badge do Pad + duração/tamanho + teclas de ação; a linha selecionada ganha moldura laranja de `1.5px` | Clique para ouvir, seleção múltipla para ações em lote, expandir para mostrar a forma de onda de eixo central `InkWave` |
| **`BinderIndexTabs`** | Abas de índice físicas salientes presas na borda externa direita do fichário: `ALL`, `KICK 1–99` … `SFX 900–999` | A aba selecionada acende em branco + ponto laranja de sinal; arrastar um sample direto para uma aba de categoria encontra um slot vazio automaticamente e faz o upload |
| **`PackInstallerBar`** | Grupo de teclas físicas chanfradas no rodapé: `PACKS 一键装机` ("PACKS instalação com um clique") / `BACKUP & RESTORE` | Usa um `AlertDialog` para deixar claro quais slots serão sobrescritos antes de gravar |

---

### M6 · Telemetria do Aparelho, MIDI e Backup do Sistema (`apps/studio/src/components/device/`)
- **Arquivos existentes envolvidos**: `DeviceIdentityPanel.tsx`, `PadBankSnapshotPanel.tsx`, `MidiMonitorPanel.tsx`, `SamplesBackupAliasesPanel.tsx`, `OfficialArchiveReviewCard.tsx`, `device-store.ts`.

| Componente alvo | Especificação visual e de construção | Pontos de interação e redesign |
| :--- | :--- | :--- |
| **`DeviceTelemetryCard`** | Card no canto superior esquerdo num layout equilibrado de 2 colunas: pill de conexão com 3 estados + dropdown de porta + badge de clock externo `CLK` + **`MemoryDial` de 128/64 MB** + quatro contadores de recursos | Elimina o grande espaço vazio na coluna direita e mostra com clareza a capacidade e o estado reais do hardware |
| **`SystemCodePanel`** | Grupo de chaves de configuração do sistema organizado pelos códigos oficiais de três dígitos do `14-system` (`100–511`) (canal MIDI, Clock, Sync PPQN) | Apresentado com `Switch` e `SelectField`, custo de aprendizado zero para quem toca |
| **`MidiProtocolConsole`** | Monitor monoespaçado com fundo preto `#050506`: chips de filtro (Note/CC/Clock/SysEx), rótulos `OUT` laranja / `IN` azul, timecode em milissegundos | Completar todos os rótulos em chinês e inglês (corrigindo omissões como `"Choose a sample to inspect"`) |
| **`BackupArchiveVerifier`** | Botão de backup a frio do aparelho inteiro + card de verificação de backup oficial com arrastar e soltar via `FileInput` + trava de proteção pré-gravação com `AlertDialog` | Verifica o conteúdo do arquivo compactado offline antes de executar a restauração |

---

### M7 · AI Agent × Tutorial Oficial Integrado (`RemoteMcpDrawer.tsx`, `GuideDrawer.tsx`, `components/learn/`)
- **Posicionamento e estratégia de desacoplamento**: dividir o controle remoto via MCP (`7A · Agent Patch Bay`) e o sistema de tutorial oficial (`7B · Tutorial oficial integrado e coach visual`) em duas trilhas que podem evoluir de forma independente. **O `7B` pode ser entregue primeiro, por completo, como uma view `learn` independente na barra lateral esquerda, puramente local e com zero dependência de IA/LLM/MCP**, e depois se conectar ao `7A` via `AgentToCoachBridge`; para a especificação completa, veja [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md).
- **Wireframe espacial da view `learn` (duas colunas 50/50, sem banner redundante na barra superior)**:
```text
+--------------------------------------+-----------------------------------------------+
|  [◀ Índice] 7.2 Batida/step [中|EN]  |  USB P.06 · Group A · Passo 3/19 [Passo|Tudo] |
+--------------------------------------+-----------------------------------------------+
|  [ Toque numa tecla → capítulo ]     |  (1) (2) [3] (4) ... (19)                     |
|  +--------------------------------+  |  ## 3. Selecione o Group A e toque no Pad 6   |
|  |  Hardware EP-133 1:1           |  |  [Segure MAIN] + [Toque PAD 6]                |
|  |  [LCD: PREVIEW P.06 / 1.1.1]   |  |  -------------------------------------------  |
|  |  Super Segment + CoachRing off |  |  ▸ Reforço para iniciantes (Collapsible)      |
|  +--------------------------------+  |  ▸ Demo A/B (BrowserSynth 4-on-floor / Swing) |
|  Guia: segure MAIN + toque PAD 6     |  [ ○ HW/Treino/Manual ]     [ Ant. | Próx. ]  |
+--------------------------------------+-----------------------------------------------+
```

| Subsistema | Componente alvo | Regras visuais e de interação |
| :--- | :--- | :--- |
| **7A · Agent Patch Bay** | **`AgentLinkPill`** | Luz de status na barra superior: enquanto a IA chama uma ferramenta MCP, pulsa em laranja de sinal como uma respiração e rola o nome da ferramenta atual |
| | **`PatchCordSetupCard`** | Cards minimalistas de conexão para três clientes, `Codex` / `Claude` / `MCP JSON` + cópia do endpoint + rotação de Token |
| | **`HardwareWriteProtectSwitch`** | Trava de proteção contra gravação no estilo de uma chave física de alavanca: `PROTECTED` por padrão; a alavanca acende em vermelho de alerta quando a gravação no hardware é permitida |
| | **`AgentCommandTape`** | Fita de comandos com fundo preto `#050506`: cada ação da IA traz as microações `[试听]` ("[Ouvir]"), `[跳转视图]` ("[Ir para a view]") e `[撤销此步]` ("[Desfazer este passo]") |
| | **`GeekPromptRecipes`** | Pills com receitas de prompts do dia a dia de quem toca (como "Escreva um Bossa Lo-Fi a 96 BPM", "Sintetize um bumbo 808"), copiadas junto com o contexto em um clique |
| **7B · Tutorial oficial integrado e coach visual** | **`LearnSplitStage`** | No desktop, `Ep133Unit` fica fixo na metade esquerda da tela (vinculado apenas pelo contrato `useLearnStore`) + `TutorialWorkbench` na metade direita; quando falta o espelho local, faz fallback automático para o `GuideDrawer` ou para o curso básico original |
| | **`RuleCompiledTutorialView`** | O compilador de regras em quatro estágios classifica automaticamente as 89 páginas Markdown oficiais do OS 2.5 em 5 arquétipos de página (`hub` / `step-flow` / `table-ref` / `topic-cards` / `simple-note`), todas usando seções `flush` com linhas finas e primitivas do `@ep133/ui` (`SegmentedControl`, `Collapsible`, `StatusPill`, `Input`), com zero cards de sombra aninhados |
| | **`CoachRing` & `ScreenPreviewOverlay`** | O destaque do aparelho à esquerda passa a usar `@ep133/ui/motion` e uma moldura de engenharia de `1.5px` sem brilho (usando as cores semânticas de `tokens.css` para distinguir `press`/`hold`/`turn`/`slide`/`verified`); ao ativar "Toque numa tecla à esquerda para achar o capítulo" (「点左侧按键查章节」), dá para pular de capítulo no sentido inverso; `Ep133Screen` suporta sobrepor a leitura esperada e um selo de canto `PREVIEW` na cor areia quente licenciada dos segmentos `--color-te-screen-sand` |
| | **`SparseOverlayDeck` & `VerifyEngine`** | Monta um `ChapterOverlay` sob demanda apenas nos capítulos de alta frequência (demos comparativas de ritmo/Swing com `BrowserSynth` que acendem os pads em sincronia, revisões recolhíveis de teoria musical, barra de status USB e verificação indireta do estado resultante), mantendo como fallback a prática no painel virtual e a confirmação manual |
| | **`ComboDiagramCard` & `InteractiveLcdAtlas`** | Reaproveita as primitivas de legenda de keycaps 2.5D de `05-guide-conventions/` e o atlas de LCD de 66 ícones; todos os componentes e overlays do tutorial seguem à risca a disciplina de estilo do §5.2 e as restrições de animação do §5.3, sem `.css` próprio, valores arbitrários ou sombras com brilho |
| | **`AgentToCoachBridge`** | Conexão posterior com o `7A`: quando o Agent gera uma faixa ou responde a uma dúvida sobre técnica no aparelho, pode abrir um card de ensino pelo mesmo contrato `ControlHighlight` e acender o `CoachRing` à esquerda |

---

## 5. Evolução das Primitivas do `@ep133/ui` e Restrições de Engenharia de Performance

### 5.1 Evolução de Componentes e Mapeamento por Módulo
| Categoria | Componente | Módulos atendidos | Especificação-chave |
| :--- | :--- | :--- | :--- |
| **Existente, atualizado** | `Button` / `Toggle` | M0–M7 | Raio de canto reduzido para `3–4px`; níveis `ghost` / `default` / `tactile` / `primary` (uso limitado) |
| **Existente, atualizado** | `InstrumentSection` | M0–M7 | Novo `variant="flush"`, separado apenas por uma linha fina de engenharia no topo, eliminando cards arredondados com sombra aninhados |
| **Existente, atualizado** | `Knob` / `Fader` | M1, M4, M5 | `Knob` suporta capas de hardware branca/laranja/preta com rótulo em cima + leitura embaixo; `Fader` suporta arrays verticais de ADSR |
| **Nova primitiva** | `LcdReadout` | M0, M2, M3 | Janela numérica com fundo preto `#050506`, suporta mudar o valor arrastando o ponteiro para cima/baixo |
| **Nova primitiva** | `RulerBar` & `ClipCapsule` | M2, M3 | Régua de Scene/compasso em duas camadas + pill de conteúdo com 3 estados (`MiniStepMatrix` / `InkWave` / `CurveCanvas`) |
| **Nova primitiva** | `InkWave` | M3, M4, M5 | Eixo central horizontal de `1px` + onda com envelope em losango pontiagudo, simétrica para cima e para baixo, em carvão `#231f20` |
| **Nova primitiva** | `BinderTabs` & `MemoryDial` | M5, M6 | Abas de índice físicas na borda externa direita do fichário (com faixas de slots) + medidor circular de capacidade em setores |
| **Nova primitiva** | `KeycapBadge` / `ComboDiagram` | M1, M7 | Legendas 2.5D de combinação de teclas da mesma origem que o `05-guide-conventions` oficial |
| **Nova primitiva** | `CommandTape` & `CoachRing` | M7 | Fita de comandos do Agent com audição e rollback + anéis de guia numerados e interativos no aparelho |

### 5.2 Disciplina de Estilo do Tailwind v4, Trava de Tema e Restrições de Engenharia Contra Drift
Para reduzir ao máximo, já no nível do código, o drift visual e as alucinações nas próximas iterações e na colaboração com IA, as seguintes restrições rígidas valem durante toda a Phase 0–4:

- **Classes semânticas de fonte única via `@theme` do Tailwind v4 em primeiro lugar**: todas as paletas, fontes, raios, bordas e sombras são declarados num só lugar, no bloco `@theme` de `packages/ui/src/tokens.css`, e os componentes de negócio usam as classes semânticas do Tailwind geradas (`bg-ground`, `bg-te-plate`, `text-te-ink`, `border-line`, `rounded-sm`, `shadow-te-key`, `font-num`, `font-mono`). É proibido criar arquivos `.css` / `.module.css` nativos por componente dentro de `apps/studio/src/` (só se mantém a entrada global `apps/studio/src/styles/index.css`, responsável por `@import`, pela textura de fundo da base de corte e pela trava de altura da viewport no shell).
- **Proibir as válvulas de escape de valores arbitrários e estilos inline estáticos**:
  - Não use valores arbitrários do Tailwind para contornar o sistema de tema (como `bg-[#...]`, `text-[#...]`, `border-[#...]`, `text-[11.5px]`, `rounded-[5px]`, `shadow-[...]`). Se for mesmo necessário um novo nível visual de uso frequente, ele precisa primeiro ser registrado em `packages/ui/src/tokens.css` e depois consumido por uma classe semântica.
  - Não use `style={{ ... }}` para cores, espaçamentos, raios ou tamanhos de fonte estáticos; `style` **só é permitido** para geometria dinâmica e bindings de runtime a 60fps (`transform` do playhead, ângulo de rotação do knob, altura da barra de velocity do step, largura proporcional da timeline, repasse de variáveis CSS).
- **Trava de tema único (sem drift por ramificações `dark:`)**: o Studio fica fixo num único tema `light` de base de corte neutra fria, sem classes `dark:`, Context de tema ou seletor de tema; toda janela de instrumento com fundo preto `#050506` (`LcdReadout`, `DarkLcdScopeDeck`, `MidiProtocolConsole`, `AgentCommandTape`) é uma primitiva autocontida que encapsula suas próprias cores de segmento e contraste, e é proibido montar blocos escuros à mão nas páginas de negócio.
- **Contrato padrão de encapsulamento do `@ui-sdk/react`**:
  - Todos os componentes base interativos e as novas primitivas de instrumento são encapsulados de forma padronizada dentro de `packages/ui/src/` sobre as primitivas headless de `@ui-sdk/react/*`, seguindo um esqueleto uniforme: `"use client"` + `data-slot` + classes de estado `data-[selected]`/`data-[pressed]`/`data-[disabled]` + variantes `cva` + `cn()`, e registrados tanto em `packages/ui/src/index.ts` quanto em `packages/ui/package.json#exports`.
  - As novas primitivas de instrumento devem ser construídas preferencialmente sobre o comportamento correspondente do `@ui-sdk/react` (por exemplo `BinderTabs` → `@ui-sdk/react/tabs`, ajuste por arraste do `LcdReadout` → `@ui-sdk/react/number-input`, `Fader` → `@ui-sdk/react/slider`, `MemoryDial` → `@ui-sdk/react/meter`, `HardwareWriteProtectSwitch` → `@ui-sdk/react/switch`, trava de proteção pré-gravação `AlertDialog` → `@ui-sdk/react/dialog`); é proibido reinventar gerenciamento de foco, navegação por teclado ou máquinas de estado de popover.
  - Os apps de negócio (`apps/studio`, `apps/site`) **nunca devem importar `@ui-sdk/react` / `@ui-sdk/core` diretamente**, nem escrever à mão `<select>` / `<dialog>` crus, popovers caseiros ou estado de Tabs; quando surgir uma lacuna de interação genérica, primeiro registre-a como um wrapper padrão do `@ep133/ui` com casos no Storybook e só depois use-a na camada de negócio.
- **Matriz fechada de variantes `cva` e limite do `className`**:
  - Os enums `variant` / `size` das primitivas base do `@ep133/ui` continuam como conjuntos pequenos e fechados; não amplie variantes por conveniência para atender a uma única página:
    - `Button`: `variant` limitado a `ghost | default | tactile | primary | danger`, `size` limitado a `sm | md`;
    - `InstrumentSection`: `variant` limitado a `plate | flush`;
    - `Knob`: `cap` limitado a `white | orange | ink`;
    - `StatusPill`: `tone` limitado a `neutral | active | hardware | warn | danger`.
  - Quando uma página passa `className` para o `@ep133/ui`, **só são permitidas classes externas de layout e posicionamento** (`w-full`, `flex-1`, `min-w-0`, `shrink-0`, `col-span-*`); não é permitido sobrescrever o fundo, a borda, o raio, o tamanho de fonte ou a sombra da própria primitiva.
- **Varredura automatizada contra drift no nível de PR**: antes do merge de cada fase, rode uma checagem estática em `apps/studio/src` para confirmar que não há novos `.css` de componente, nem `bg-[#`/`text-[#`/`border-[#`/`shadow-[` hardcoded, nem drift de `dark:`, usando restrições de código para que as próximas mudanças feitas por IA fiquem naturalmente nos trilhos.

### 5.3 Restrições Rígidas de Animação e Performance a 60fps
- Todas as animações de interação passam pelo `@ep133/ui/motion` usando as curvas predefinidas (`TACTILE_PRESS`, `SPRING_KEYCAP`, `SPRING_INDICATOR`, `SPRING_OVERLAY`); os `@keyframes` CSS escritos à mão são removidos, e a raiz fica envolvida em `<MotionConfig reducedMotion="user">`.
- O playhead dos steps, a linha de varredura da Song, os medidores de espectro/VU em tempo real do USB, a cabeça de varredura do osciloscópio e a atualização dos dígitos de segmentos **não podem disparar re-renderizações da árvore de componentes via React/Zustand**; todos usam `requestAnimationFrame` para manipular diretamente `transform` / `classList` do DOM ou `Canvas 2D`.

---

## 6. Critérios de Aceitação das 4 Capturas de Destaque da Galeria do Site Oficial

Com o redesign concluído, refaça as 4 imagens de vitrine em `apps/site/public/screenshots/{zh-CN,en}/`, garantindo que fiquem naturais no site oficial todo branco:
1. **`overview.png` (Beat)**: `1440×900` sobre fundo de base de corte neutra fria; à esquerda, o aparelho acende o LCD com `96 BPM` e keycaps laranja/azul-ciano; à direita, as barras de velocity e as pills de altura de um projeto Lo-Fi completo de 4 compassos, com zero avisos em inglês.
2. **`song.png` (Song)**: no topo, um banner empilhado `PROJECT.01` em `#f15a22` bem visível; abaixo, a régua proporcional, cabeçalhos de trilha 2.5D `A/B/C/D` e `ClipCapsule`s cheias de micro grades de pontos, formas de onda em linha de tinta e curvas de pontos vazados.
3. **`sounds.png` (Sounds)**: a única matriz de pads `4×3` à esquerda + à direita um fichário `SAMPLE LIBRARY` no estilo EP Sample Tool (com `MemoryDial`, abas `KICK..SFX` à direita e forma de onda em linha de tinta na linha selecionada) ou o painel de instrumento de knobs/faders do `Sound Designer`.
4. **`guide-atlas.png` (Agent & Guide)**: à esquerda, o aparelho acende os anéis de guia `① → ②`; à direita, o `ComboDiagram` 2.5D oficial / atlas de 66 ícones ou o fluxo de comandos do `AgentCommandTape`.

---

## 7. Checklist de Revisão de PR e Roadmap de Construção em Fases

### 7.1 Checklist de PR Review (14 linhas vermelhas)
- [ ] **01 Superfície**: neutro frio `#eceeed` + grade ortogonal de `24px`, mesma temperatura de cor do site oficial.
- [ ] **02 Hierarquia**: usa seções `flush` com linhas finas, sem cards secundários arredondados com sombra aninhados dentro de cards.
- [ ] **03 Sombras**: só objetos físicos 2.5D usam paredes laterais contidas; contêineres comuns não têm a sombra dura `5px 5px 0`.
- [ ] **04 Cor**: laranja de sinal TE ≤ 8%, sem blocos de arco-íris em cinco cores nem 15 sliders todos em laranja.
- [ ] **05 Formulários**: parâmetros contínuos de síntese são tratados por uma grade de `Knob` + grupos de `Fader` verticais.
- [ ] **06 Tipografia**: estrutura de rótulo em cima + leitura embaixo, **zero corte com `...`** em chinês e inglês.
- [ ] **07 Textos**: texto limpo em um só idioma, sem rótulos duplicados como `保存 Save`, sem `"Choose a sample..."` nem `see DEVICE.md`.
- [ ] **08 Gráficos**: `ClipCapsule` e células de step mostram diretamente gráficos musicais e velocity; o `<textarea>` permanente fica recolhido.
- [ ] **09 Deduplicação**: a página `Sounds` mantém apenas uma matriz de Pads `4×3` autoritativa em toda a página.
- [ ] **10 Offline**: sem aparelho conectado, o projeto Lo-Fi embutido e os 222 samples CC0 aparecem por padrão, sem grandes vazios pretos mortos.
- [ ] **11 Colaboração**: a fileira de `(?)` sumiu; `ComboDiagram` + `CoachRing` + `AgentCommandTape` com rollback estão no ar.
- [ ] **12 Responsividade**: zero overflow horizontal em todas as views entre `1024–1440px`; as 4 capturas do site oficial atingem padrão de revista.
- [ ] **13 Disciplina de estilo**: o site inteiro usa classes semânticas do `@theme` do Tailwind v4, sem novos `.css` de componente, sem valores arbitrários `[#hex]`/`shadow-[...]`, sem drift de `dark:` e sem proliferação de variantes do `@ep133/ui`.
- [ ] **14 Encapsulamento do SDK**: todos os controles interativos e as novas primitivas estão encapsulados no `@ep133/ui` seguindo o padrão do `@ui-sdk/react`; `apps/studio` tem zero imports diretos de `@ui-sdk/*` e zero formulários crus escritos à mão / máquinas de estado de popover caseiras.

### 7.2 Roadmap de Construção em Fases (Phase 0–4)

1. **Phase 0 · Atualização de tokens e primitivas de instrumento do `@ep133/ui`**
   - Atualizar `packages/ui/src/tokens.css` e `apps/studio/src/styles/index.css` (base de corte neutra fria + grade ortogonal), fechar os enums de variantes `cva` e estabelecer a baseline contra drift com classes semânticas do `@theme` do Tailwind v4.
   - Atualizar `Button` / `InstrumentSection` / `Knob` / `Fader`, desenvolver `LcdReadout`, `RulerBar`, `ClipCapsule`, `InkWave`, `BinderTabs`, `MemoryDial`, `KeycapBadge`, `ComboDiagram`, `CoachRing`, `CommandTape` e validá-los no `@ep133/storybook`, oferecendo a base única compartilhada para o redesign M0–M6 e para o tutorial integrado `learn` que vem depois.
2. **Phase 1 · Enxugamento do shell M0 e reformulação da bancada Beat M1/M2**
   - Implementar `MinimalIconRail` + `SingleRowTopbar` (pill de transporte de 44px) e remover o `ViewGuideBanner`.
   - Corrigir o corte horizontal da Beat em `1041px`; atualizar o `StepGrid` com arraste para cima/baixo para velocity, arraste pela borda direita para ligaduras, pills de altura e um único `MidiConflictStatusPill` em chinês.
3. **Phase 2 · Fichário da Sounds M5 e Sound Designer M4 como instrumento**
   - Juntar os dois conjuntos duplicados de Pads num único `UnifiedPadMatrix`; recriar o EP Sample Tool com `SampleBinder` + `BinderIndexTabs` + `MemoryDial`, oferecendo os 222 samples CC0 offline e kits predefinidos.
   - Refatorar `DesignControls.tsx` em `DarkLcdScopeDeck` + `OscKnobBank` + `AdsrFaderBank` + `VaryMorphConsole`.
4. **Phase 3 · Arranjo `PROJECT.01` da Song M3 e fechamento com equilíbrio do Device M6**
   - Reformular o `SongArranger` (`ProjectStackHeader` + `SceneRulerBar` + `GroupKeycapRail` + `ClipCapsule` com múltiplos estados) e recolher o `<textarea>`.
   - Equilibrar o layout de duas colunas do `Device` e concluir o `SystemCodePanel`, o `MidiProtocolConsole` com cores por direção, a trava de segurança com `AlertDialog` e a limpeza das traduções que faltaram no site inteiro.
5. **Phase 4 · Tutorial oficial integrado M7 (`learn` P0–P4), colaboração com o Agent e regressão das vitrines do site oficial**
   - Com base no novo shell, na base de corte neutra fria e nas primitivas do `@ep133/ui` das Phases 0–3, avançar a view `learn` P0–P4 conforme [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md) (compilador de regras + bancada com 5 arquétipos + vínculo bidirecional `CoachRing` / `PREVIEW` + demos de audição e verificação de passagem via USB para `7.1`/`7.2` e os capítulos 8–12).
   - Atualizar ao mesmo tempo o `RemoteMcpDrawer` e o `GuideDrawer`, reaproveitando `ComboDiagram` e `CoachRing` via `AgentToCoachBridge`.
   - Rodar `node apps/site/scripts/sync-studio.mjs` para sincronizar os artefatos, fazer a aceitação completa em `1041px` / `1440px`, em chinês e inglês, e refazer as 4 capturas de vitrine do `apps/site`.
