# 第三方开源声明与许可（Third-party notices）

> [English](../../THIRD_PARTY_NOTICES.md) | **简体中文**
>
> 注：为保证法律效力，下方引用的第三方原始许可证文本均保留英文原文。

**koko.133studio** 自身的代码依据 [LICENSE](../../LICENSE) 中的 MIT 协议开源，并基于以下开源项目构建与演进。

koko.133studio 是 Loosand 开发的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 的分支（fork）。

## mcp-koii（上游基石）

**koko.133studio** 演进自 [benjaminr/mcp-koii](https://github.com/benjaminr/mcp-koii)（`koii studio`），包括其原始 MCP 服务器架构、紧凑鼓点与旋律记谱解析器、硬件 SysEx 集成以及 46.875 kHz 音频合成引擎，均采用 MIT 许可证：

```
MIT License

Copyright (c) 2025 Benjamin Rowell
```

## ep-series-sysex

`crates/koii-device/src/files.rs` 与 EP-133 文件系统（采样库、工程与打击垫）的通信协议、安全规则及已验证的写入流程，均参考自逆向工程项目 [kmorrill/ep-series-sysex](https://github.com/kmorrill/ep-series-sysex)。该项目采用 MIT 许可证：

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
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## NumPy 兼容音频随机生成

Rust 音频合成引擎适配了 NumPy 的随机种子混合算法与正态分布 Ziggurat 查找表，以保持与原有音色一致的输出结果。NumPy 相关部分代码采用 BSD 3-Clause 许可证。
[NumPy 源码](https://github.com/numpy/numpy/tree/v2.5.5/numpy/random)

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

其中 PCG64 实现遵循 Melissa O’Neill 提出的 PCG XSL RR 128/64 算法（Copyright 2014 Melissa O’Neill）。NumPy 的 C 实现中同样署有 Robert Kern（2015）并附有 MIT 许可证。
[PCG64 源码与许可证](https://github.com/numpy/numpy/blob/v2.5.5/numpy/random/src/pcg64/pcg64.h)

```text
MIT License

PCG Random Number Generation for C.

Copyright 2014 Melissa O'Neill <oneill@pcg-random.org>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS
OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Teenage Engineering

EP-133 与 K.O. II 是 Teenage Engineering 的注册商标，该项目并非由 Teenage Engineering 制作或官方背书。`crates/koii-studio/assets/factory-sounds.json` 中的出厂音色名称是从真机屏幕人工读取整理而成，用于支持 Pattern 中直接按名称引用打击垫。可视化工作台中的设备面板则完全使用 CSS 按实体机布局绘制。
