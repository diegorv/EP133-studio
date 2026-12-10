# Notação de patterns do koko.133studio

> [English](../en/NOTATION.md) | [简体中文](../zh-CN/NOTATION.md) | **Português (Brasil)**

Um pequeno formato de texto para escrever beats, basslines e songs para o EP-133 K.O. II.
Ele foi pensado para ser fácil de ler, fácil de escrever (por pessoas e por AI Agents) e
rigoroso: qualquer ambiguidade é um erro com linha e coluna, nunca um palpite silencioso.

```
# Boom-bap verse
@bpm 92
@swing 58

kick:  x... ..x. x... ....
snare: .... x... .... x..o
hat:   x.x. x.x. x.x. x.xX
```

## A regra única

**Toda trilha é um grid. Um caractere = um step.** Com o grid padrão, cada
step é uma semicolcheia, então 16 caracteres formam um compasso de 4/4. Espaços e `|` são
ignorados, então agrupe os steps do jeito que ajudar você a contar:

```
kick: x...x...x...x...
kick: x... x... x... x...
kick: x...|x...|x...|x...
```

## Caracteres de step

| Caractere | Significado                                      | Velocity |
|-------|--------------------------------------------------|----------|
| `x`   | hit                                              | 100      |
| `X`   | acento                                           | 127      |
| `o`   | ghost note                                       | 50       |
| `1`–`9` | hit em um nível (1 = mais suave, 9 = mais forte) | 14, 28, 42, 56, 71, 85, 99, 113, 127 |
| `.`   | pausa                                            | –        |
| `-`   | hold: a nota anterior continua soando neste step | –        |

Qualquer outro caractere é um erro. `-` precisa vir depois de um hit ou de outro `-`.

Holds só mudam o que você ouve quando o pad está em um play mode com gate
(KEY / LEGATO no Sound Edit); no modo ONESHOT o sample sempre toca até o fim.

## Trilhas

```
<name>: <steps>
```

`<name>` diz qual som tocar. Ele é resolvido nesta ordem:

1. um `@map` no pattern (veja abaixo)
2. um alias de kit: embutido (`kick`, `snare`, `hat`, …) ou um que você definiu com `set_alias`
3. um rótulo de pad: `A.` `A0` `AEnter` `A1` … `A9`, e o mesmo para os grupos B, C, D
   (`AE` e `AFX` são aceitos como `AEnter`)
4. um número de nota MIDI (`0`–`127`) ou um canal MIDI (`ch1`–`ch16`, para trilhas pitched)

Nomes não têm espaços (use `openhat` ou `oh`, não `open hat`) e não diferenciam maiúsculas de minúsculas.

Escrever o mesmo nome de trilha de novo **continua** aquela trilha, que é o jeito fácil
de escrever partes com vários compassos. Um hold no início de uma linha prolonga a nota da
linha anterior, então notas podem ser seguradas através das barras de compasso:

```
kick: x...x...x...x...
kick: x...x...x..xx...      # bar 2: kick is now 32 steps long
```

## Tamanho do pattern

O pattern tem o tamanho da sua trilha mais longa. Uma trilha mais curta precisa dividir esse
tamanho exatamente, e ela se repete para preenchê-lo:

```
kick: x...x...x...x...x...x...x..x.x..   # 32 steps
hat:  x.x.                               # 4 steps, repeats 8 times
```

Qualquer outro tamanho é um erro que aponta a trilha mais longa, o que pega o erro de contagem
mais comum.

## Trilhas pitched: basslines, acordes e melodias

Pads tocam um sample fixo. Para tocar *alturas*, envie notas em um canal MIDI que um
pad escuta, e dê à trilha uma linha `notes`:

```
@map bass = ch2

bass:       x..x..x.x-..x...
bass notes: C1 C1 Eb1 G0 C1
```

- O grid dá o ritmo; a linha `notes` dá as alturas.
- Cada hit pega a próxima nota. Se a lista acabar, ela recomeça da
  primeira nota, então `bass notes: C1` toca todos os hits em C1.
- Acordes juntam notas com `+`: `C3+Eb3+G3`.
- Nomes de notas: `C4` = MIDI 60 (dó central), sustenidos `#`, bemóis `b`, oitavas de −1 a 9.
  Números MIDI puros (`48`) também funcionam.

Uma trilha pitched **precisa** tocar em um canal (`chN`), e uma trilha de pad não pode ter uma
linha `notes`. No aparelho, configure o pad que deve tocar a linha para esse canal
MIDI (Sound Edit → página MIDI, OS 2.0+). Veja [DEVICE.md](./DEVICE.md).

Notas pitched de C2 (36) a B5 (83) compartilham números de nota com os pads e, por padrão,
os outros pads do EP-133 ouvem todos os canais, então eles tocariam junto. O resumo do
pattern mostra um aviso quando isso pode acontecer; mantenha as basslines abaixo de C2 ou mude o
canal de recepção do aparelho como o DEVICE.md descreve.

## Diretivas

Diretivas começam com `@` e valem para o pattern inteiro. Todas são opcionais.

| Diretiva | Valores | Padrão | Significado |
|-----------|--------|---------|---------|
| `@bpm 92` | 20–300 | 120 | Tempo |
| `@swing 58` | 50–75 | 50 | Porcentagem de swing. 50 = reto, ~66 = sensação de tercina |
| `@grid 1/16` | `1/4` `1/8` `1/16` `1/32` `1/8t` `1/16t` | `1/16` | Duração de um step (`t` = tercina) |
| `@map name = target` | rótulo de pad, nota MIDI ou `ch1`–`ch16` | – | Dá nome a um som só para este pattern |

O swing, com precisão: os steps vêm em pares; o segundo step de cada par começa em
`swing%` da duração do par em vez de 50%.

## Avisos

Alguns patterns são válidos, mas não vão soar como escritos no EP-133. O resumo do pattern avisa
sobre eles:

- uma nota pitched de C2 a B5 que compartilha o número com um pad (aquele pad toca também);
- um step que inicia mais de 12 notas de uma vez (o aparelho tem 16 vozes mono / 12 estéreo).

## Partitura

`export_musicxml` (e *⤓ score* no visualiser) escreve o pattern como partitura: uma
pauta de percussão para a bateria e uma pauta por trilha pitched. O ritmo é escrito do
jeito padrão: pausas preenchem as lacunas, notas são ligadas através dos tempos e das barras de compasso, grids de tercina
são escritos como tercinas, acentos (`X`, `9`) recebem `>` e ghost notes (`o`) ficam entre parênteses.
O swing é um estilo de execução, então não é escrito. Hits de bateria são escritos até o próximo hit ou
o fim do seu tempo; notas pitched duram tanto quanto os seus holds.

## Comentários

`#` inicia um comentário quando começa uma linha ou vem depois de um espaço. Um `#` dentro de um
nome de nota (`C#2`) faz parte da nota.

## Songs

Uma song é um arranjo de patterns salvos:

```
intro x2, verse x4, verse+bassline x4, chorus x8, outro
```

- `name xN` toca um pattern N vezes (padrão 1).
- `a+b` toca patterns juntos. Como nas trilhas, o mais curto precisa dividir o
  mais longo, e se repete.
- As seções são separadas por vírgulas ou quebras de linha.
- O nome de uma song pode aparecer dentro de outra song.
- Cada seção usa o tempo do seu primeiro pattern, a menos que a song defina um tempo.

A mesma sintaxe funciona em qualquer lugar em que você possa tocar algo, então
`play("verse x2, chorus x2")` funciona sem salvar uma song antes.

## Exemplo completo

```
# Two-bar groove with a bassline
@bpm 98
@swing 56
@map bass = ch2

kick:  x...|..x.|x...|....
kick:  x...|..x.|x..x|..x.
snare: ....|x...|....|x...
hat:   x.x.|x.x.|x.x.|x.xX
oh:    ....|....|....|..x.

bass:       x..x|..x-|x...|.x..
bass:       x..x|..x-|x.x.|x...
bass notes: C1 C1 G0 C1 Eb1 C1 C1 G0 Bb0 C1
```
