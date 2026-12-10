# Planejamento de arquitetura do módulo de tutorial interativo oficial 1:1 do EP-133

> **Documento do upstream.** Tradução de um documento escrito para o [EP-133 Studio](https://github.com/Loosand/EP133-studio), de Loosand, mantida aqui como registro do design dele. Descreve os planos do upstream, não os deste fork, e alguns caminhos e links citados (como `apps/site` e o workflow de deploy na Vercel) não existem mais neste repositório.

> [中文](../../architecture/OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md) | [English](../../en/architecture/OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md) | **Português (Brasil)**

- Data do documento: 2026-11-30
- Status do documento: implementação principal de P0–P3 concluída (integrada depois do merge das primitivas de base do `STUDIO_UI_REDESIGN_PLAN.md`; P4 aguardando expansão futura)
- Módulos abrangidos: `packages/ui/`, `packages/hardware/`, `apps/studio/`, `docs/.local/ep133-reference/`
- Documentos relacionados: [DESIGN.md](../../../DESIGN.md) · [STUDIO_UI_REDESIGN_PLAN.md](./STUDIO_UI_REDESIGN_PLAN.md) · [WEB_FIRST_ARCHITECTURE.md](./WEB_FIRST_ARCHITECTURE.md) · [INTERACTIVE_TUTORIAL_DESIGN.md](./INTERACTIVE_TUTORIAL_DESIGN.md)

---

Na fase inicial do aprendizado de arranjo no EP-133 K.O. II, se o chat com LLM ou o Remote MCP for acoplado ao fluxo de ensino, fica difícil para quem está aprendendo distinguir se o problema está no "conceito de arranjo em si" ou na "relação entre teclas e sincronização com o aparelho". Por isso, nesta fase, a exploração de interações com coach de IA e Agents externos fica pausada, e a prioridade passa a ser construir um módulo de tutorial puro, sem nenhuma dependência externa.

O repositório já conta com quatro insumos de base reutilizáveis: o painel interativo 1:1 e o componente de tela Super Segment em `packages/hardware`; o `BrowserSynth` com 222 samples licenciados sob CC0-1.0 / MIT; o caminho bidirecional de retorno de estado via Web MIDI do `StudioTransport`; e um espelho, coletado e organizado localmente, do guia oficial do EP-133 OS 2.5 (o `catalog.json` contém 89 documentos bilíngues em chinês e inglês e 448 imagens).

Este planejamento organiza esses insumos em uma view `learn` independente na barra lateral esquerda do `apps/studio` (metade esquerda da tela: painel 1:1 do aparelho real; metade direita: bancada do tutorial oficial) e apresenta todos os 89 tutoriais por meio de um **"pipeline de compilação por regras em quatro estágios + camada de reforço esparsa (Sparse Overlay)"**: as regras genéricas garantem que a biblioteca inteira seja renderizada com layout e comportamento de vínculo uniformes, sem nenhuma configuração manual, enquanto a camada esparsa cuida apenas das capacidades adicionais que não podem ser deduzidas do texto original estático, como demonstrações sonoras, prévias da tela esperada e verificação no aparelho real. Este documento fixa os princípios de arquitetura, o sistema de regras, os contratos centrais, as fronteiras de protocolo e os marcos de evolução; detalhes voláteis, como animações visuais e ajustes finos de texto, ficam para ser decididos na implementação de cada fase.

---

## 1. Princípios de arquitetura estáveis

1. **Tutorial puro funcionando de forma independente**: a view `learn` não depende de LLM, chaves BYOK, Cloudflare Relay nem de nenhuma interface de inferência na nuvem. A compilação dos documentos, a análise dos controles, as demonstrações de áudio e a verificação no aparelho real acontecem todas localmente no navegador.
2. **Isolamento por contrato com duas colunas fixas em 50/50**: no desktop, a metade esquerda da tela sempre abriga o `Ep133Unit` (suporte visual do hardware e ponto de entrada para disparo de áudio), e a metade direita abriga o `TutorialWorkbench` (tutorial oficial, desafios por passo e barra de status). Os dois lados interagem apenas pelo contrato de estado do `useLearnStore` e nunca consultam nem reescrevem o DOM interno um do outro.
3. **O motor de regras cobre toda a biblioteca; a camada esparsa é sobreposta sob demanda**: os 89 tutoriais oficiais passam todos pelo mesmo conjunto de regras de compilação no front-end, que fazem automaticamente a paginação, a divisão em passos, o destaque de keycaps e a busca reversa de capítulo; somente "leituras esperadas na tela", "demonstrações de comparação auditiva", "aulas de reforço de arranjo para iniciantes" e "regras de aprovação no aparelho real" são montadas como `ChapterOverlay` esparsos nos capítulos mais acessados. Nada de componentes independentes hardcoded por número de página.
4. **Texto original somente leitura e isolamento de direitos autorais**: `docs/.local/ep133-reference/` permanece somente leitura e listado no `.gitignore`; não entra no repositório Git nem é distribuído junto com o build estático em `apps/studio/dist`. O desenvolvimento e o preview locais o leem sob demanda pelo middleware `/__local-guide/` em `apps/studio/vite.config.ts`; quando esse diretório não está disponível, a bancada faz fallback automático para o `GuideDrawer` embutido ou para o curso básico original que vem depois.
5. **Fallback em três trilhas: aparelho real / painel virtual / marcação manual**: para o estado que o próprio hardware EP-133 reporta via USB MIDI / SysEx (trocar de projeto, selecionar grupo, trocar sample, bater nos pads, reprodução e BPM), o sistema verifica automaticamente; para teclas de função ou estado interno privado que o hardware não reporta, é possível praticar no painel virtual à esquerda e também confirmar com um clique manual, garantindo que o fluxo de aprendizado nunca trave em nenhum ambiente.
6. **Design system do site inteiro e restrição de zero divergência**: toda a interface do tutorial, o anel de orientação do `@ep133/hardware` (`CoachRing`) e a prévia do LCD (`ScreenPreviewOverlay`) devem seguir de forma unificada o [DESIGN.md](../../../DESIGN.md) e o [STUDIO_UI_REDESIGN_PLAN.md](./STUDIO_UI_REDESIGN_PLAN.md) §5.2–5.3:
   - A estilização usa sempre as classes semânticas `@theme` de `packages/ui/src/tokens.css` (`bg-te-plate`, `text-te-ink`, `border-line`, `font-num`, `font-mono`); é proibido criar `.css` / `@keyframes` por componente, usar valores arbitrários do Tailwind (`bg-[#...]` / `shadow-[...]`) ou `style={{}}` inline estático, e usar ramificações `dark:`;
   - Os controles interativos reutilizam diretamente as primitivas fechadas do `@ep133/ui` (`SegmentedControl`, `Collapsible`, `StatusPill`, `Button`, `Toggle`, `Input`, `KeycapBadge`, `ComboDiagram`, `CoachRing`); é terminantemente proibido importar `@ui-sdk/react` diretamente em `apps/studio` ou estender variantes privadas;
   - A área de conteúdo do tutorial usa `InstrumentSection variant="flush"` e linhas técnicas de `1px` como divisórias, eliminando cards com sombras aninhadas e halos de brilho, mantém o laranja de sinal da TE em ≤ 8% da área, e todas as animações usam as curvas predefinidas de `@ep133/ui/motion` e respeitam `prefers-reduced-motion`.

---

## 2. Sistema central: um único conjunto de regras para apresentar os 89 tutoriais oficiais

Uma varredura estrutural dos 89 documentos em chinês e inglês do espelho local `docs/.local/ep133-reference/` revela dois padrões estáveis:

1. **Redutibilidade estrutural**: com base na relação pai/filho do `catalog.json`, no formato de numeração dos títulos de segundo nível (`##`) e na presença de tabelas, os 89 documentos da biblioteca podem ser classificados, sem deixar nenhum de fora, em **5 arquétipos de página** (`7 + 16 + 35 + 5 + 26 = 89`).
2. **Os termos de controle são altamente convergentes e isomórficos entre chinês e inglês**: os termos entre crases que aparecem no texto em chinês e em inglês da biblioteca correspondem exatamente, num total de 24, dos quais 22 mapeiam diretamente para controles físicos do hardware — `SHIFT` (82 ocorrências), `+` (77), `−` (60), `X` (35), `Y` (33), `PLAY` (33), `MAIN` (30), `RECORD` (30), `ERASE` (28), `ENTER` (23), `SOUND` (18), `D` (17), `KEYS` (16), `A` (14), `SAMPLE` (14), `FX` (13), `C` (11), `TIMING` (11), `TEMPO` (11), `FADER` (10), `B` (9), `CHOP` (3); os dois restantes, `FMT` (1) e `TE032AS001` (1), são identificadores que não são controles.

Com base nesses dois padrões, o motor de renderização do tutorial usa um pipeline de compilação determinístico em quatro estágios, que compila qualquer documento Markdown somente leitura em uma representação intermediária uniforme, `TutorialDocument`, entregue depois a um único renderizador:

```mermaid
flowchart LR
  RAW["Dados-fonte somente leitura (catalog.json + 89 páginas MD)"] --> S1["Stage 1: normalização de documentos (Markdown -> TutorialDocument IR)"]
  S1 --> S2["Stage 2: 5 regras de classificação de arquétipo (escolha automática de template)"]
  S2 --> S3["Stage 3: regras de teclas e intenção de verbo (destaques gerados automaticamente)"]
  S3 --> S4["Stage 4: merge de overlays esparsos (prévias de tela / demonstrações / reforços / verificação)"]
  S4 --> RENDER["TutorialRenderer unificado + useLearnStore"]
  RENDER <-- "destaque direto / busca reversa de capítulo" --> HW["Ep133HardwareUnit + Ep133Screen à esquerda"]
  RENDER -- "disparar demonstração" --> AUDIO["BrowserSynth / StudioTransport"]
  VERIFY["VerifyEngine (realtimeBus / pads / device)"] -- "status de conclusão" --> RENDER
```

### 2.1 Stage 1: normalização do documento (Markdown → IR `TutorialDocument`)

Depois de ler o Markdown original, o parser executa três passos de normalização para que as regras seguintes fiquem desacopladas da versão de idioma:
- Remove as linhas estáticas de navegação do espelho no topo/rodapé de cada página (como `[English](...)`, `[教程目录](...)`, `[官方页面](...)`); a barra superior/inferior da bancada passa a fornecer de forma unificada a troca de idioma e o link para a fonte;
- Divide o corpo pelos títulos de segundo nível `##` em `introBlocks` (área de introdução) e em um `sections[]` ordenado (array de seções), extraindo ao mesmo tempo o número original de cada seção (quando houver, como `## 1.`, `## 12.`) e a âncora;
- Reescreve de forma unificada os caminhos relativos das imagens (`../../../assets/...`) para `/__local-guide/assets/...`.

### 2.2 Stage 2: 5 regras automáticas de arquétipo de página (cobrindo os 89 documentos)

O compilador executa `R1` a `R5` em ordem de prioridade e atribui a cada documento um único `PageArchetype`, sem precisar escrever rotas ou componentes de página à mão para cada documento:

| Prioridade | Arquétipo (`PageArchetype`) | Condição de classificação (totalmente determinística) | Documentos classificados e capítulos típicos | Apresentação unificada e interação padrão |
| :--- | :--- | :--- | :--- | :--- |
| **R1** | `hub` (página de navegação do capítulo) | A entrada do `catalog` tem filhos (`children.length > 0`) e o corpo tem `sections.length <= 2` | **7 documentos**: `3`, `4`, `7`, `8`, `9`, `10`, `12` | Grade de cards das subseções + texto de introdução + visão geral do progresso de todas as seções do capítulo |
| **R2** | `step-flow` (página prática passo a passo) | Tem `>= 2` seções que começam com um título numerado `## <número>.` | **16 documentos**: `7.1` (16 passos), `7.2` (19 passos), `12.1`–`12.11`, `1.1`, `2`, `product-page` | Oferece automaticamente a alternância "Passo a passo / Página inteira" (单步闯关 / 整页长文), barra de progresso com pílulas numeradas por passo, botões de passo anterior/próximo e barra de verificação por passo |
| **R3** | `table-ref` (página de tabela de referência rápida de parâmetros) | O corpo contém uma tabela Markdown com pipes (`\| --- \|`) | **5 documentos**: `14`, `14.1`, `14.2`, `14.4`, `14.5` | Tabela pesquisável com filtro instantâneo por palavra-chave; no mapeamento de notas MIDI do `14.2`, clicar em uma linha toca diretamente o Pad correspondente |
| **R4** | `topic-cards` (página de cards por tema de funcionalidade) | Tem `>= 2` seções `##` não numeradas | **35 documentos**: `8.1`–`8.4`, `9.1`–`9.7`, `10.1`–`10.5`, `11`–`11.9`, `1`, `5`, `6`, `16` etc. | Cada `##` é renderizado como um card de ação temático independente, com hover/clique; passar o mouse sobre um card acende em sincronia os controles correspondentes à esquerda |
| **R5** | `simple-note` (página de explicação detalhada de tema único) | Os demais documentos curtos que não se encaixam em R1–R4 | **26 documentos**: `3.1`, `4.1`–`4.8`, `6.1`–`6.2`, `8.2.1`–`8.2.6`, `11.9.1`, `15` etc. | Card de explicação detalhada em página única; ao entrar na página, os controles principais e combinações de teclas mencionados nela acendem automaticamente |

Quando o site oficial adicionar novas seções ou revisar textos no futuro, desde que o Markdown continue seguindo as convenções estruturais acima, os novos documentos cairão automaticamente no template correspondente via `R1`–`R5`, sem exigir mudanças no código do front-end.

### 2.3 Stage 3: regras de extração de controles e intenção de ação

Para o texto de cada `TutorialSection`, o compilador executa três regras puramente de front-end para gerar os destaques padrão e os keycaps clicáveis inline:
1. **Allowlist do dicionário de controles**: reconhece nomes de controles padrão entre crases (as 22 teclas físicas de alta frequência listadas acima, `1–9` / `.` / `0` / `ENTER` e, no idioma chinês, `推子`, `打击垫`, `橙色旋钮`, `灰色旋钮`), ignorando explicitamente blocos de código e textos que não são controles, como `FMT` e `TE032AS001`, para evitar destaques indevidos.
2. **Classificação de intenção pelo verbo anterior**: analisa o verbo em chinês ou inglês imediatamente antes do controle para definir o `ControlActionIntent`:
   - Corresponde a `按住` / `同时按住` / `长按` / `hold` → `"hold"`;
   - Corresponde a `转动` / `旋转` / `拧` / `turn` → `"turn"`;
   - Corresponde a `推高` / `推拉` / `滑动` / `slide` / `fader` → `"slide"`;
   - Qualquer outro toque, batida ou caso padrão → `"press"`.
3. **Agrupamento de combinações por oração**: vários controles na mesma oração ligados por `+`, `／`, `和`, `再按`, `并按`, `后转动` ou `and` são agregados automaticamente em uma única ação combinada (por exemplo, `按住 MAIN + 点按 PAD 6`) e exibidos juntos na barra de pílulas de orientação na parte inferior do painel esquerdo.

### 2.4 Stage 4: camada de reforço esparsa (Sparse Overlay) e busca reversa de capítulo

Os Stages 1–3 cuidam da estrutura, dos keycaps e do destaque básico de teclas de 100% das páginas; o Stage 4 sobrepõe metadados de reforço sob demanda apenas onde eles "não podem ser deduzidos diretamente do texto original":
- **Quando escrever um Overlay**: quando for preciso injetar uma leitura esperada na pequena tela Super Segment à esquerda (`screenPreview`), oferecer uma comparação sonora de ritmo/Swing (`demos`), complementar teoria musical ou terminologia para iniciantes (`theoryNote`), conectar uma condição de aprovação no aparelho real via USB (`verify`) ou, em poucas frases, corrigir a expansão de um intervalo (`controlsOverride`, por exemplo, reduzir "pressione um dos pads de 1–9" (「按 1–9 中的一枚打击垫」) a um destaque padrão de `PAD_6`).
- **Degradação padrão**: para capítulos sem `ChapterOverlay` configurado, o Stage 4 simplesmente repassa a saída dos Stages 1–3, sem gerar erro de ausência e sem afetar a leitura nem o destaque de teclas.
- **Regra de vínculo reverso (painel esquerdo → tutorial direito)**: mantém um `CONTROL_TO_CHAPTER_MAP` estático (que mapeia `HardwareControlId` para o `chapterId` oficial correspondente). Com a opção "Clique numa tecla à esquerda para ver o capítulo" (「点左侧按键查章节」) ativada, tocar em qualquer controle à esquerda troca diretamente o documento à direita.

---

## 3. Contratos de dados centrais e estáveis

Os contratos a seguir são compartilhados entre `packages/hardware` e `apps/studio/src/domain/learn/` e formam a única fronteira de interface entre o compilador, o store de estado e o painel de hardware:

```ts
export type HardwareControlId =
  | "OUTPUT" | "INPUT" | "SYNC" | "MIDI" | "USB"
  | "VOLUME" | "SOUND" | "MAIN" | "TEMPO" | "KNOB_X" | "KNOB_Y"
  | "KEYS" | "FADER" | "FADER_SLIDER" | "SHIFT"
  | "GROUP_A" | "GROUP_B" | "GROUP_C" | "GROUP_D"
  | "SAMPLE" | "TIMING" | "FX" | "ERASE" | "MINUS" | "PLUS" | "RECORD" | "PLAY"
  | "PAD_DOT" | "PAD_0" | "PAD_ENTER"
  | "PAD_1" | "PAD_2" | "PAD_3" | "PAD_4" | "PAD_5" | "PAD_6" | "PAD_7" | "PAD_8" | "PAD_9";

export type ControlActionIntent = "press" | "hold" | "turn" | "slide" | "verified";

export interface ControlHighlight {
  id: HardwareControlId;
  intent: ControlActionIntent;
  label?: string;
}

export type PageArchetype = "hub" | "step-flow" | "table-ref" | "topic-cards" | "simple-note";

export interface ScreenPreviewOverlay {
  digits: string; // ex.: "P.06" | "014" | "1.1.1" | "LN.1" | "C-b" | "Cmt"
  activeMode?: "main" | "tempo" | "sound" | "fx" | "keys" | null;
  caption: string;
}

export interface AudioDemoSpec {
  id: string;
  label: string;
  bpm: number;
  swing?: number; // 50..75
  /** Reaproveita o texto de notação existente, tocado via BrowserSynth / StudioTransport, acendendo os pads à esquerda em sincronia */
  notationText: string;
}

export type VerificationRule =
  | { kind: "manual" }
  | { kind: "device_project"; min: number; max: number }
  | { kind: "device_group"; group: "A" | "B" | "C" | "D" }
  | { kind: "device_pad_selection"; pad: string }
  | { kind: "device_pad_sound_changed"; pad: string }
  | { kind: "device_pad_hit"; pad?: string; count: number; minVelocitySpread?: number }
  | { kind: "device_transport_bpm"; min: number; max: number; requirePlaying?: boolean }
  | { kind: "virtual_control_action"; controls: HardwareControlId[] };

export interface StepOverlay {
  /** Corresponde à âncora de título `## <stepNumber>.` ou ao número da seção no Markdown oficial */
  stepAnchor: string;
  controlsOverride?: ControlHighlight[];
  screenPreview?: ScreenPreviewOverlay;
  theoryNote?: { title: string; body: string };
  demos?: AudioDemoSpec[];
  verify?: VerificationRule;
}

export interface ChapterOverlay {
  chapterId: string;
  steps?: StepOverlay[];
}

export interface TutorialSection {
  id: string;
  anchor: string;
  stepNumber: number | null;
  heading: string;
  rawMarkdown: string;
  controls: ControlHighlight[];
  screenPreview?: ScreenPreviewOverlay;
  theoryNote?: { title: string; body: string };
  demos?: AudioDemoSpec[];
  verify?: VerificationRule;
}

export interface TutorialDocument {
  id: string;
  archetype: PageArchetype;
  title: string;
  docPath: string;
  sourceUrl: string;
  introMarkdown: string;
  sections: TutorialSection[];
  children: GuideCatalogEntry[];
}

/** Ponto de entrada único de compilação de documentos: combina os Stages 1–4 em um TutorialDocument padrão */
export function compileTutorialDocument(
  rawMarkdown: string,
  entry: GuideCatalogEntry,
  children: GuideCatalogEntry[],
  overlay?: ChapterOverlay,
): TutorialDocument;
```

---

## 4. Fronteira de protocolo do EP-133 real e estratégia de verificação

Com base nos arquivos já existentes no repositório, [`types.ts`](../../../apps/studio/src/api/types.ts), [`pads-store.ts`](../../../apps/studio/src/stores/pads-store.ts) e [`device-store.ts`](../../../apps/studio/src/stores/device-store.ts), existe uma fronteira clara entre o estado que a aplicação web consegue perceber diretamente via Web MIDI / SysEx e as ações que o hardware não reporta:

| Categoria | Comportamento específico do hardware | Estado / origem do evento na camada de protocolo | Estratégia de verificação e interação do tutorial |
| :--- | :--- | :--- | :--- |
| **Percebido diretamente** | Trocar o projeto atual (P1–P9) | `project` do `usePadsStore`, o evento `project` e `openProject()` | No passo 1 de 7.1 / 7.2, mostra o projeto atual em tempo real; permite trocar com um clique para o projeto vazio `P.06` ou aprova automaticamente ao detectar a entrada em `6–9` |
| **Percebido diretamente** | Selecionar um grupo (A–D) ou tocar em um pad | O evento `device_pad_selection` no `realtimeBus` | Escuta os campos `group` e `pad` e marca em tempo real os passos correspondentes de seleção de grupo/pad |
| **Percebido diretamente** | Atribuir ou trocar o sample de um pad | O evento `device_pad_metadata` e o snapshot do comando `pads` | **Verificação indireta pelo estado resultante**: aprova quando o slot `sound` do Pad alvo muda e exibe o nome/número atual |
| **Percebido diretamente** | Bater nos pads e intensidade de execução (velocity) | `device_note` no `realtimeBus` (incluindo `note` e `velocity`) | Usado para aprovar automaticamente "bata 4 vezes no bumbo" e "12.1 teste de sensibilidade à velocity (compara a diferença de `velocity` entre batidas leves e fortes)" |
| **Percebido diretamente** | Reprodução do transporte e ajuste de BPM | `deviceTransport` do `useDeviceStore` (`playing`, `bpm`) | Usado para verificar passos que ajustam a faixa de andamento ou iniciam a reprodução |
| **Percebido diretamente** | Áudio ao vivo e percepção do filtro | Monitoramento da entrada USB Audio no `LiveStripBar` | Em capítulos como `11 效果器`, sugere ativar o monitoramento USB na barra lateral e acompanhar as mudanças do filtro no espectro |
| **Não reportado** | Pressionar teclas de função como `SHIFT`, `SOUND`, `MAIN`, `TIMING`, `FX`, `RECORD`, `COMMIT` | O hardware EP-133 não envia eventos de pressionamento de teclas modificadoras ou de modo via USB MIDI / SysEx | Não detecta o pressionamento em si; em vez disso, **detecta o estado resultante posterior**, ou aprova por um clique no painel virtual à esquerda + o botão manual "Já concluí" (「我已完成」) |
| **Não reportado** | Gravar notas por passo no aparelho, trocar o comprimento `LN.1`, fazer commit de uma Scene | O aparelho não envia em streaming para o computador as mudanças internas de notas do Pattern no momento da gravação/commit | Mantém a aprovação por prática no painel virtual à esquerda e também permite marcar manualmente, com um clique, o próximo passo depois de operar o aparelho real |

---

## 5. Fronteiras dos módulos de código e superfície de impacto

| Caminho do módulo | Status atual | Implementação alvo | Fronteira de isolamento e compatibilidade |
| :--- | :--- | :--- | :--- |
| [`apps/studio/vite.config.ts`](../../../apps/studio/vite.config.ts) | Concluído (camada de dados pura, zero acoplamento com UI) | Monta o middleware de proxy somente leitura do guia local `/__local-guide/` para dev/preview (`catalog.json` / `doc` / `assets`) | Com proteção contra path traversal; não entra no pacote do build de produção |
| [`apps/studio/src/domain/learn/types.ts`](../../../apps/studio/src/domain/learn/types.ts) & [`guide-client.ts`](../../../apps/studio/src/domain/learn/guide-client.ts) | Concluído (camada de dados pura, zero acoplamento com UI) | Define os tipos dos contratos centrais; oferece validação do catálogo local, reescrita das URLs relativas de imagens e busca assíncrona do manifesto/corpo | Contratos TypeScript puros e wrappers de fetch |
| [`apps/studio/src/domain/learn/control-registry.ts`](../../../apps/studio/src/domain/learn/control-registry.ts) | Concluído (camada de dados pura, zero acoplamento com UI) | Mantém a tabela de aliases em chinês/inglês dos 40 controles físicos, o dicionário de intenção por verbo anterior e o mapa de busca reversa de capítulo `CONTROL_TO_CHAPTER_MAP` | Dados puros e funções de consulta, sem dependências de React / DOM |
| [`apps/studio/src/domain/learn/compiler.ts`](../../../apps/studio/src/domain/learn/compiler.ts) | Concluído (camada de dados pura, zero acoplamento com UI) | Implementa `compileTutorialDocument` (divisão da IR no Stage 1 + classificação nos cinco arquétipos no Stage 2 + extração de destaques de controles no Stage 3 + merge do Overlay no Stage 4) | Aprovado em testes unitários com a biblioteca real completa de 89 documentos e na validação de 1.040 referências a imagens |
| [`apps/studio/src/domain/learn/chapter-overlays.ts`](../../../apps/studio/src/domain/learn/chapter-overlays.ts) | Concluído para `7.1` / `7.2` e capítulos `8–12` | Guarda os `ChapterOverlay` esparsos dos capítulos mais acessados (leituras da tela, teoria musical para iniciantes, demonstrações auditivas A/B, regras de `Verify`) | Apenas montagem declarativa de dados; todas as demonstrações são validadas por `parsePatternNotation` |
| [`apps/studio/src/domain/learn/builtin-curriculum.ts`](../../../apps/studio/src/domain/learn/builtin-curriculum.ts) | Concluído (curso bilíngue original do P4) | Fornece, para deploys públicos/Vercel, o curso interativo original de 15 aulas em chinês e inglês (cobrindo os 5 arquétipos, os 40 controles físicos e a tabela MIDI de 48 teclas) | Escrito do zero; nenhuma referência aos textos e imagens oficiais locais em `docs/.local/` |
| [`apps/studio/src/domain/learn/verify-engine.ts`](../../../apps/studio/src/domain/learn/verify-engine.ts) | Concluído (camada de dados pura, zero acoplamento com UI) | Fornece um avaliador de verificação headless e pontos de inscrição em `realtimeBus` / `usePadsStore` / `useDeviceStore` | Só se inscreve nos eventos quando a view `learn` está ativa e há passos aguardando verificação |
| [`apps/studio/src/stores/learn-store.ts`](../../../apps/studio/src/stores/learn-store.ts) | Concluído (camada de dados pura, zero acoplamento com UI) | Concentra a seleção de capítulo, o modo de visualização (passo único/página inteira), `activeHighlights`, `screenPreview`, a chave da busca reversa de capítulo e o registro de passos concluídos (persistido em `localStorage`) | Desacoplado de `editor-store` e `song-store`, sem dependência de React |
| `packages/ui/src/` (`KeycapBadge` / `ComboDiagram` / `CoachRing`) | Reutilizado (fornecido pelo `@ep133/ui`) | As primitivas de tutorial e variantes fechadas do `@ep133/ui` são construídas de forma centralizada pela reformulação de UI do site inteiro | Expostas pelo `@ep133/ui`; é proibido escrever estilos paralelos à mão em `apps/studio` |
| [`packages/hardware/src/ep133-unit.tsx`](../../../packages/hardware/src/ep133-unit.tsx) | Concluído (P1) | Adiciona as props opcionais `tutorialHighlights` (moldura de destaque `motion` sem brilho), `reverseLookupActive` e `onTutorialControlClick` | Quando nenhuma prop de tutorial é passada, o visual e a interação da view `beat` permanecem inalterados |
| [`packages/hardware/src/ep133-screen.tsx`](../../../packages/hardware/src/ep133-screen.tsx) | Concluído (P1) | Adiciona a exibição sobreposta opcional `previewOverlay` (usando a cor areia quente aprovada `--color-te-screen-sand` `#dda574`) e o marcador `PREVIEW` | Ao sair da prévia, volta imediatamente a exibir o `setDisplay` original e o estado do modo em tempo real |
| [`apps/studio/src/components/beat/Ep133Unit.tsx`](../../../apps/studio/src/components/beat/Ep133Unit.tsx) | Concluído (P1) | Na view `learn`, repassa os destaques, a prévia e os callbacks de busca reversa de capítulo do `useLearnStore`, e intercepta as teclas de troca de página que fariam sair da view | Isolado por props opcionais ou pela view; não afeta o desempenho do `beat` |
| [`apps/studio/src/components/learn/`](../../../apps/studio/src/components/learn/TutorialWorkbench.tsx) | Concluído (P0–P4) | Implementa `LearnHardwareUnit`, `LearnHardwareStatusBar`, `TutorialWorkbench`, `TutorialArchetypeRenderer` e `GuideMarkdownView` (todos baseados no `@ep133/ui` e em linhas finas `flush`) | Localmente, monta automaticamente o espelho oficial `/__local-guide/` (o catálogo pode alternar para Built-in); na web pública, entra automaticamente no curso embutido original |

---

## 6. Marcos de evolução (P0–P4) e detalhes ainda não fixados

### 6.1 Marcos por fase

> **Pré-requisito de implementação**: depois de concluídas as Phases 0–3 do [STUDIO_UI_REDESIGN_PLAN.md](./STUDIO_UI_REDESIGN_PLAN.md) (atualização do `tokens.css` e das primitivas do `@ep133/ui`, novo shell e reformulação da bancada principal), implemente este módulo seguindo as fases P0–P4 abaixo, garantindo que toda a interface seja construída diretamente sobre as primitivas de componentes unificadas e a disciplina de estilos.

| Fase | Escopo central de entrega | Critérios de aceite |
| :--- | :--- | :--- |
| **P0: esqueleto da tela dividida e proxy local somente leitura do espelho (concluído)** | Conectar a view `learn` na barra lateral esquerda, a divisão 50/50 do `ViewLayout`, o proxy local `/__local-guide/` do Vite, o `GuideMarkdownView` e o card de fallback | `typecheck`, `biome check`, `vitest run` e `vite build` passam todos; `docs/.local/` não é modificado; as verificações estáticas anti-drift passam |
| **P1: compilador de regras + apresentação dos 5 arquétipos + destaque bidirecional (concluído)** | Implementar `control-registry.ts`, `compiler.ts` e `learn-store.ts`; reutilizar o `@ep133/ui` para apresentar os 5 arquétipos de página e conectar a moldura de orientação sem brilho ao `Ep133HardwareUnit` e a sobreposição `PREVIEW` ao `Ep133Screen` | Testes unitários confirmam que os 89 documentos da biblioteca são classificados nos 5 arquétipos sem deixar nenhum de fora e que a extração de controles é precisa; os 89 documentos têm vínculo com o painel esquerdo e busca reversa de capítulo; nenhuma regressão na view `beat` |
| **P2: reforço esparso de `7.1` / `7.2` + demonstrações auditivas (concluído)** | Adicionar `ChapterOverlay` para `7.1` (16 passos) e `7.2` (19 passos) (leituras esperadas da tela, aulas de reforço de arranjo recolhíveis, demonstrações comparativas no `BrowserSynth` de four-on-the-floor/contratempo/duração das notas/Swing) | Sem aparelho real, é possível percorrer o fluxo completo de `7.1` / `7.2` no painel virtual à esquerda, e os pads correspondentes piscam em sincronia ao ouvir as demonstrações |
| **P3: barra de status do aparelho real via USB + `VerifyEngine` (concluído)** | Conectar o `verify-engine.ts` com inscrição em `realtimeBus` / `usePadsStore` / `useDeviceStore`; exibir no topo do tutorial uma barra de status com o projeto atual, o grupo e os sons carregados no aparelho real | Com o EP-133 conectado, é possível trocar com um clique para o projeto vazio `P.06`; selecionar grupo, trocar sample ou bater nos pads no aparelho real marca os passos em tempo real |
| **P4: expansão dos capítulos mais acessados + curso original para iniciantes na versão pública (concluído)** | Adicionar `ChapterOverlay` para os capítulos 8–12 (`KEYS`, fatiamento de samples, FX/fader, dinâmica de velocity) e destaque por clique na tabela de combinações de teclas do `14.1`; adicionar o `builtin-curriculum.ts`, um curso original completo de 15 aulas em chinês e inglês | Os capítulos 7–12 têm todos prévia, demonstração e verificação; na web pública sem `/__local-guide/`, o tutorial interativo completo roda sem interrupções |

### 6.2 Detalhes não fixados na camada de arquitetura

Os detalhes de refinamento de interação e de texto a seguir podem ser ajustados com flexibilidade na implementação de cada fase e não são definidos de antemão no documento de arquitetura:

- As curvas de animação específicas do destaque de keycaps, a posição dos badges e os ajustes finos da paleta;
- O tamanho do texto de cada bloco recolhível de aula de reforço, a forma de incluir imagens e se haverá ou não um mini diagrama de 16 passos;
- A quantidade exata de presets de demonstração de áudio, os valores padrão de BPM e os detalhes de atribuição de sons;
- A granularidade de salvamento e a estrutura de número de versão do progresso de aprendizado no `localStorage`.
