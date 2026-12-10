# Third-party notices

**koko.133studio**'s own code is under the MIT licence in [LICENSE](LICENSE). It builds upon the open-source projects below.

koko.133studio is a fork of [EP-133 Studio](https://github.com/Loosand/EP133-studio) by Loosand.

## mcp-koii (Upstream Foundation)

**koko.133studio** evolved from [benjaminr/mcp-koii](https://github.com/benjaminr/mcp-koii)
(`koii studio`), including the original MCP server architecture, compact drum/melodic notation parser,
hardware SysEx integration, and 46.875 kHz sound synthesis engine, under the MIT licence:

```
MIT License

Copyright (c) 2025 Benjamin Rowell
```

## ep-series-sysex

`crates/koii-device/src/files.rs` talks to the EP-133's file system (the sample library, projects and
pads) following the protocol reverse-engineered in
[kmorrill/ep-series-sysex](https://github.com/kmorrill/ep-series-sysex), including its
safety rules and its verified write sequence. That project is under the MIT licence:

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

## NumPy-compatible sound generation

The Rust sound engine adapts NumPy's seed mixing and normal Ziggurat tables to preserve
the existing sound output. The NumPy portions use the BSD 3-Clause licence.
[NumPy source](https://github.com/numpy/numpy/tree/v2.5.5/numpy/random)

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

The PCG64 implementation follows the PCG XSL RR 128/64 algorithm by Melissa O’Neill,
copyright 2014 Melissa O’Neill. NumPy's C implementation also credits Robert Kern
(2015) and includes the MIT licence.
[PCG64 source and licence](https://github.com/numpy/numpy/blob/v2.5.5/numpy/random/src/pcg64/pcg64.h)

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

EP-133 and K.O. II are trademarks of teenage engineering, which doesn't make or endorse
koko.133studio. The factory sound names in `crates/koii-studio/assets/factory-sounds.json`
were read off the device's display so patterns can name pads. The on-screen device in
the visualiser is drawn in CSS to match the hardware's layout.

## Browser Simulator CC0 & Synth Sample Library

The browser simulator's built-in 220+ sample library under `apps/studio/public/samples/cc0/`
combines **CC0 1.0 Universal (Public Domain)** sample libraries with presets rendered by
this project's own MIT-licensed `koii-studio` 46.875 kHz synthesis engine:

- **Virtuosity Drums** ([sfzinstruments/virtuosity_drums](https://github.com/sfzinstruments/virtuosity_drums)) — acoustic/lo-fi/overhead/room drum kits and studio percussion (`CC0-1.0`).
- **VCSL — Versilian Community Sample Library** ([sgossner/VCSL](https://github.com/sgossner/VCSL)) — orchestral & world percussion, Yamaha TX81Z FM keys, pianos, organs, harpsichords, harps, strings, woodwinds, and sound FX (`CC0-1.0`).
- **Karoryfer Meatbass** ([sfzinstruments/karoryfer.meatbass](https://github.com/sfzinstruments/karoryfer.meatbass)) — pizzicato and arco upright bass (`CC0-1.0`).
- **koii-studio Synth Presets** (`crates/koii-studio/assets/sound-presets.json`) — 33 electronic 808/909/FM/analog synth presets rendered via the built-in 46.875 kHz engine (`MIT`).
