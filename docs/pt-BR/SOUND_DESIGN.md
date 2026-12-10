# Sound design

> [English](../en/SOUND_DESIGN.md) | [简体中文](../zh-CN/SOUND_DESIGN.md) | **Português (Brasil)**

O koko.133studio tem um pequeno sintetizador e sampler feitos para o EP-133. Os designs são JSON. O
mesmo engine os renderiza para o seu AI Agent (via MCP), para o Sound Designer da bancada
e para o upload, então o que você ouve no navegador é o que vai para o aparelho.

Todo som é renderizado na taxa nativa do aparelho (46.875 Hz, 16-bit) e normalizado.
O upload define a nota raiz, o loop e o play mode do sample para você.

## Um design

```json
{
  "name": "dusty keys",
  "length": 2.0,
  "stereo": false,
  "layers": [
    {"engine": "fm", "pitch": 261.63, "level": 0.8,
     "params": {"ratio": 1, "mod_ratio": 1, "index": 2.2, "index_decay": 600},
     "amp": {"attack": 2, "decay": 1500, "sustain": 0.3, "release": 300},
     "filter": {"type": "lowpass", "cutoff": 6000, "end": 2500, "time": 800},
     "lfos": [{"target": "pitch", "shape": "sine", "rate": 5, "depth": 0.01, "fade": 400}]}
  ],
  "effects": [{"type": "chorus", "mix": 0.3}, {"type": "lofi", "bits": 12, "mix": 0.5}],
  "instrument": {"playmode": "key", "root": "auto", "loop": "auto", "release": 160}
}
```

Deixe qualquer coisa de fora e ela assume o valor padrão. `design_sound` devolve o design completo
com todos os padrões preenchidos, e `sound_design_schema` lista cada configuração com a sua
faixa e unidade. Um erro aponta o lugar exato, ex.: `layers[0].amp.decay must be
1–10000 ms`.

## Camadas: até 6, mixadas juntas

Cada camada é uma fonte sonora com a sua própria altura, envelopes, filtro e LFOs:

| Engine | Para que serve | Configurações principais |
|--------|---------------|--------------|
| `analog` | baixos, leads, pads, corpo de kicks | `wave` (sine, triangle, saw, square, pulse), `voices` + `detune` para unísono, `sub` |
| `fm` | pianos elétricos, sinos, baixos metálicos | `ratio`, `mod_ratio`, `index` (brilho), `index_decay`, um segundo modulador |
| `pluck` | cordas dedilhadas, harpas, timbres tipo kalimba | `brightness`, `sustain`, `pick` |
| `modal` | objetos percutidos: marimba, vidro, sinos, madeira, membranas (tons, congas) | `material`, `decay`, `hardness`, `inharmonic` |
| `metal` | pratos, hats, cowbells (clusters de ondas quadradas estilo 808) | `cluster`, `tune` |
| `additive` | órgãos, coros, timbres de drawbar | níveis de harmônicos `h1`–`h16`, `decay_tilt` |
| `noise` | caixas, palmas, hats, shakers, risers, vinil | `colour` (white, pink, brown, blue, crackle), `bursts` + `spacing` para palmas |
| `sample` | uma gravação, um arquivo carregado, uma fatia ou um som do aparelho | `source`, `start`/`end`, `mode` (play ou granular), `reverse`, configurações de grão |

Toda camada também tem:

- `level`, `pan` (designs estéreo), `pitch` (Hz) e `delay` (ms, para flams e ataques em camadas)
- `amp`: `attack`, `hold`, `decay`, `sustain`, `release` (ms) e `curve` (0 linear … 1 seco)
- `pitch_env`: `amount` (semitons acima da altura em que começa) e `time`; é a queda do kick e o zap
- `filter`: `type` (lowpass, highpass, bandpass, notch), varrendo de `cutoff` até `end` ao longo de `time`, mais `resonance`
- `lfos` (até 3): `target` (pitch, cutoff, amp, pan), `shape`, `rate`, `depth` e `fade` (ms até atingir a profundidade total)

O `source` de uma camada `sample` é um id de fonte (veja `list_designs`), ou `slot:N` para usar o som
N do aparelho como salvo pelo backup mais recente. O seu `pitch` é relativo a C4 (261.63 Hz): 261.63
toca o sample como ele é, e 523.25 toca uma oitava acima.

## Efeitos: em ordem, até 10

`eq` (bandas grave, média e aguda) · `drive` (`tanh`, `fold`, `clip`, `tube`) · `lofi` (bits,
taxa, ruído) · `compressor` · `transient` (modelagem de ataque e sustain) · `chorus` ·
`delay` · `reverb` (tamanho, decay, damping, predelay) · `width` (quantidade de estéreo e delay
Haas). A maioria tem um `mix`.

## No aparelho: `instrument`

| Configuração | |
|---------|-|
| `playmode` | `oneshot` toca o sample inteiro. `key` e `legato` param quando o pad é solto, e podem sustentar em loop |
| `root` | `auto` detecta a altura e define a nota raiz mais a afinação fina, para que o pad toque afinado; `none` deixa C4; ou uma nota MIDI |
| `loop` | `auto` encontra um loop sem emenda na parte sustentada e aplica crossfade. Um one-shot vira `key`, já que só key e legato sustentam |
| `attack`, `release` | o envelope do próprio aparelho, 0–255 (loops de fábrica usam um release de cerca de 64–128) |
| `amplitude` | o nível do aparelho, 0–100 |
| `tempo` | `bpm` faz o aparelho esticar o sample para o tempo do projeto; defina `bpm` (60–180) e `bars` (0.25–4) |

## Explorando

- `vary_sound(design, amount, locks)`: variações. 0.1 é sutil, 0.3 é aparentado, 0.7 é
  selvagem. Locks são caminhos com pontos e `*`: `layers.*.amp` mantém todos os envelopes, `effects`
  mantém a cadeia, `layers.0` mantém a primeira camada inteira. Altura e nível mudam menos que
  as outras configurações, então as variações continuam afinadas e equilibradas. A duração só muda com
  `!length`.
- `morph_sounds(a, b, t)`: um ponto intermediário entre dois designs. Camadas correspondentes (mesma posição,
  mesmo engine) se misturam configuração por configuração; as outras fazem crossfade.
- A análise depois de cada render dá altura, LUFS, pico, brilho (centroide espectral),
  ataque, decay e os três sons mais parecidos no aparelho. Use-a para guiar, ex.:
  "brilho de 6 kHz é áspero para um kick; abaixe o clique".

## Receitas

- **Kick:** uma senoide analog em 45–55 Hz com queda de altura de 12–30 semitons ao longo de 30–60 ms,
  decay de 200–1100 ms (longo para 808s), mais um clique curto de ruído com highpass e um pouco de drive.
- **Snare:** um corpo em onda triangular em 180–220 Hz com uma pequena queda, mais white noise com bandpass
  em 2–4 kHz. `transient` dá estalo.
- **Clap:** ruído com `bursts` 3–4 e `spacing` 8–12 ms passando por um bandpass em cerca de 1,2 kHz,
  mais um reverb curto.
- **Hats:** ruído com highpass acima de 7 kHz com uma camada de prato `metal`; decay de 30–60 ms fechado,
  250–400 ms aberto.
- **Baixo que toca afinado nos pads:** qualquer fonte com altura definida com `root: auto` e
  `loop: auto`. A raiz detectada faz o aparelho transpô-la corretamente.
- **Pads e cordas:** saws desafinadas (`voices` 4–5), ataque lento, um lowpass, chorus e
  reverb, e `loop: auto`.
- **Textura a partir de uma gravação:** uma camada `sample` no modo `granular` com grão longo
  (150–300 ms), um pouco de `spray` e `grain_pitch`, depois reverb. Experimente em um som do aparelho
  (`slot:N`).
- **Lofi em qualquer coisa:** `lofi` com 10–12 bits em 16–22 kHz, `eq` com os agudos abaixados e uma
  camada `vinyl crackle` em nível baixo.

## Sampling

Na aba de sample do visualiser:

- **Grave** o áudio USB do EP-133.
- **Faça bounce** de um pattern: o koko.133studio o toca no aparelho uma vez enquanto a página grava, e o
  resultado é cortado exatamente nos seus compassos e começa no primeiro hit. Ele é enviado com tempo
  sync ligado.
- **Carregue** um arquivo.

As edições (trim, fades, reverse, normalizar, pitch, stretch, mono) são uma lista de passos, então o
original nunca muda. **Chop** corta nos hits detectados ou em fatias iguais, e as primeiras
12 fatias podem ir para 12 slots seguidos. Um AI Agent pode fazer o mesmo com `chop_source`.

## Kits

`make_kit(style)` cria doze sons na ordem dos pads do grupo A (`.` `0` ENTER `1`–`9`). Os
estilos são 808, 909, lofi, acoustic, industrial e glitch. `upload=True` coloca os sons em 12
slots vazios seguidos, em segundo plano. Depois, cada pad precisa ser atribuído no aparelho:
pressione SOUND, segure o pad e use − / + para chegar ao slot.
