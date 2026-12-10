# 音色设计（Sound design）

> [English](../en/SOUND_DESIGN.md) | **简体中文**

koko.133studio 内置了一套专为 EP-133 打造的合成器与采样器。所有音色设计均以 JSON 格式描述。无论是 AI Agent（通过 MCP）、网页工作台的音色设计器，还是最终上传到真机，背后都由同一套渲染引擎计算，确保你在浏览器里听到的声音就是最终写入设备的声音。

每个音色都按设备原生规格（46,875 Hz，16-bit）渲染并自动做音量标准化。上传时会自动为你写入采样的根音、循环点与播放模式。

## 音色设计结构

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

省略任何字段都会自动采用默认值。调用 `design_sound` 会返回补全所有默认值后的完整设计，而 `sound_design_schema` 会列出每个参数的取值范围和单位。参数出错时会精确提示到具体字段路径，例如 `layers[0].amp.decay must be 1–10000 ms`。

## 发声层（Layers）：最多 6 层混合

每一层都是一个独立的声源，拥有自己的音高、包络、滤波器与 LFO：

| 引擎 | 适用音色 | 核心参数 |
|------|----------|----------|
| `analog` | 贝斯、主音（Lead）、铺底（Pad）、底鼓低频主体 | `wave`（`sine`、`triangle`、`saw`、`square`、`pulse`）、齐奏参数 `voices` + `detune`、`sub` |
| `fm` | 电钢琴、钟琴（Bells）、金属质感贝斯 | `ratio`、`mod_ratio`、`index`（明亮度）、`index_decay`，以及第二调制器 |
| `pluck` | 拨弦、竖琴、卡林巴琴质感音色 | `brightness`、`sustain`、`pick` |
| `modal` | 敲击类物理建模：马林巴、玻璃、钟铃、木头、鼓膜（通鼓、康加鼓） | `material`、`decay`、`hardness`、`inharmonic` |
| `metal` | 镲片、踩镲、牛铃（808 风格方波簇） | `cluster`、`tune` |
| `additive` | 风琴、人声合唱、拉杆风琴音色 | 泛音电平 `h1`–`h16`、`decay_tilt` |
| `noise` | 军鼓、拍手、踩镲、沙锤、Riser、黑胶底噪 | `colour`（`white`、`pink`、`brown`、`blue`、`crackle`），拍手脉冲 `bursts` + `spacing` |
| `sample` | 录音、导入音频、切片或设备已有采样 | `source`、`start`/`end`、`mode`（`play` 或 `granular`）、`reverse`、粒子参数 |

每一层还通用以下参数：

- `level`（电平）、`pan`（声像，用于立体声设计）、`pitch`（音高，Hz），以及 `delay`（延迟毫秒数，用于制作双音装饰 Flam 或多层错峰起音）
- `amp`：`attack`、`hold`、`decay`、`sustain`、`release`（毫秒）及 `curve`（`0` 为线性 … `1` 为干脆陡峭）
- `pitch_env`：`amount`（起始音高高于基础音高的半音数）和 `time`（时长）；这是塑造底鼓下潜和激光 Zap 音头的关键
- `filter`：`type`（`lowpass`、`highpass`、`bandpass`、`notch`），在 `time` 时间内从 `cutoff` 扫频到 `end`，外加 `resonance`（共鸣）
- `lfos`（最多 3 个）：`target`（`pitch`、`cutoff`、`amp`、`pan`）、`shape`、`rate`、`depth` 及 `fade`（渐入至最大深度所需的毫秒数）

`sample` 层的 `source` 可以填音源 ID（可通过 `list_designs` 查看），也可以填 `slot:N` 来直接引用最近一次备份中的真机 `N` 号槽位采样。它的 `pitch` 相对于 C4（261.63 Hz）：设为 `261.63` 原调播放，设为 `523.25` 则升高八度。

## 效果器链（Effects）：按顺序串联，最多 10 个

`eq`（低、中、高三段）· `drive`（`tanh`、`fold`、`clip`、`tube`）· `lofi`（位深 `bits`、降采样率 `rate`、底噪 `noise`）· `compressor` · `transient`（起音与延音瞬态塑形）· `chorus` · `delay` · `reverb`（房间大小 `size`、衰减 `decay`、阻尼 `damping`、预延迟 `predelay`）· `width`（立体声宽度与哈斯延迟 Haas delay）。多数效果器都带有 `mix` 干湿比参数。

## 设备侧参数：`instrument`

| 参数 | 说明 |
|------|------|
| `playmode` | `oneshot` 播放完整采样；`key` 与 `legato` 在松开打击垫时停止，且支持在循环段持续延音 |
| `root` | `auto` 自动检测音高并设置根音与微调，让打击垫按音阶准确发声；`none` 保持默认 C4；也可直接指定 MIDI 音符 |
| `loop` | `auto` 在持续段自动寻找无缝循环点并做交叉淡化。`oneshot` 模式会被自动切换为 `key`，因为只有 `key` 和 `legato` 支持延音循环 |
| `attack`、`release` | EP-133 设备自身的包络参数，范围 0–255（出厂循环音色通常使用约 64–128 的释音） |
| `amplitude` | 设备内部电平，范围 0–100 |
| `tempo` | 设为 `bpm` 可让设备将采样时间拉伸同步到工程速度；需指定 `bpm`（60–180）与 `bars`（0.25–4） |

## 探索与微调

- `vary_sound(design, amount, locks)`：生成音色变体。`0.1` 为细微变化，`0.3` 为同风格衍生，`0.7` 则会大幅魔改。`locks` 支持带 `*` 通配符的点分路径：`layers.*.amp` 锁定所有层的包络、`effects` 锁定整个效果链、`layers.0` 完整锁定第一层。音高和电平的变动幅度比其他参数更保守，以保证变体依然音准、平衡。只有显式使用 `!length` 才会允许修改时长。
- `morph_sounds(a, b, t)`：在两个音色设计之间按比例 `t` 混合渐变。相同位置且相同引擎的层会逐参数插值；其余层则进行交叉淡化融合。
- 每次渲染后返回的声学分析会给出音高、LUFS 响度、峰值、明亮度（频谱质心）、起音、衰减，以及真机上最接近的三个采样。你可以据此定向调整，例如：“6 kHz 的明亮度对底鼓来说太刺耳了，把点击音头压低一些”。

## 常用音色配方

- **底鼓（Kick）：** 45–55 Hz 的 `analog` 正弦波，搭配 30–60 ms 内下潜 12–30 个半音的音高包络，衰减 200–1100 ms（808 需长衰减），再叠加极短的高通噪声点击（click）和少量过载（drive）。
- **军鼓（Snare）：** 180–220 Hz 的三角波鼓身搭配小幅音高下潜，加上 2–4 kHz 带通滤波的白噪声。用 `transient` 增强清脆冲击感。
- **拍手（Clap）：** 使用 `noise` 引擎，设置 `bursts` 3–4 次脉冲、`spacing` 8–12 ms，经过约 1.2 kHz 的带通滤波器，最后加一点短混响。
- **踩镲（Hats）：** 7 kHz 以上高通滤波的噪声叠加 `metal` 镲片层；闭镲衰减 30–60 ms，开镲 250–400 ms。
- **可在打击垫上准音演奏的贝斯：** 任意带明确音高的音源，配合 `root: auto` 与 `loop: auto`。自动识别出的根音能让设备按正确音程移调。
- **铺底（Pads）与弦乐：** 多声部失谐锯齿波（`voices` 4–5）、缓慢起音、低通滤波、合唱与混响，并开启 `loop: auto`。
- **录音纹理氛围：** 使用 `sample` 引擎的 `granular`（粒子）模式，设置较长粒子（150–300 ms）、适量 `spray` 与 `grain_pitch`，再挂上混响。非常推荐直接拿真机采样（`slot:N`）来尝试。
- **万物 Lo-Fi 化：** 挂载 `lofi` 效果器（10–12 bit，16–22 kHz 采样率）、用 `eq` 削减高频，再低电平铺一层 `vinyl crackle` 黑胶炒豆声。

## 采样（Sampling）

在可视化工作台的 Sample 标签页中：

- **录音（Record）：** 直接录制 EP-133 的 USB 音频输出。
- **内录（Bounce）Pattern：** koko.133studio 在真机上播放一遍 Pattern 并同步录音，录完后精确裁剪到对应小节长度并从第一击开始，上传时自动开启速度同步。
- **导入（Load）**本地音频文件。

所有编辑操作（裁剪、淡入淡出、倒放、标准化、变调、拉伸、转单声道）都以操作步骤列表形式记录，绝不修改原始录音。**切片（Chop）** 会按识别到的击打瞬态切分，或等分切割，前 12 个切片可直接依次上传到 12 个连续槽位。AI 也可以通过 `chop_source` 工具完成同样操作。

## 鼓组（Kits）

`make_kit(style)` 会按 A 组打击垫顺序（`.` `0` ENTER `1`–`9`）生成 12 个配套音色。可选风格包括 `808`、`909`、`lofi`、`acoustic`、`industrial` 和 `glitch`。传入 `upload=True` 会在后台将其批量上传至 12 个连续的空槽位中。上传完成后只需在真机上依次分配到对应打击垫即可：按住 `SOUND`，选定打击垫，然后用 `−` / `+` 调至对应槽位号。
