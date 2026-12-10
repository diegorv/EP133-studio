# 03 · Especificação de polimento detalhado do shell e das quatro bancadas

> **Documento do upstream.** Tradução de um documento escrito para o [EP-133 Studio](https://github.com/Loosand/EP133-studio), de Loosand, mantida aqui como registro do design dele. Descreve os planos do upstream, não os deste fork, e alguns caminhos e links citados (como `apps/site` e o workflow de deploy na Vercel) não existem mais neste repositório.

> [中文](../../../architecture/design-polish/03-WORKBENCHES-AND-SHELL-SPEC.md) | [English](../../../en/architecture/design-polish/03-WORKBENCHES-AND-SHELL-SPEC.md) | **Português (Brasil)**

- Plano mestre: [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](../DESIGN_POLISH_AND_UI_ARCHITECTURE.md)
- Fases correspondentes: **Phase 1 (shell e linha de base) → Phase 2 (Beat) → Phase 3 (Sounds) → Phase 4 (Song / Device / fechamento)**

---

## 1. Shell global e enxugamento da navegação (`apps/studio/src/components/shell/`)

Comparando com [overview.png](../../../../screenshots/zh-CN/overview.png) e [Topbar.tsx](../../../../apps/studio/src/components/shell/Topbar.tsx): a barra superior e a barra lateral atuais espalham uma grande quantidade de botões lado a lado como blocos com borda de alta densidade, o que tira o respiro da primeira impressão.

### 1.1 Pontos de mudança em `Topbar` / `Sidebar` / `TransportControls` / `NowPlayingBar`
1. **Ordem da barra superior de instrumento em três zonas**:
   - **Zona esquerda (marca + título/Tab da bancada atual)**: manter o logo `EP` da TE, discreto, e o seletor das quatro visões (`Tabs` + slider `motion` com `layoutId`).
   - **Zona central (transporte principal `TransportControls` + `NowPlayingBar`)**: hospedada por `@ep133/ui/toolbar`, integrando `Play Pattern`, `Play Song`, `Stop`, `Loop`, `Focus`; a janela de status no meio mantém o visual escuro de display de instrumento. A animação de listras da barra de progresso do `NowPlayingBar` passa a ser conduzida por `motion.div`, e o CSS `@keyframes np-stripe` é removido.
   - **Zona direita (conexão do dispositivo `ConnectionMenu` + gaveta de ferramentas)**: manter o indicador de status do Web MIDI, o status em tempo real de `USB`/`试听` (Pré-escuta), o Remote MCP e o atalho para a biblioteca de samples; as ações secundárias (edição de layout, logs, idioma, chave do modo iniciante) ficam guardadas em camadas via `Menu` / `Switch`, para não lotar uma única fileira com 15 botões em caixa.
2. **Unificação dos contêineres: `ModuleCard` → `InstrumentSection`**
   - Consolidar e evoluir `apps/studio/src/components/ui/module-card.tsx` para `@ep133/ui/instrument-section`:
     - Remover a borda preta sólida e rígida (`border-[1.5px] border-te-ink`) e a sombra `5px 5px 0`; usar no lugar `1px border-te-ink/15` + um brilho interno bem fino e uma sombra suave (`var(--shadow-te-sm)`).
     - Unificar os selos de numeração dos módulos (`01`, `02`, `03`), os títulos monoespaçados, um slot de subtítulo descritivo e a animação de recolher (`@ep133/ui/collapsible` + `motion`).
3. **Adequação dos atalhos globais e dos cartões de dica**
   - `HoverTip` / `TermTip` / `StudioToastRegion` passam todos a importar de `@ep133/ui/tooltip`, `@ep133/ui/popover`, `@ep133/ui/toast`, eliminando referências diretas a `@ui-sdk/react/*`.
   - `useGlobalShortcuts` migra para `@ep133/ui/shortcuts`, ficando naturalmente isolado dos contextos de overlay/campo de entrada.

---

## 2. Refinamento da bancada Beat (Phase 2 · `apps/studio/src/components/beat/`)

Componentes envolvidos: `PatternEditor`, `StepGrid`, `PatternList`, `ScoreView`, `PianoStrip`, `PatternText`.

### 2.1 Problemas atuais e detalhes do polimento

| Ponto de dor | Mudança | Primitivas usadas |
| :--- | :--- | :--- |
| **A ligação entre `Ep133Unit` e o step sequencer à direita não é direta o bastante** | Criar sincronização bidirecional na visão Beat: clicar em `Group A–D` / `Pad` no aparelho destaca automaticamente a trilha à direita; girar os knobs `X/Y` do aparelho no modo `TEMPO`/`TIMING` atualiza diretamente `BPM` / `Swing` / `Grid`; durante a reprodução, a leitura de compasso na tela do aparelho, as barras de VU e os LEDs dos Pads ficam estritamente sincronizados com o cursor de step à direita | `@ep133/hardware` `<Ep133Unit />` + `realtimeBus` |
| **`StepGrid` carrega 326 linhas de estilos legados em `beat.css` e `<button>` cru** | Migrar tudo para um layout de grid em Tailwind v4; manter o contraste de fundo entre tempos fortes e fracos nos 4 tempos; mover a barra de ferramentas de pincel para `@ep133/ui/toolbar` e construir os popups de edição de velocity/duração com `@ep133/ui/popover` + `NumberInput` | `@ep133/ui/toolbar`, `popover`, `number-input`, `toggle` |
| **As trilhas com altura (`jbass` / `wurli` / `flute`) hoje são exibidas como uma linha inteira de texto puro** | Mantendo a edição rápida por texto, dar a cada nota de step uma pílula de altura legível e um Popover que abre ao clicar com mini piano/ajuste fino de oitava (reaproveitando o DNA visual do `PianoStrip`), com suporte a transposição/mudança de duração rápidas dentro do step | `@ep133/ui/popover`, `segmented-control` |
| **Três grandes blocos de avisos de conflito MIDI em inglês na parte de baixo ocupam altura demais** | Substituir por um único `@ep133/ui/status-pill` compacto em chinês (por exemplo: `3 条旋律轨音符与打击垫键位重叠 · 点击查看或设为 MIDI Ch 1`, "notas de 3 trilhas melódicas se sobrepõem ao mapeamento de teclas dos pads · clique para ver ou definir como MIDI Ch 1"); ao clicar, abre um Popover de diagnóstico em chinês com suporte a localizar e ajustar com um clique | `@ep133/ui/status-pill`, `popover` |

---

## 3. Refinamento da bancada de timbres e samples (Phase 3 · `apps/studio/src/components/sounds/`)

Componentes envolvidos: `SoundDesigner`, `DesignControls`, `PadMapPanel`, `SampleLibrary`, `SampleLibraryInspector`, `SampleTab`, `KitTab`, `PackListPanel`.

### 3.1 Refatoração em estilo de instrumento do `DesignControls.tsx` (929 linhas)

Comparando com [sounds.png](../../../../screenshots/zh-CN/sounds.png), o maior problema atual é "uma coluna inteira de sliders laranja longos e finos empilhados + uma primeira coluna de `88px` que corta à força os rótulos em chinês (ex.: `unison voic...`, `基准音高 Pit...` (Altura de referência)) + molduras pretas grossas aninhadas + lógica de entrada `editingExact` escrita à mão".

1. **Divisão e layout em estilo de instrumento**:
   - Dividir o gigante `DesignControls.tsx` por responsabilidade em subpainéis independentes (`EngineSection`, `LevelPitchSection`, `EnvelopeSection`, `FilterModSection`, `LayerHeader`).
   - **Evolução dos controles**:
     - Parâmetros contínuos do tipo knob, como frequência, ressonância, detune, largura estéreo, Drive, Cutoff → usar `@ep133/ui/knob` (grid de knobs de precisão em 3 ou 4 colunas, mostrando os nomes completos em chinês e inglês e o valor em `--font-num`, com **zero corte de rótulo**).
     - Volume e ADSR (Attack / Hold / Decay / Sustain / Release) → usar combinações de `@ep133/ui/fader` horizontal/vertical + `NumberInput` (preservando a intuição visual de um banco de faders de ADSR).
     - Parâmetros de forma de onda/modo/liga-desliga → usar `@ep133/ui/select`, `SegmentedControl` e `Switch`.
   - **Eliminar hooks de estado escritos à mão**: remover o estado `editingExact` e o `exactInputRef` escritos à mão em `ParamRow`, deixando tudo a cargo do `@ep133/ui/number-input` e das interações de duplo clique/roda do mouse do `Knob`.
2. **Refinamento das janelas de forma de onda / espectro / acústica**:
   - Manter o visual de osciloscópio de alta precisão com fundo escuro do `design-draw.ts`; refinar a moldura do canvas, a tipografia das escalas db/Hz/ms e a ordem dos botões da barra de pré-escuta/toque longo/roteamento de saída. Agrupar os blocos `Vary` e `Morph` com linhas finas e acompanhá-los de `NumberInput` / `Knob`.

### 3.2 `SampleLibrary` e `PadMapPanel` (incorporando a estética oficial do EP Sample Tool)

Comparando com `.local/ko2-reference/ui-and-design/sample-tool-disconnected.png` ([sample-tool-interaction.md](../../../../.local/ko2-reference/ui-and-design/sample-tool-interaction.md)):

1. **Índice de categorias em estilo de marcador à direita**: adicionar ao `SampleLibrary` abas de troca rápida de categoria alinhadas ao Sample Tool oficial (`ALL / KICK / SNARE / CYMB / PERC / BASS / MELOD / LOOP / USER / SFX`), integradas à biblioteca de samples CC0 atual e aos slots do dispositivo.
2. **Tabela de slots precisa e inspetor de detalhes (`SampleLibraryInspector`)**: exibir com clareza o número do slot `001–999`, nome, canais (`MONO`/`STEREO`), taxa de amostragem (`46.875 kHz`), tamanho, duração e atribuição com um clique ao `Group + Pad` selecionado no momento.
3. **`PadMapPanel` consistente com o mapeamento do aparelho**: o grid 4×3 segue estritamente o `7 8 9 / 4 5 6 / 1 2 3 / . 0 ENT` do aparelho, destaca o Pad e o número de slot selecionados, e os botões de gravar no dispositivo usam de forma uniforme `@ep133/ui/button` + `AlertDialog` / feedback de confirmação.
4. **Remover todos os `<input type="file">` nativos**: `SampleLibrary.tsx` e `SampleTab.tsx` passam a usar `@ep133/ui/file-input`.

---

## 4. Refinamento do arranjo e das configurações do dispositivo (Phase 4 · `song/` & `device/`)

### 4.1 Bancada de arranjo (`apps/studio/src/components/song/`)
Componentes envolvidos: `SongArranger`, `SongExportPanel` (eliminando as 301 linhas de `song.css`).

1. **Refatoração da Timeline com cara de instrumento**:
   - Adicionar no topo uma régua de compassos (Bar Ruler) clara, a duração acumulada e uma linha vertical de playhead em tempo real (que se move com o `realtimeBus`).
   - Os blocos de cor das seções usam as cores de sinal da Teenage Engineering, de forma contida (laranja `#F05A24` / azul `#5394B5` / grafite `#231F20` / dourado-areia `#DDA574` / magenta `#BC487D`), com um leve brilho interno no topo e cantos arredondados.
   - As contagens de repetição no cabeçalho das colunas (`×1`, `×2`…) usam um controle stepper compacto (no estilo de `@ep133/ui/number-input`); adicionar/remover/reordenar seções ganha microtransições de lista com `motion`.
2. **Organização da área inferior "Seções disponíveis" (“可用段落”) e da área direita "Exportação e arquivo" (“导出与存档”)**:
   - Usar `@ep133/ui/scroll-area` para as seções disponíveis e a lista de Songs salvas, e `@ep133/ui/input` para a caixa de busca; alinhar com as explicações dos termos `COMMIT` / `Scene` / `Song List` do aparelho EP-133.

### 4.2 Bancada de dispositivo e sistema (`apps/studio/src/components/device/`)
Componentes envolvidos: `DeviceIdentityPanel`, `MidiMonitorPanel`, `PadBankSnapshotPanel`, `SamplesBackupAliasesPanel`, `OfficialArchiveReviewCard`.

1. **Especificações de hardware e visualização de memória**: comparando com `.local/ko2-reference/manual-and-specs/midi-system-and-specs.md`, usar `@ep133/ui/meter` para mostrar com precisão o armazenamento de **128 MB** do dispositivo (com detecção compatível dos modelos antigos de 64 MB), a quantidade de samples usados e o modo de conexão.
2. **`SYSTEM` e parâmetros MIDI em painéis**: organizar a configuração do dispositivo seguindo a lógica dos códigos de configuração de três dígitos do aparelho (como canal MIDI, sincronização de clock IN/OUT, parâmetros de metrônomo/nível), usando `@ep133/ui/select` e `Switch` no lugar de formulários avulsos.
3. **Importação segura de arquivos e proteção de operações perigosas**:
   - Substituir o `<input type="file">` nativo em `OfficialArchiveReviewCard.tsx` por `@ep133/ui/file-input`.
   - Operações que gravam no hardware, como restauração do aparelho inteiro/do projeto e limpeza de slots, passam todas por uma segunda confirmação de segurança com `@ep133/ui/dialog` (`AlertDialog`), informando claramente o alcance do impacto.
4. **`MidiMonitorPanel`**: usar `@ep133/ui/scroll-area` + um fluxo de bytes em tempo real monoespaçado com tags coloridas (SysEx / Note On / CC / Clock), com suporte a pausar/filtrar/limpar com um clique.

---

## 5. Fechamento do site inteiro e verificação de consistência entre superfícies (final da Phase 4)

1. **Atualização sincronizada do site (`apps/site`)**: `LandingPage.tsx` substitui o antigo `HeroEp133Unit.tsx` por `@ep133/hardware` `<Ep133Unit />`, garantindo que a vitrine do site e as bancadas do Studio compartilhem 100% da mesma origem no formato do hardware, no display de segmentos e na experiência de interação.
2. **Acessibilidade e experiência de teclado**: todos os elementos interativos suportam navegação por teclado (setas no `Toolbar`, setas esquerda/direita em `Tabs`, `Esc` para fechar overlays, `Shift` para ajuste fino de parâmetros, `Space` para o transporte global) e respeitam `<MotionConfig reducedMotion="user">`.
3. **Revisão de texto misto chinês/inglês**: percorrer por completo as quatro visões e a gaveta do guia para iniciantes tanto em chinês (`zh-CN`) quanto em inglês (`en`), confirmando zero corte de texto e zero blocos de aviso remanescentes em inglês.
