# 02 · Especificação 1:1 dos componentes do hardware EP-133 K.O. II e da máquina de estados do hardware

> **Documento do upstream.** Tradução de um documento escrito para o [EP-133 Studio](https://github.com/Loosand/EP133-studio), de Loosand, mantida aqui como registro do design dele. Descreve os planos do upstream, não os deste fork, e alguns caminhos e links citados (como `apps/site` e o workflow de deploy na Vercel) não existem mais neste repositório.

> [中文](../../../architecture/design-polish/02-EP133-HARDWARE-1TO1-SPEC.md) | [English](../../../en/architecture/design-polish/02-EP133-HARDWARE-1TO1-SPEC.md) | **Português (Brasil)**

- Plano geral de referência: [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](../DESIGN_POLISH_AND_UI_ARCHITECTURE.md)
- Fase correspondente: **Phase 0 (unificação em fonte única) + Phase 1 (lapidação 1:1 e máquina de estados do OS 2.5)**
- Referência visual e de operação: `.local/ko2-reference/hardware-photos/front-top-view-lit.jpg`, `xy-knobs-and-lit-lcd.jpg`, `pads-top-closeup.png`, `manual-and-specs/controls-and-workflow.md`, `manual-and-specs/lcd-states.md`

---

## 1. Arquitetura de fonte única da verdade `@ep133/hardware`

Eliminar a divisão entre `apps/studio/src/components/beat/Ep133Unit.tsx` (1.145 linhas) e `apps/site/src/components/HeroEp133Unit.tsx` (1.079 linhas). Toda a aparência do aparelho real, a interação física e a lógica do display de segmentos ficam concentradas em `packages/hardware/src/`:

```text
packages/hardware/src/
├── index.ts                  # exportação unificada: Ep133Unit, Ep133Screen, tipos e constantes
├── ep133-unit.tsx            # montagem da unidade completa (contêiner proporcional + mapeamento de teclado + despacho de combinações)
├── ep133-top-bar.tsx         # placa superior de 6 conectores + chave de energia laranja no canto superior direito + grade de alto-falante 12×12
├── ep133-screen.tsx          # LCD de segmentos com aspecto de vidro (66 camadas de ícones + 7 segmentos de 3 dígitos + medidores VU/XY)
├── ep133-screen-data.ts      # caminhos das camadas SVG oficiais 890×251 (SCREEN_LAYERS)
├── ep133-knob.tsx            # knobs 3D escalonados (VOLUME / X / Y), arraste com ponteiro e ajuste fino com Shift
├── ep133-fader.tsx           # fader rebaixado à esquerda (modulação de 12 parâmetros + ajuste fino com Shift + reset com duplo clique)
├── ep133-keycap.tsx          # teclas físicas e pads 4×3 (base rebaixada + indicadores LED + sensação de pressão com motion)
└── ep133.css                 # regras residuais mínimas (só casos especiais dos segmentos SVG; o resto é 100% Tailwind v4)
```

### 1.1 Contrato de componente controlado (compartilhado entre Studio e Site)

`Ep133Unit` adota uma interface controlada/semicontrolada baseada em **injeção de estado + callbacks de ação**, sem acoplamento direto ao Zustand nem às stores de negócio de `apps/studio`:

- **`apps/studio`**: um adaptador de contêiner fino (`apps/studio/src/components/beat/StudioEp133Unit.tsx`) liga `studio-store`, `editor-store`, `device-store`, `pads-store` e `realtimeBus` ao `<Ep133Unit />`.
- **`apps/site`**: a página inicial do site, `LandingPage.tsx`, importa `<Ep133Unit />` diretamente e liga um estado de demonstração leve, **e `HeroEp133Unit.tsx` e `apps/site/src/styles/ep133.css` são removidos por completo**.

```ts
export type Ep133Mode =
  | "main"
  | "sound"
  | "tempo"
  | "keys"
  | "fader"
  | "sample"
  | "timing"
  | "fx"
  | "erase"
  | "system";

export type FaderTargetId =
  | "LEVEL" | "PITCH" | "TIME"
  | "LPF"   | "HPF"   | "FX"
  | "ATK"   | "REL"   | "PAN"
  | "TUNE"  | "VEL"   | "MOD";

export interface Ep133UnitProps {
  /** estado do hardware em tempo real */
  activeGroup: GroupId;
  activePad: PadKey | null;
  mode: Ep133Mode;
  shiftHeld: boolean;
  playing: boolean;
  recording: boolean;
  loop: boolean;
  keysActive: boolean;
  faderActive: boolean;
  faderTarget: FaderTargetId;
  faderValue: number;        // 0..100
  volumeValue: number;       // 0..100
  knobX: number;             // 0..100 (mapeado por modo para GAIN/BPM/GRID/CUTOFF etc.)
  knobY: number;             // 0..100 (mapeado por modo para METRONOME/SWING/FX etc.)
  bpm: number;
  swing: number;
  grid: string;
  connected: boolean;
  browserSound: boolean;
  padLabels?: Partial<Record<`${GroupId}:${PadKey}`, string>>;
  padSlotIds?: Partial<Record<`${GroupId}:${PadKey}`, number>>;
  activePadKeys?: ReadonlySet<PadKey>;
  keyboardEnabled?: boolean;
  showKeyboardHints?: boolean;
  /** callbacks de ação */
  onPadDown?: (pad: PadKey, modifiers: { shift: boolean }) => void;
  onPadUp?: (pad: PadKey) => void;
  onGroupSelect?: (group: GroupId, modifiers: { shift: boolean }) => void;
  onModeButton?: (button: "main" | "sound" | "tempo" | "keys" | "fader" | "sample" | "timing" | "fx" | "erase") => void;
  onShiftChange?: (held: boolean) => void;
  onTransport?: (action: "play" | "record" | "minus" | "plus") => void;
  onKnobChange?: (which: "volume" | "x" | "y", value: number, fine: boolean) => void;
  onFaderChange?: (value: number, fine: boolean) => void;
  onTapTempo?: () => void;
  screenRef?: React.Ref<Ep133ScreenHandle>;
}
```

---

## 2. Reprodução 1:1 de dimensões físicas, materiais e detalhes (tomando como referência as fotos oficiais em 4K)

Distribuir as zonas verticais seguindo à risca a especificação física oficial **`240 × 176 × 16 mm`** (`aspect-[176/240]` ≈ `0.7333`), sem achatamento nem distorção.

### 2.1 Estrutura do corpo em quatro seções

| Zona | Proporção da altura | Reprodução de material e cor | Serigrafia e detalhes principais |
| :--- | :---: | :--- | :--- |
| **1. Faixa superior de conectores (Top I/O Strip)** | ~5% | Base embutida com seis blocos de cor independentes + chave física de energia laranja saliente no canto superior direito (`w-3 h-1.5 bg-te-orange rounded-t-xs`) | Da esquerda para a direita: `OUTPUT` (branco quente), `INPUT` (laranja TE `#F05A24`), `SYNC` (cinza-escuro com marcações de conector `I` `O`), `MIDI` (cinza-escuro com marcações de conector `I` `O`), `USB` (cinza médio), `POWER` (cinza quente) |
| **2. Painel superior e alto-falante (Upper Faceplate)** | ~19% | Plástico fosco branco quente à esquerda (`#E4E3DF`), câmara acústica quadrada levemente rebaixada à direita | Superior esquerdo: logotipo geométrico vazado de linha dupla `K.O. II` + texto japonês laranja `サンプラー`; inferior esquerdo: `128 MB SAMPLER COMPOSER` em baixo-relevo raso; à direita: **matriz de 12 × 12 furos circulares** (cada furo com gradiente escuro de cavidade e sombra interna na borda superior) |
| **3. LCD de segmentos com efeito de vidro (Glass Screen)** | ~18% | Vidro espelhado preto puro e profundo (`#050506`), moldura chanfrada muito fina | Adicionar uma camada sutil de reflexo de vidro na diagonal, do canto superior direito ao inferior esquerdo; segmentos apagados mantêm uma textura de cristal líquido gravada e escura com `opacity-[0.07]`; manter uma barra de status discreta no canto inferior esquerdo (por exemplo, nome do pad / número do som / dicas de atalho) |
| **4. Deck de controles inferior (Control Deck)** | ~58% | **Painel cinza médio jateado (`#A8AAA9` + textura de ruído radial extremamente fina)**, criando um contraste de camadas nítido, fiel ao aparelho real, com as teclas cinza-claro / grafite | Linhas de serigrafia alinhadas com precisão: `VOLUME`, a linha que atravessa `BPM — METRONOME`, a linha laranja `GAIN` em torno do knob X, a linha cinza fina `SWING` em torno do knob Y, e os 12 pontos de parâmetro com rótulos acima da matriz de pads |

### 2.2 Regras de lapidação para os três tipos de controle físico

#### A. Knobs 3D escalonados (`Ep133Knob`: `VOLUME` branco / `X` laranja / `Y` preto)
Conforme `xy-knobs-and-lit-lcd.jpg`, os knobs do aparelho real não são discos planos, e sim uma **estrutura escalonada de três níveis**:
1. **Disco de flange na base**: `VOLUME` em branco quente (`#ECEAE4`), `X` em laranja vivo (`#F05A24`), `Y` em preto brilhante (`#1E1E20`), com sombra física projetada para baixo e para a direita.
2. **Coluna intermediária cinza-claro**: um eixo cilíndrico curto e centralizado (`bg-gradient-to-b from-[#d8d8d6] to-[#9b9c9e]`) que transmite o volume do eixo.
3. **Tampa superior e marcador**: tampa na cor correspondente + anel de brilho na borda + linha indicadora que gira (valor `0..100` mapeado para uma rotação de `-135° .. +135°`).
4. **Gestos de interação**: arraste vertical com Pointer Capture para ajustar; segurar `Shift` ativa o **ajuste fino de precisão de 0.1x**; suporta roda do mouse e duplo clique para resetar; abaixo dos flanges ficam pequenos rótulos serigrafados quadrados `X` (branco sobre laranja) e `Y` (branco sobre preto), respectivamente.

#### B. Fader em canaleta (`Ep133Fader`)
Conforme `fader-closeup.png`:
1. **Canaleta profunda**: fenda preta vertical e estreita (`w-1.5`) com sombras chanfradas nas duas laterais; marcas horizontais de calibração precisas em branco/cinza-escuro desenhadas à esquerda e à direita do ponto médio da canaleta.
2. **Cursor sólido do fader**: núcleo cilíndrico cinza metálico + cursor horizontal antiderrapante + sombra projetada; ao arrastar, o valor `0..100` e o ícone de quatro níveis `FADER VALUE` à esquerda do LCD são atualizados em tempo real; segurar `Shift` ativa o ajuste fino.

#### C. Teclas em poço e teclas de função dupla (`Ep133Keycap` & `Ep133Pad`)
Conforme `keycap-exploded-view.webp` e `pads-top-closeup.png`:
1. **Poços das teclas**: cada tecla fica em um poço quadrado um nível mais fundo que o painel, mostrando uma sombra de parede de `1.5px` nos quatro lados; ao ser pressionada, ela de fato "afunda no poço" via `motion.button` (`y: 1.5, scale: 0.985`).
2. **Sete teclas de função com serigrafia em duas camadas** (tecla física saliente em cima, plaqueta serigrafada rente embaixo):
   - `SOUND` / `EDIT` (tecla preta + plaqueta branca)
   - `MAIN` / `COMMIT` (tecla preta + **plaqueta laranja**)
   - `TEMPO` / `LOOP` (tecla preta + plaqueta cinza)
   - `SAMPLE` / `CHOP` (**tecla laranja** + plaqueta branca)
   - `TIMING` / `CORRECT` (tecla preta + plaqueta branca)
   - `FX` / `OUTPUT` (tecla preta + plaqueta branca)
   - `ERASE` / `SYSTEM` (tecla branco-clara + plaqueta cinza)
3. **Pads 4 × 3 e LEDs acima das teclas de grupo**:
   - As teclas cinza-claro `A` / `B` / `C` / `D` têm à direita/acima um ponto de LED SMD vermelho realista (aceso fixo no grupo atual, pulsando ao tocar/disparar, sem depender de `@keyframes` em CSS).
   - Acima dos pads grafite `7 8 9`, `4 5 6`, `1 2 3`, `. 0 ENTER` estão impressos, em ordem, os 12 pontos oficiais de parâmetro do `FADER` (`LPF`, `HPF` e `VEL` são pontos laranja, os demais cinza-escuro) com os nomes dos parâmetros:
     - Linha superior: `LEVEL` · `PITCH` · `TIME`
     - Segunda linha: `LPF` · `HPF` · `→FX`
     - Terceira linha: `ATK` · `REL` · `PAN`
     - Linha inferior: `TUNE` · `VEL` · `MOD`
   - `RECORD` é uma tecla destacada em laranja TE e `PLAY` uma tecla cinza-escuro; cada uma tem acima seu próprio ponto de LED de status laranja/vermelho.

---

## 3. Máquina de estados de operação do hardware OS 2.5 e integração com o display de segmentos

Com base em `.local/ko2-reference/manual-and-specs/controls-and-workflow.md` e `lcd-states.md`, completar os seguintes ciclos centrais de interação do aparelho real:

### 3.1 Ampliar as constantes hoje truncadas/simplificadas para os conjuntos oficiais completos
- **Os 12 parâmetros do fader**: ampliar o `FADER_TARGETS` do `Ep133Unit.tsx` atual, que tem só 5 itens, para os 12 oficiais (correspondentes à serigrafia dos pads `7, 8, 9, 4, 5, 6, 1, 2, 3, ., 0, ENTER`: `LEVEL / PITCH / TIME / LPF / HPF / →FX / ATK / REL / PAN / TUNE / VEL / MOD`).
- **As 8 divisões do timing grid**: suportar a alternância cíclica e a exibição das grades de passo `1/1`, `1/2`, `1/4`, `1/8`, `1/8T`, `1/16`, `1/16T`, `1/32`.

### 3.2 Tabela de estados dos modos principais e combinações de teclas

| Ação / combinação de teclas | Modo e comportamento | Leitura central do display de segmentos | Ícones acesos (`Ep133Screen`) |
| :--- | :--- | :--- | :--- |
| **`MAIN`** | Volta à página principal; `-/+` troca de passo/pattern | `compasso.tempo.passo` (por exemplo, `1.1.1`) ou o número do pattern em espera | `modeMain` + `groupA..D` + `barBadge` |
| **`SHIFT + MAIN` (`COMMIT`)** | Grava a combinação de cena atual na próxima scene e exibe um aviso | Mostra brevemente `CMT` → volta à exibição do compasso | `modeMain` + feedback piscante de `copy/commit` |
| **`TEMPO`** (toques repetidos para Tap) | Entra na página de andamento; toques repetidos calculam o Tap Tempo; X ajusta o BPM (60–180), Y ajusta o volume do metrônomo | BPM de 3 dígitos (por exemplo, `124`, `93`) | `modeTempo` + `bpmBadge` + `dialX` + `dialY` + `metronomeIcon` |
| **`SHIFT + TEMPO` (`LOOP`)** | Liga/desliga o loop | Mostra brevemente `LOP` / `OFF` | `loopIcon` + `modeTempo` |
| **`SOUND`** | Navega pelo som e pelo slot do pad atual; `-/+` troca de slot, X ajusta o nível, Y ajusta o pitch | Número do slot `001`–`999` | `modeSound` + `groupA..D` + `dialX` + `dialY` |
| **`KEYS`** | Alterna o modo de teclado de escala com 12 teclas; `KEYS + -/+` muda a oitava | Mostra brevemente a oitava (por exemplo, `OC3`) ou o nome da nota | `keysIcon` + `barBadge` |
| **`FADER` + Pad** | Segure `FADER` e toque em qualquer pad (um dos 12) para trocar o parâmetro alvo do fader; arraste o fader para ajustar o parâmetro atual | Mostra o código de 3 letras do parâmetro (`LVL` / `PTC` / `TIM` / `LPF` / `HPF` / `FXS` / `ATK` / `REL` / `PAN` / `TUN` / `VEL` / `MOD`) e depois `000`–`100` | `faderIcon` + LED do pad correspondente em destaque + gráfico de fader em quatro níveis |
| **`TIMING`** | X troca a resolução do grid, Y ajusta o swing (0–100%); `-/+` alterna entre tempo quantizado/livre | Mostra o grid ou a porcentagem de swing (por exemplo, `68`) | `swingIcon` + `barBadge` |
| **`FX`** | Entra na página de efeitos; `-/+` troca o tipo de efeito (Delay/Reverb/Distortion/Chorus/Filter/Comp); segurar `FX + Pad` dispara uma prévia de punch-in | Mostra o número/intensidade do FX | `fxIcon` + barras animadas de FX nas duas laterais |
| **`SHIFT + ERASE` (`SYSTEM`)** | Abre/destaca o contexto de configurações do sistema do dispositivo (salta para o painel de sistema do Device ou o coloca em foco, em sincronia) | `SYS` | `modeSystem` |
| **`RECORD` / `PLAY`** | Arma/grava/inicia e para a reprodução, sincronizado em tempo real nos dois sentidos com o `TransportControls` da bancada | Posição de transporte ao vivo `Bar.Beat.Step` | `recIcon` (armado/gravando) + `playIcon` + barras de VU ao vivo em 4 cores |
