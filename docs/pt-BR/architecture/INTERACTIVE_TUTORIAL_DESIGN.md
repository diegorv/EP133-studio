# Design técnico do tutorial interativo do EP-133 e da integração entre IA e hardware

> **Documento do upstream.** Tradução de um documento escrito para o [EP-133 Studio](https://github.com/Loosand/EP133-studio), de Loosand, mantida aqui como registro do design dele. Descreve os planos do upstream, não os deste fork, e alguns caminhos e links citados (como `apps/site` e o workflow de deploy na Vercel) não existem mais neste repositório.

> [中文](../../architecture/INTERACTIVE_TUTORIAL_DESIGN.md) | [English](../../en/architecture/INTERACTIVE_TUTORIAL_DESIGN.md) | **Português (Brasil)**

- Data do documento: 2026-11-29
- Arquitetura relacionada: [WEB_FIRST_ARCHITECTURE.md](./WEB_FIRST_ARCHITECTURE.md) · [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md)
- Módulos-alvo: `packages/hardware/`, `apps/studio/` (Tutorials / AI Coach)

> **Nota sobre a divisão de módulos (2026-11-30)**: a arquitetura do módulo de tutorial puro, "tutorial oficial 1:1 + sincronização com o aparelho real à esquerda", que não depende do coach de IA nem do Remote MCP, foi documentada separadamente em [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md). Este documento mantém a proposta inicial de integração que combinava os tutoriais com o coach de IA web (BYOK) e cartões de ação de ferramentas, como referência para quando a linha de IA for retomada.

---

## 1. Objetivos de design e principais escolhas técnicas

O EP-133 K.O. II tem serigrafia de painel minimalista, e muitas operações essenciais dependem de combinações de teclas (por exemplo, `SHIFT + SOUND`, `SHIFT + ERASE`) e da troca de função dos knobs. Manuais só com texto ou com texto e imagens obrigam o usuário a ficar comparando o texto com o aparelho o tempo todo, o que torna o aprendizado bem trabalhoso. Este design busca conectar o guia do tutorial, as conversas com o coach de IA e o painel de hardware virtual 1:1 de [packages/hardware/](../../../packages/hardware/), além de permitir conectar o hardware real para fechar o ciclo da operação.

Para o caminho principal de implementação, adotamos as duas escolhas técnicas a seguir:

1. **Superfície de interação: vincular diretamente ao painel vivo 1:1 em DOM de `packages/hardware`, em vez de sobrepor hotspots por coordenadas a uma imagem estática**
   - Hotspots transparentes em porcentagem sobrepostos a uma imagem estática só conseguem acender de forma passiva: a imagem da tela fica congelada, não emite som e é difícil distinguir a semântica de cada ação.
   - `packages/hardware` já implementa com React + CSS o conjunto completo de controles de hardware 1:1 e a tela Super Segment programável, e já suporta seleção de grupo, seleção de pad, disparo de notas e sincronização bidirecional de BPM via MIDI Clock com o aparelho real. Ao vincular os tutoriais e os destaques da IA diretamente aos componentes reais dos controles, obtemos de uma só vez **distinção entre tipos de ação nas teclas, pré-visualização do estado esperado da tela, som em dois modos (aparelho real / navegador) e verificação no aparelho real de que o passo foi concluído**.

2. **Parsing de texto: parsing determinístico de controles em Markdown no front-end, em vez de forçar o modelo a gerar uma sintaxe customizada**
   - Nem os tutoriais estáticos em Markdown nem a saída SSE em streaming do coach de IA exigem que o modelo gere tags XML proprietárias ou sintaxe de template customizada.
   - Na etapa de renderização, o front-end usa expressões regulares puramente determinísticas e uma tabela bilíngue de aliases para varrer o texto em busca das teclas, knobs, intervalos de pads e combinações de teclas mencionados, convertendo-os automaticamente em chips interativos inline, com suporte a "clique para destaque fixo / sincronização por hover na linha do passo / pré-visualização automática em nova resposta". Esse desacoplamento independe do modelo, a saída em streaming nunca produz tags malformadas pela metade, e os artigos de tutorial e as conversas com a IA podem compartilhar o mesmo motor de renderização.

---

## 2. Arquitetura geral da integração

```mermaid
flowchart LR
  SRC["Aulas interativas estáticas / Markdown em streaming do coach de IA web"] --> PARSE["Layer 2: pipeline determinístico de parsing de texto\n(aliases em chinês/inglês + reconhecimento de combinações de teclas/intenção de ação)"]
  PARSE --> UI["Cards de aula / balões de chat\n(chips de tecla inline · linhas de passo com hover · cards de ação da IA)"]
  UI -- "hover / clique" --> HW["Layer 3: packages/hardware painel ao vivo\ndestaques semânticos de ação (Hold/Press/Turn) + prévia esperada da tela + cápsula flutuante"]
  HW -- "clique no pad virtual / card de ação" --> TR["StudioTransport (Web MIDI / servidor local)"]
  TR -- "retorno bidirecional do hardware" --> VERIFY["Layer 4: verificador de ações no hardware\n(notas / seleção de grupo / seleção de pad / BPM marcados automaticamente)"]
  VERIFY --> UI
```

---

## 3. Design central em quatro camadas

### 3.1 Layer 1: registro semântico dos controles de hardware (vinculado aos componentes reais)
Registrar diretamente em `packages/hardware`, para cada controle físico, um `HardwareControlId` normalizado e uma **tabela bilíngue de aliases em chinês e inglês**, que serve como fonte única de verdade tanto para a renderização dos tutoriais quanto para o parsing das conversas com a IA:
- **Teclas de função e de modo**: `SHIFT` (aliases: `偏移`, `shift`), `MAIN` (`主界面`), `SOUND` (`音色`), `RECORD` (`录音`), `PLAY` (`播放`), `TEMPO` (`速度`), `ERASE` (`擦除`), `SAMPLE` (`采样`), `FX` (`效果器`), `COMMIT` (`提交`), `MINUS` (`-`, `减号`), `PLUS` (`+`, `加号`), `GROUP_A..D` (`GROUP A..D`, `A组..D组`), `TIMING`, `OUTPUT` etc.
- **Knobs e fader**: `KNOB_X` (`BPM`, `X`, `橙色旋钮`), `KNOB_Y` (`METRONOME`, `Y`, `灰色旋钮`), `VOLUME` (`音量`), `FADER` (`推子`, `FADER-SLIDER`).
- **12 pads**: `PAD_DOT` (`.`), `PAD_0` (`0`), `PAD_ENTER` (`ENTER`), `PAD_1`..`PAD_9` (com expansão de intervalos, como `PAD 1-9` / `1-9`), além do mapeamento para pads específicos como `A.` / `C1` conforme o contexto do grupo atual.
- **Tela e áreas de conectores físicos**: `SCREEN` (tela Super Segment), `USB`, `MIDI_IN`, `MIDI_OUT`, `SYNC_IN`, `SYNC_OUT`, `AUDIO_IN`, `AUDIO_OUT`.

### 3.2 Layer 2: pipeline determinístico de parsing de Markdown e de disparo
O front-end faz o reconhecimento e o vínculo inteiramente no cliente, em três etapas: `annotateHardwareControls` → `MarkdownControlRenderer` → `resolveHardwareActions`:
1. **Proteção na varredura**: durante a varredura do texto, `annotateHardwareControls(text, locale)` ignora regiões que não são prosa, como blocos de código cercados (```` ``` ````), código inline (`` `...` ``) e links Markdown (`[...](...)`), para que trechos de código não sejam reconhecidos por engano.
2. **Reconhecimento de chinês e inglês misturados e da intenção de ação**:
   - Suporta nomes de teclas padrão em inglês, conectores de combinação de teclas (`+`, `&`, `/`, `,`, `和`) e aliases em chinês (por exemplo, `按住 SHIFT + SOUND`, `拧动 橙色旋钮`, `敲击 PAD 1-4`);
   - Infere `ControlActionIntent` automaticamente a partir do verbo que vem antes: `按住` / `hold` → `'hold'`; `旋转` / `拧` / `turn` → `'turn'`; qualquer outro toque ou o padrão → `'press'`.
3. **Três tipos de gatilho de sincronização**:
   - **Clique no chip de tecla inline**: quando ≥1 controle é reconhecido, ele é renderizado como um chip clicável laranja em fonte monoespaçada (o hover mostra um sublinhado tracejado e uma dica); ao clicar, a tecla ou combinação correspondente fica destacada de forma fixa até ser alternada de novo ou fechada;
   - **Hover na linha do passo do tutorial/IA**: ao renderizar uma lista estruturada de passos, `onMouseEnter` / `onMouseLeave` são vinculados a cada passo; passar o mouse sobre um passo acende automaticamente todos os controles associados a ele e a dica da tela esperada, e o estado anterior volta quando o mouse sai;
   - **Pré-visualização automática de 5 segundos em nova resposta da IA**: ao receber uma resposta completa da IA, os controles principais mencionados nela acendem automaticamente como pré-visualização por 5 segundos e são limpos ao fim do tempo; se nesse intervalo você clicar manualmente em um chip ou no painel, o timer de limpeza é cancelado automaticamente.

### 3.3 Layer 3: destaque com semântica de ação + pré-visualização esperada na tela virtual
Adicionar estilos de estado leves em `packages/hardware/src/ep133.css` e nos componentes do painel para resolver o problema das combinações de teclas em que o usuário "não sabe como apertar nem o que a tela deveria mostrar" (sem escurecer as áreas não selecionadas do corpo do aparelho):
- **Distinção visual entre quatro estados de destaque**:
  - `press`: borda laranja chamativa pulsando + anel de ondulação se expandindo (indica clique/toque);
  - `hold`: moldura de destaque sólida e travada + pequeno selo `HOLD` no canto (em combinações de teclas, deixa claro quais teclas devem ser mantidas pressionadas e quais são só tocadas);
  - `turn`: animação de arco girando ao redor do anel externo do knob (indica girar para ajustar um parâmetro);
  - `verified`: flash de feedback de conclusão quando a ação no aparelho real é reconhecida (convive bem com o estado azul de seleção do aparelho real já existente, `.device-selected`).
- **Barra-pílula de orientação na parte inferior**: enquanto houver algum controle destacado, uma barra flutuante em formato de pílula aparece na parte inferior do painel (por exemplo, `HOLD SHIFT + PRESS SOUND`), mostrando a combinação destacada no momento e permitindo limpar tudo com um clique.
- **Overlay de "pré-visualização esperada" na tela Super Segment**:
  - Quando você passa o mouse sobre um passo do tutorial ou clica em um chip do tutorial, o `Ep133Screen` à esquerda pode entrar em um **estado de pré-visualização didática** (com `PREVIEW` marcado no canto, mostrando o que a tela deve exibir depois que o passo for concluído, por exemplo a configuração de sistema `111`, o projeto `P.09` ou o modo `SND`); ao terminar a pré-visualização, volta imediatamente à imagem ao vivo do aparelho real ou da bancada, sem contaminar o estado real.

### 3.4 Layer 4: ciclo bidirecional com o aparelho real e cartões de ação executáveis
Com base nos eventos bidirecionais já existentes do `StudioTransport` (`device_pad_hit`, `device_selection`, `device_transport`) e em sua interface de comandos, formar um ciclo completo com o aparelho real:
1. **Verificador de passos do tutorial interativo (Hardware Verification)**:
   - Os passos do tutorial podem declarar regras de verificação `verify`:
     - `{ kind: "select_group", group: "A" }` → escuta a seleção do grupo A no aparelho real e marca o passo como concluído automaticamente;
     - `{ kind: "select_pad", pad: "C." }` → escuta a seleção de `C.` no aparelho real e conclui o passo automaticamente;
     - `{ kind: "hit_pad", pad: "A.", count: 4 }` → o passo é concluído quando você bate 4 vezes seguidas no bumbo no aparelho real, na sua mesa;
     - `{ kind: "bpm_target", min: 90, max: 96 }` → escuta `device_transport.bpm` até ele cair dentro do intervalo-alvo e conclui o passo.
   - **Fallback sem aparelho**: quando nenhum aparelho físico está conectado, clicar na tecla/pad correspondente diretamente no painel virtual 1:1 à esquerda também dispara a verificação do tutorial, com o som gerado pelo sintetizador do navegador.
2. **Cartões de ação seguros dentro das respostas da IA (Action Chips)**:
   - Além de destacar teclas para indicar o caminho, o coach de IA web pode usar Tool Calling (semanticamente isomórfico ao conjunto de ferramentas MCP existente) para anexar botões de ação executáveis ao final de uma resposta:
     - Ações somente leitura/de audição (executadas diretamente): por exemplo, `▶ 在机器上试听这段 4 小节节奏` ("Ouvir esta batida de 4 compassos no aparelho"), `🔍 打开 Device 视图检查 Pad` ("Abrir a visualização Device para inspecionar os pads");
     - Ações que gravam no hardware (exigem uma segunda confirmação): por exemplo, `⚙ 一键把 D. 设为 ch5 并开启 key 模式` ("Com um clique, definir D. no ch5 e ativar o modo key").

---

## 4. Rascunho dos contratos de dados TypeScript principais

Os seguintes tipos de contrato principais podem ser compartilhados entre `packages/hardware` e `apps/studio`:

```ts
export type HardwareControlId =
  | "SHIFT" | "MAIN" | "SOUND" | "RECORD" | "PLAY" | "TEMPO"
  | "ERASE" | "SAMPLE" | "FX" | "COMMIT" | "KEYS" | "FADER"
  | "GROUP_A" | "GROUP_B" | "GROUP_C" | "GROUP_D"
  | "KNOB_X" | "KNOB_Y" | "VOLUME" | "MINUS" | "PLUS" | "FADER_SLIDER"
  | "PAD_DOT" | "PAD_0" | "PAD_ENTER"
  | "PAD_1" | "PAD_2" | "PAD_3" | "PAD_4" | "PAD_5" | "PAD_6" | "PAD_7" | "PAD_8" | "PAD_9"
  | "SCREEN" | "USB" | "MIDI_IN" | "MIDI_OUT";

export type ControlActionIntent = "press" | "hold" | "turn" | "verified";

export interface ControlHighlight {
  id: HardwareControlId;
  intent: ControlActionIntent;
  label?: string;
}

export interface ScreenPreviewHint {
  mainText?: string;       // ex.: "111" / "SND" / "P.09"
  activeMode?: "SOUND" | "MAIN" | "TEMPO" | "FX" | "KEYS" | null;
  caption?: string;        // uma frase descrevendo o que deve aparecer na tela
}

export type TutorialVerification =
  | { kind: "manual" }
  | { kind: "select_group"; group: "A" | "B" | "C" | "D" }
  | { kind: "select_pad"; pad: string }
  | { kind: "hit_pad"; pad?: string; count: number }
  | { kind: "bpm_target"; min: number; max: number };

export interface TutorialStep {
  id: string;
  title: string;
  markdown: string;
  controls: ControlHighlight[];
  screenPreview?: ScreenPreviewHint;
  verify: TutorialVerification;
}
```

---

## 5. Roteiro de implementação em fases e critérios de aceite (T1–T4)

| Fase | Entregas | Critério de aceite |
| :--- | :--- | :--- |
| **T1: registro de controles e camada de estado de destaque** | Criar em `packages/hardware` a tabela de aliases chinês/inglês `HARDWARE_CONTROLS`; ligar `highlightIntent` (`press` / `hold` / `turn` / `verified`) e a pílula de orientação inferior a todas as teclas/knobs/pads; suportar o overlay de pré-visualização didática do `Ep133Screen` | O painel isolado pode ser controlado de forma independente, com várias teclas destacadas ao mesmo tempo; as animações e o estado azul de seleção do aparelho real (`.device-selected`) não se sobrepõem nem entram em conflito |
| **T2: pipeline determinístico de parsing e sincronização texto–painel** | Implementar `annotateHardwareControls` + `resolveHardwareActions` + `MarkdownControlRenderer`; adicionar à lista de passos do tutorial a sincronização via `onMouseEnter/Leave` e o timer de pré-visualização automática de 5 segundos | Testes unitários em Vitest cobrem aliases em inglês/chinês, combinações de teclas (`SHIFT + SOUND`), intervalos (`PAD 1-9`) e o bloqueio de blocos de código (texto em maiúsculas dentro de blocos de código não é interpretado por engano) |
| **T3: motor de verificação de tutorial em dois modos (real/virtual)** | Refatorar e ampliar o sistema atual de 5 lições para iniciantes: acrescentar lições guiadas no aparelho real (por exemplo, "conectar USB → fazer backup → definir o canal na configuração de sistema 111 → dividir os pads para tocar acordes → girar o reverb do FX") e ligar o retorno do aparelho real vindo de `usePadsStore` / `useDeviceStore` para conclusão automática dos passos | Com o aparelho real conectado, pressionar o grupo/pad indicado conclui o passo em tempo real e avança automaticamente para o próximo; sem hardware conectado, clicar no painel virtual também permite percorrer o fluxo inteiro |
| **T4: coach de IA web e chips de ação** | Integrar a barra lateral de chat do coach de IA no navegador (BYOK); as respostas em streaming passam automaticamente pelo pipeline de destaque da T2, e as ações de ouvir / alterar pad / inspecionar a notação são encapsuladas como cartões de ação seguros com confirmação que chamam o `StudioTransport` | Ao fazer uma pergunta sobre operação no chat, as teclas acendem automaticamente para guiar você assim que a resposta em streaming termina; o destaque ao clicar em um chip não se desloca; há uma confirmação explícita antes de executar qualquer ação que grave no aparelho |
