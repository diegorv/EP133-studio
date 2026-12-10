# Avisos de terceiros

> [English](../../THIRD_PARTY_NOTICES.md) | [简体中文](../zh-CN/THIRD_PARTY_NOTICES.md) | **Português (Brasil)**
>
> Nota: os textos de licença de terceiros citados abaixo são mantidos no original em inglês, para garantir a precisão jurídica.

O código próprio do **koko.133studio** está sob a licença MIT em [LICENSE](../../LICENSE). Ele se baseia nos projetos open source abaixo.

O koko.133studio é um fork do [EP-133 Studio](https://github.com/Loosand/EP133-studio), de Loosand.

## mcp-koii (base upstream)

O **koko.133studio** evoluiu a partir de [benjaminr/mcp-koii](https://github.com/benjaminr/mcp-koii)
(`koii studio`), incluindo a arquitetura original do servidor MCP, o parser compacto de notação de bateria/melodia,
a integração SysEx com o hardware e o engine de síntese de som em 46,875 kHz, sob a licença MIT:

```
MIT License

Copyright (c) 2025 Benjamin Rowell
```


## ep-series-sysex

`crates/koii-device/src/files.rs` se comunica com o sistema de arquivos do EP-133 (a biblioteca de samples, projetos e
pads) seguindo o protocolo obtido por engenharia reversa em
[kmorrill/ep-series-sysex](https://github.com/kmorrill/ep-series-sysex), incluindo as suas
regras de segurança e a sua sequência de escrita verificada. Esse projeto está sob a licença MIT:

```
MIT License

Copyright (c) 2026 Kevin Morrill

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Geração de som compatível com NumPy

O engine de som em Rust adapta a mistura de seeds e as tabelas Ziggurat da distribuição normal do NumPy para preservar
a saída sonora existente. As partes do NumPy usam a licença BSD 3-Clause.
[Código-fonte do NumPy](https://github.com/numpy/numpy/tree/v2.5.5/numpy/random)

```text
Copyright (c) 2005-2025, NumPy Developers.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

    * Redistributions of source code must retain the above copyright
       notice, this list of conditions and the following disclaimer.

    * Redistributions in binary form must reproduce the above
       copyright notice, this list of conditions and the following
       disclaimer in the documentation and/or other materials provided
       with the distribution.

    * Neither the name of the NumPy Developers nor the names of any
       contributors may be used to endorse or promote products derived
       from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

A implementação do PCG64 segue o algoritmo PCG XSL RR 128/64 de Melissa O’Neill,
copyright 2014 Melissa O’Neill. A implementação em C do NumPy também credita Robert Kern
(2015) e inclui a licença MIT.
[Código-fonte e licença do PCG64](https://github.com/numpy/numpy/blob/v2.5.5/numpy/random/src/pcg64/pcg64.h)

```text
MIT License

PCG Random Number Generation for C.

Copyright 2014 Melissa O'Neill <oneill@pcg-random.org>

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the "Software"),
to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense,
and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Teenage Engineering

EP-133 e K.O. II são marcas registradas da teenage engineering, que não fabrica nem endossa o
koko.133studio. Os nomes dos sons de fábrica em `crates/koii-studio/assets/factory-sounds.json`
foram lidos da tela do aparelho para que os patterns possam dar nome aos pads. O aparelho na tela
do visualiser é desenhado em CSS para corresponder ao layout do hardware.

## Browser Simulator CC0 e biblioteca de samples de síntese

A biblioteca embutida de mais de 220 samples do simulador no navegador, em `apps/studio/public/samples/cc0/`,
combina bibliotecas de samples **CC0 1.0 Universal (Public Domain)** com presets renderizados pelo
engine de síntese `koii-studio` de 46,875 kHz, deste próprio projeto e sob licença MIT:

- **Virtuosity Drums** ([sfzinstruments/virtuosity_drums](https://github.com/sfzinstruments/virtuosity_drums)) — kits de bateria acústicos/lo-fi/overhead/room e percussão de estúdio (`CC0-1.0`).
- **VCSL — Versilian Community Sample Library** ([sgossner/VCSL](https://github.com/sgossner/VCSL)) — percussão orquestral e world, teclados FM Yamaha TX81Z, pianos, órgãos, cravos, harpas, cordas, madeiras e efeitos sonoros (`CC0-1.0`).
- **Karoryfer Meatbass** ([sfzinstruments/karoryfer.meatbass](https://github.com/sfzinstruments/karoryfer.meatbass)) — contrabaixo acústico em pizzicato e arco (`CC0-1.0`).
- **koii-studio Synth Presets** (`crates/koii-studio/assets/sound-presets.json`) — 33 presets de sintetizador eletrônico 808/909/FM/analógico renderizados pelo engine embutido de 46,875 kHz (`MIT`).
