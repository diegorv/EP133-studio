# EP-133 K.O. II: recursos, limites e referência MIDI

> [English](../en/DEVICE.md) | [简体中文](../zh-CN/DEVICE.md) | **Português (Brasil)**

Do que este projeto depende, de onde vem cada informação e o quanto temos certeza dela.

- **Hardware** = verificado em um EP-133 real (OS 2.5) via USB no macOS, outubro de 2026.
- **Oficial** = o [guia do EP-133](https://teenage.engineering/guides/ep-133) da Teenage Engineering
  ou a [página do produto](https://teenage.engineering/products/ep-133).
- **Comunidade** = engenharia reversa ou relatos em fóruns; não publicado pela TE.
- **Desconhecido** = as fontes divergem ou ninguém disse.

## Recursos em resumo

| Área | Fato | Fonte | O que o koko.133studio faz |
|------|------|--------|----------------|
| Conexão | Porta USB-C chamada `EP-133`, MIDI in e out | hardware | encontra automaticamente |
| Conexão | Também é um dispositivo de áudio USB class-compliant: 2 entradas / 2 saídas, 48 kHz no macOS | hardware | o módulo de som do visualiser escuta essa saída |
| Conexão | A identity request responde com fabricante `00 20 76`, dispositivo `33`; os bytes de versão são zero | hardware | não consegue ler a versão do OS por esse caminho |
| Conexão | Frames SysEx de metadados não solicitados (`F0 00 20 76 33 40 40 00 05 … F7`) anunciam mudanças de projeto ativo, grupo (A–D) e pad | hardware | espelha ao vivo na bancada a seleção de projeto, grupo e pad do hardware |
| Notas | 4 grupos × 12 pads = notas 36–83, grupos separados por 12 notas, ordem dos pads `.` `0` ENTER `1`–`9` | hardware | rótulos dos pads e nomes do kit mapeiam para essas notas |
| Notas | Recebe em todos os canais, envia no canal 1 | oficial; envio verificado | toca os pads no canal 1 por padrão |
| Notas | A velocity recebida é respeitada mesmo com pad velocity desligado | hardware | a dinâmica `x X o 1–9` não precisa de configuração |
| Notas | Toques nos pads saem com velocity fixa 100 enquanto pad velocity está desligado | hardware | mostrado ao vivo no visualiser |
| Altura | Um pad pode ter o seu próprio canal MIDI (Sound Edit → MIDI, knob X, ou via USB) e nota raiz (knob Y) | oficial; canal verificado | trilhas pitched tocam em `chN`; `set_pad` define o canal |
| Altura | Esse pad continua tocando pela sua própria nota de pad no canal 1 também | hardware | o mesmo pad funciona como bateria e como bassline |
| Altura | Pads sem canal próprio ouvem todos os canais, então notas pitched 36–83 também os disparam | hardware | avisa sobre notas em conflito |
| Vozes | 16 vozes mono / 12 estéreo; menos com samples em time-stretch, estéreo ou com pitch alto | oficial | avisa quando um step inicia mais de 12 notas |
| Vozes | Pads ONESHOT tocam o sample inteiro e ignoram note-off; KEY e LEGATO param no note-off | oficial | holds (`-`) só importam em KEY/LEGATO |
| Controle | Program change não troca mais sons (desde o OS 2.0.2) | oficial | não usado |
| Controle | Bank select (CC 0/32) alcança os sons 1–999 | oficial | não usado |
| Controle | OS 2.5: CC 64 sustain para pads KEY/LEGATO; CC 12/13 controlam FX X/Y | oficial; FX não confirmado (veja [Efeitos](#efeitos)) | não usado |
| Sync | MIDI clock in/out (24 PPQN), transport start/continue/stop (`FA`/`FB`/`FC`), sync 1/8, 1/16 ou 24 PPQN, MIDI thru | oficial; clock/transport de entrada verificado | acompanha o BPM do MIDI clock recebido e o estado de play/stop do hardware; toca notas a partir do computador sem enviar clock |
| Samples | 999 slots, 128 MB (64 MB nas primeiras unidades) | oficial | |
| Samples | Biblioteca lida pelo protocolo privado de arquivos (SysEx): listar, metadados, download, audição | hardware (protocolo da comunidade) | `list_device_sounds`, o módulo de samples, backups |
| Samples | Armazenados como PCM 16-bit **little-endian** a 46.875 Hz (mono nos sons de fábrica desta unidade) | hardware | downloads são convertidos para WAV |
| Samples | O metadado `crc` de cada sample é um CRC-32 padrão dos seus bytes de áudio | hardware | todo download e backup é conferido contra ele |
| Samples | A leitura roda a cerca de 26 KB/s (uns 20 minutos para 33 MB) | hardware | backups copiam do backup anterior os samples que não mudaram |
| Samples | Cada sample tem a sua própria nota raiz (ex.: o slot 401 "s95x round" é F1, a maioria é C4) | hardware | explica basslines soando transpostas |
| Samples | O sistema de arquivos lida com uma sessão por vez; sessões sobrepostas o travam até desligar e ligar de novo | comunidade | toda sessão segura `/tmp/ep-device.lock` |
| Samples | Upload funciona: páginas de 433 bytes, cerca de 5 KB/s; o próprio aparelho calcula o CRC-32, então lê-lo de volta prova que o som chegou íntegro | hardware | só envia para slots vazios, sem exigir backup, como o EP Sample Tool da TE; nunca substitui um som |
| Samples | Apagar é `06 <hi> <lo>` (não `06 02 …`, que é recusado ou não faz nada sem avisar); só listar os sons de novo prova que o slot sumiu, porque a metadata dele ainda pode ser lida | comunidade (EP-40 OS 2.5.1) | o Delete apaga qualquer som depois de uma confirmação, como o EP Sample Tool da TE, e lista os slots para conferir |
| Samples | Nomes de samples têm no máximo 16 caracteres ASCII; 17 ou mais são recusados com "invalid length" (OS 2.5) | hardware (as notas da comunidade dizem 20) | nomes são cortados em 16 |
| Samples | O arquivo de um sample sempre tem o nome do slot (`099.pcm`); o nome do som fica só na metadata `name` | hardware | renomear grava `name` e lê de volta; a biblioteca no navegador lê os nomes da metadata |
| Samples | As configurações de cada sample são metadados JSON: `sound.rootnote`, `sound.pitch` (afinação fina, semitons), `sound.playmode` (`oneshot`, `key`, `legato`), `sound.loopstart`/`loopend` (frames; −1 para nenhum), `envelope.attack`/`release` (0–255), `sound.amplitude` (0–100), `time.mode` (`off` ou `bpm`), `sound.bpm`, `sound.bars` | hardware | sons criados no designer são enviados com esses valores definidos |
| Samples | As configurações podem ser alteradas sem mexer no áudio; o CRC continua o mesmo | hardware | `change_sound_settings` |
| Samples | Enums precisam ser escritos como strings, e `sound.playmode` só junto com `envelope.release` | hardware (regra da comunidade, confirmada) | validado antes de enviar |
| Samples | O tempo sync aceita 60–180 BPM e 0,25–4 compassos; qualquer outro valor é recusado com "range error", inclusive o `sound.bpm` 0.0 que os sons de fábrica trazem | hardware | bounces são dobrados para caber na faixa (50 BPM × 1 compasso é enviado como 100 BPM × 2 compassos) |
| Samples | Loops de fábrica usam o modo `key` ou `legato` com um loop sobre a parte sustentada e um release mais curto (64–128) | hardware (backup) | loops automáticos mudam um one-shot para `key` |
| Samples | Para colocar um sample em um pad: SOUND, escolha o pad, depois − / + até a tela mostrar o número dele | oficial (quick start) | mostrado depois de cada upload |
| Sequenciador | Patterns por grupo, compassos por pattern, projetos: as fontes divergem | desconhecido | não se aplica: o koko.133studio sequencia ao vivo via MIDI |

**MIDI ao vivo versus o sequenciador do aparelho.** O koko.133studio toca os patterns a partir do computador, nota por
nota. Os limites do sequenciador do próprio EP-133 (patterns, compassos, posições de song) não se aplicam, mas os do
seu motor de som sim: vozes, play modes e quais pads escutam em quais canais.

**Limites do próprio koko.133studio:** só 4/4; steps de 1/4, 1/8, 1/16, 1/32 ou tercinas de colcheia/semicolcheia; até
1.024 steps por pattern; 20–300 BPM; swing 50–75 %; notas MIDI 0–127 nos canais 1–16.
O timing vem do computador; o agendamento não tem drift (testado dentro de 10 ms), mas a latência
USB MIDI até o aparelho não foi medida.

## Pads e notas MIDI (oficial, verificado no hardware)

Cada grupo tem 12 pads dispostos como o teclado de uma calculadora, e cada pad é uma nota MIDI:

```
        group A          MIDI notes
   +-----+-----+-----+   +----+----+----+
   |  7  |  8  |  9  |   | 45 | 46 | 47 |
   +-----+-----+-----+   +----+----+----+
   |  4  |  5  |  6  |   | 42 | 43 | 44 |
   +-----+-----+-----+   +----+----+----+
   |  1  |  2  |  3  |   | 39 | 40 | 41 |
   +-----+-----+-----+   +----+----+----+
   |  .  |  0  |ENTER|   | 36 | 37 | 38 |
   +-----+-----+-----+   +----+----+----+
```

| Grupo | Notas | Rótulos dos pads neste projeto |
|-------|-------|----------------------------|
| A | 36–47 | `A.` `A0` `AEnter` `A1` … `A9` |
| B | 48–59 | `B.` `B0` `BEnter` `B1` … `B9` |
| C | 60–71 | `C.` `C0` `CEnter` `C1` … `C9` |
| D | 72–83 | `D.` `D0` `DEnter` `D1` … `D9` |

Pressionar os pads no aparelho e capturar a saída MIDI confirmou `0` → 37, ENTER → 38,
`1`–`9` → 39–47 no grupo A, e `.` → 48 e `0` → 49 no grupo B, então `.` é a primeira
nota de cada grupo e os grupos ficam separados por 12 notas.

O terceiro pad da fileira de baixo é a tecla ENTER. FX é um botão separado para os efeitos
punch-in. Versões antigas deste projeto rotulavam esse pad por engano como "FX", por isso `AFX` ainda
é aceito. Os nomes de notas usam C4 = 60, então o grupo A começa em C2.

## O que o aparelho envia (hardware)

- A porta USB MIDI se chama **`EP-133`** (tanto a entrada quanto a saída).
- Toques nos pads saem no **canal 1** como note-on, com o note-off enviado como note-on com velocity 0.
- Com pad velocity desligado (o padrão), os toques são enviados com **velocity 100** fixa.
- Trocar de projeto, grupo (A–D) ou pad no aparelho emite frames SysEx de metadados não solicitados (`F0 00 20 76 33 40 40 00 05 … F7`), que o koko.133studio decodifica para espelhar ao vivo a seleção ativa do hardware.
- Com o MIDI clock out ativado no aparelho, o EP-133 envia ticks de timing a 24 PPQN (`0xf8`) e transport start/continue/stop (`0xfa`/`0xfb`/`0xfc`); o koko.133studio acompanha esses eventos para mostrar ao vivo o BPM e o estado de transport do hardware.
- Notas enviadas *para* o aparelho não voltam em eco, a menos que o MIDI thru esteja ligado.

## Canais (oficial)

- Por padrão o EP-133 **recebe em todos os canais** e **envia no canal 1**.
- **Canal por pad (OS 2.0+):** no Sound Edit (SHIFT + SOUND) → página MIDI, o **knob X** define
  o canal em que o pad envia e recebe, e o **knob Y** define a nota raiz MIDI do pad.
- O **OS 2.0.1** adicionou uma configuração de sistema (MIDI → CHN → OFF, código 127) em que os pads só
  enviam/recebem se tiverem um canal atribuído no Sound Edit.

## Tocando alturas (basslines, acordes, melodias)

Um toque de pad (nota 36–83) sempre toca o sample do pad na altura em que foi gravado. Para tocar um
sample em alturas diferentes a partir deste projeto:

1. Escolha o pad que guarda o som, ex.: um baixo em `B.`.
2. Dê a esse pad um canal livre, ex.: **2**: peça ao seu AI Agent (`set_pad("B.", channel=2)`), clique no
   pad na view Device do visualiser ou, no aparelho: Sound Edit → página MIDI → knob X.
3. Use o mesmo canal no seu pattern: `@map bass = ch2` (ou uma vez para todos os patterns:
   `set_alias("bass", "ch2")`).
4. Escreva a linha: `bass: x..x..x.` e `bass notes: C2 C2 G1`.

O knob Y (nota raiz) define qual nota MIDI toca o sample na altura original. Se a
linha soar transposta, ajuste ali.

**Testado no hardware:** com `B.` no canal 2, as notas C1–G1 tocaram o baixo nessas
alturas, e uma bassline no canal 2 tocou limpa por baixo da bateria no canal 1. O pad
também continuou tocando pela sua nota normal (48) no canal 1, então dar a um pad o seu próprio
canal não o impede de funcionar como pad de bateria.

**Conflitos de pads (hardware):** pads sem canal próprio escutam *todos* os canais por
padrão, então uma nota pitched que tem o mesmo número de um pad (36–83) também toca esse pad.
No hardware, uma sequência C3–G3 no canal 2 tocou o baixo *e* os pads do grupo B nas notas
48–55. Duas formas de contornar:

- Mantenha as notas pitched abaixo de **C2** (nota 36). A maioria das basslines cabe, e o `check_pattern`
  avisa sobre qualquer nota em conflito.
- Defina o canal MIDI do sistema como **1** em vez de "all": com o EP-133 já ligado,
  SHIFT + ERASE abre as configurações de sistema; digite **111** e ENTER (**110** volta ao
  padrão). ⚠ Nunca segure SHIFT + ERASE enquanto liga o EP-133: isso o formata.
  Pads sem canal próprio passam a ouvir só o canal 1, então a bateria continua funcionando e
  os canais pitched podem usar qualquer nota. **Testado no hardware (OS 2.5):** com 111 definido e um
  pad de teclado no canal 3, acordes de quatro notas de D3 a C4 tocaram só o teclado, sem
  nenhum pad de bateria disparando nos números de nota compartilhados.

**Os pads podem ser configurados via USB** (`set_pad` do koko.133studio, ou *pad settings* no visualiser): cada
pad é um nó na árvore de arquivos (`3200 + (project − 1) × 1000 + group × 100 + n`, com `n`
contando o teclado a partir da fileira de cima: 7 8 9 = 1–3, 4 5 6 = 4–6, 1 2 3 = 7–9, . 0 ENTER =
10–12), e as suas configurações são um pequeno objeto JSON que é mesclado como o de um sample: `sym` (o
slot do sample), `midi.channel` (0 = nenhum), `sound.playmode` (com `envelope.release`),
`sound.amplitude`, `envelope.attack`, `sound.pan`. O projeto aberto é o valor `active` de `/projects`
(3000 = projeto 1). **Testado no hardware (OS 2.5):** as mudanças valem na hora,
sem recarregar; ler um pad de volta mostra exatamente o que foi definido à mão no
aparelho; e mudar `sym` faz o pad assumir os padrões do novo sample (attack,
afinação fina), exceto o que for escrito na mesma alteração. Configurações de sistema como 111
não podem ser acessadas via USB e são definidas à mão.

Um pad guarda a sua própria cópia do nível e do play mode do momento em que o som foi atribuído, então
mudar as configurações de um sample depois não afeta um pad que já o usa: configure o
pad em vez disso. Acordes precisam do pad no modo **KEY** (ONESHOT toca uma nota por vez, e
redispará-lo para cada nota de um acorde soa com cliques e distorcido) e de um nível de
cerca de 50–60, já que quatro notas em nível máximo sobrecarregam a saída.

O modo KEYS faz algo parecido no próprio aparelho: ele espalha o sample do pad selecionado
cromaticamente pelos 12 pads, e nesse modo o EP-133 aceita toda a
faixa de notas 0–127. O modo Keys muda o mapa de notas, então a bateria enviada junto não vai
disparar os pads de sempre. Canais por pad são o melhor caminho para beats completos.

## Play modes (oficial)

Definido por pad no Sound Edit: **ONESHOT** é monofônico e toca o sample inteiro (o note-off
é ignorado); **KEY** é polifônico e para no note-off; **LEGATO** é a terceira opção.
O `-` (hold) da notação só muda o som nos modos KEY e LEGATO.

## Velocity (oficial, verificado no hardware)

**O pad velocity vem DESLIGADO por padrão** (configuração de sistema código 300). Isso só afeta tocar
os pads à mão: no hardware, com ele desligado, os toques nos pads saíram com velocity fixa 100,
mas **a velocity MIDI recebida continuou sendo respeitada** (kicks suaves e fortes, e uma rampa
de hat de 1–9, eram claramente audíveis). Então `o`, `X` e `1`–`9` funcionam sem mudar nenhuma configuração.
Para deixar os próprios pads sensíveis à velocity: SHIFT + ERASE para as configurações de sistema, digite
**301** e depois ENTER.

## Efeitos

**Testado no hardware (OS 2.5, projeto 9), ainda não funciona:** varrer CC 12 e CC 13 (FX X
e Y, que teriam sido adicionados no OS 2.5) de 0 a 127 e de volta no canal 1, sob um
pattern em loop, não causou mudança audível. Pode ser porque nenhum efeito estava selecionado, ou os
envios de FX dos pads estavam em zero, ou o firmware não mapeia esses CCs; isso ainda não foi isolado.

- Qual efeito está selecionado, e o envio de FX de cada pad (o modo de knob →FX), não estão nas configurações de pad,
  grupo ou projeto legíveis via USB, então o koko.133studio não consegue lê-los nem defini-los.
- Girar os knobs de efeito no aparelho não envia MIDI, então o aparelho não tem como nos dizer quais
  controladores usa.
- Quando a reprodução para, o EP-133 envia "all sound off" (CC 120) nos canais 2–12.
- Segurar MAIN e pressionar um pad seleciona uma **scene** (a tela mostra `S.09`), não um projeto,
  neste firmware. Projetos podem ser abertos via USB (`open_project`, ou a view Device).

## Outros fatos de MIDI

| Fato | Fonte |
|------|--------|
| MIDI via USB-C (class compliant) e entrada/saída TRS 3,5 mm **tipo A** | oficial |
| Bank select (CC 0/32) alcança todos os sons 1–999; SysEx de identity request/reply | oficial (MIDI chart) |
| Program change **não é mais mapeado** desde o OS 2.0.2 (ainda pode ser gravado/repassado) | oficial (release notes) |
| MIDI clock off / in / out (códigos 100/101/102); sync in/out 1/8, 1/16, 24 PPQN | oficial |
| MIDI thru on/off (130/131); reset controllers ao parar (140/141) | oficial |
| OS 2.5: CC 64 sustain para pads KEY/LEGATO; CC 12/13 controlam FX X/Y | oficial (what's new) |
| Polifonia: 16 vozes mono / 12 estéreo; menos com samples em time-stretch, estéreo ou com pitch alto | oficial |
| Um pad definido com o som `000` envia/recebe MIDI sem usar uma voz | comunidade |

## O kit (comunidade)

`show_kit` lista cada pad com o som que ele guarda no **Project 1 de fábrica**, e
`list_factory_sounds` lista a biblioteca de fábrica. A TE não publica nenhum dos dois; ambos foram
transcritos da tela do aparelho e podem conter erros de digitação. Os projetos 2–5 usam layouts
diferentes, e você vai trocar os sons de qualquer jeito, então os aliases embutidos são um ponto de partida:

| Alias | Pad | Som no Project 1 |
|-------|-----|-----------------|
| `kick` `bd` | A. | MICRO KICK |
| `kick2` | A0 | NT ALT KICK |
| `clap` `cp` | AEnter | NT CLAP |
| `snare` `sd` | A1 | NT SNARE |
| `snare2` | A2 | NT SNARE ALT |
| `rim` `rimshot` | A3 | NT RIMSHOT |
| `tambo` `tambourine` | A4 | NT TAMBO |
| `hat` `hh` `hihat` | A5 | NT HH CLOSED |
| `oh` `openhat` | A6 | NT HH OPEN |
| `perc` | A7 | NT PERC |
| `ride` | A8 | NT RIDE |
| `ride2` | A9 | NT RIDE C |
| `bass` | B. | NT BASS |
| `keys` | C. | BLUE |

Se os seus pads forem diferentes, use `audition("A7")` para ouvir um pad, depois `set_alias("cowbell", "A7")`.
Os aliases ficam salvos na biblioteca.

## Solução de problemas

- **Sem som:** confira o volume do aparelho e se ele está em um projeto com sons nesses
  pads. `audition("kick")` envia um único hit.
- **Porta não encontrada:** use um cabo USB-C que transmita dados; `list_midi_ports()` mostra o que o
  computador enxerga (o EP-133 aparece como `EP-133`).
- **Todos os hits com o mesmo volume:** confira se o pattern usa `o`, `X` ou `1`–`9`; a velocity MIDI recebida funciona mesmo com pad velocity desligado.
- **Notas duplicadas ou descontroladas:** se uma DAW ou roteador MIDI manda a saída do EP-133 de volta
  para ele, ele vai repetir as próprias notas. Desative essa rota ou o MIDI thru.
- **A bassline toca pads de bateria em vez do baixo:** o canal da trilha pitched não está atribuído a um
  pad, ou o aparelho está no modo KEYS. Veja "Tocando alturas".
