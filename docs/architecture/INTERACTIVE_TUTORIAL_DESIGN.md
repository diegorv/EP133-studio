# EP-133 交互式教程与 AI 硬件联动技术方案

> **上游文档。** 本文为 Loosand 的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 撰写，在此作为其设计记录保留。它描述的是上游项目的规划，而非本 fork 的规划；文中提到的部分路径和链接（如 `apps/site` 与 Vercel 部署工作流）在本仓库中已不存在。

- 文档日期：2026-11-29
- 关联架构：[WEB_FIRST_ARCHITECTURE.md](./WEB_FIRST_ARCHITECTURE.md) · [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md)
- 目标模块：`packages/hardware/`、`apps/studio/`（Tutorials / AI Coach）

> **模块拆分说明（2026-11-30）**：不依赖 AI 教练与 Remote MCP 的「1:1 官方教程 + 左真机联动」纯教程模块架构已独立整理至 [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md)。本文保留早期将教程与网页 AI 教练（BYOK）及工具动作卡结合的联动设想，供后续恢复 AI 路线时参考。

---

## 1. 设计目标与核心技术选型

EP-133 K.O. II 的面板丝印极简，大量核心操作依赖组合键（例如 `SHIFT + SOUND`、`SHIFT + ERASE`）与旋钮切换。纯文字或图文说明书需要用户在文字与机身之间反复对照，学习摩擦很高。本方案旨在将教程引导、AI 教练对话与 [packages/hardware/](../../packages/hardware/) 的 1:1 虚拟硬件面板打通，并支持连接真实硬件完成操作闭环。

在核心实现路线上，采用以下两项关键技术选型：

1. **交互载体选型：直接绑定 `packages/hardware` 1:1 DOM 活面板，而非静态图片叠加坐标热区**
   - 静态图片叠加透明百分比热区只能被动发光，屏幕画面定格、无法发声，也难以区分动作语义。
   - `packages/hardware` 已经使用 React + CSS 实现完整 1:1 硬件控件与可编程 Super Segment 屏幕，并已打通真实设备的选组、选 Pad、拍击音符与 MIDI Clock BPM 双向同步。将教程与 AI 高亮直接绑定到真实控件组件上，即可同时实现**按键动作区分、屏幕预期状态预览、双模发声（真机/浏览器）以及实机操作过关校验**。

2. **文本解析选型：前端确定性 Markdown 控件解析，而非强迫模型输出自定义语法**
   - 无论是静态 Markdown 教程还是 AI 教练的流式 SSE 输出，都不要求模型输出专有 XML 标签或自定义模板语法。
   - 前端在渲染阶段以纯确定性正则与双语别名表扫描正文中提及的按键、旋钮、打击垫区间与组合键，自动将其转换为可交互芯片（Inline Chip），并支持“点击常驻高亮 / 步骤行 Hover 联动 / 新回复自动预览”。这种解耦方式模型无关、流式输出不产生半截畸形标签，且教程文章与 AI 对话可共享同一套渲染引擎。

---

## 2. 总体联动架构

```mermaid
flowchart LR
  SRC["静态交互课 / 网页 AI 教练流式 Markdown"] --> PARSE["Layer 2: 确定性文本解析管线\n(中英别名 + 组合键/动作意图识别)"]
  PARSE --> UI["教学卡片 / 聊天气泡\n(内联键位 Chip · Hover 步骤行 · AI 动作卡)"]
  UI -- "悬停 / 点击" --> HW["Layer 3: packages/hardware 活面板\n动作语义高亮 (Hold/Press/Turn) + 预期屏幕预览 + 悬浮胶囊"]
  HW -- "点击虚拟垫 / 动作卡" --> TR["StudioTransport (Web MIDI / 本地服务器)"]
  TR -- "实机双向回传" --> VERIFY["Layer 4: 真机操作校验器\n(音符/选组/选Pad/BPM 自动过关打勾)"]
  VERIFY --> UI
```

---

## 3. 四层核心设计

### 3.1 Layer 1：硬件控件语义注册表（绑定真实组件）
直接在 `packages/hardware` 中为每个物理控件注册规范化 `HardwareControlId` 与**中英文双语别名表**，统一作为教程渲染与 AI 对话解析的单一数据源：
- **功能键与模式键**：`SHIFT`（别名：`偏移`, `shift`）、`MAIN`（`主界面`）、`SOUND`（`音色`）、`RECORD`（`录音`）、`PLAY`（`播放`）、`TEMPO`（`速度`）、`ERASE`（`擦除`）、`SAMPLE`（`采样`）、`FX`（`效果器`）、`COMMIT`（`提交`）、`MINUS`（`-`, `减号`）、`PLUS`（`+`, `加号`）、`GROUP_A..D`（`GROUP A..D`, `A组..D组`）、`TIMING`、`OUTPUT` 等。
- **旋钮与推子**：`KNOB_X`（`BPM`, `X`, `橙色旋钮`）、`KNOB_Y`（`METRONOME`, `Y`, `灰色旋钮`）、`VOLUME`（`音量`）、`FADER`（`推子`, `FADER-SLIDER`）。
- **12 打击垫**：`PAD_DOT`（`.`）、`PAD_0`（`0`）、`PAD_ENTER`（`ENTER`）、`PAD_1`..`PAD_9`（支持区间展开，如 `PAD 1-9` / `1-9`），同时支持按当前组上下文映射 `A.` / `C1` 等具体 Pad。
- **屏幕与物理接口区域**：`SCREEN`（Super Segment 屏幕）、`USB`、`MIDI_IN`、`MIDI_OUT`、`SYNC_IN`、`SYNC_OUT`、`AUDIO_IN`、`AUDIO_OUT`。

### 3.2 Layer 2：确定性 Markdown 解析与触发管线
前端通过 `annotateHardwareControls` → `MarkdownControlRenderer` → `resolveHardwareActions` 三步完成纯前端识别与绑定：
1. **安全扫描保护**：`annotateHardwareControls(text, locale)` 在正文扫描阶段跳过围栏代码块（```` ``` ````）、行内代码（`` `...` ``）、Markdown 链接（`[...](...)`）等非正文区域，避免代码片段被误识别。
2. **中英混合与动作意图识别**：
   - 支持标准英文键名、组合键连接符（`+`、`&`、`/`、`,`、`和`）以及中文别名（如 `按住 SHIFT + SOUND`、`拧动 橙色旋钮`、`敲击 PAD 1-4`）；
   - 根据前置动词自动推断 `ControlActionIntent`：`按住` / `hold` → `'hold'`；`旋转` / `拧` / `turn` → `'turn'`；其余点按或默认 → `'press'`。
3. **三类联动触发**：
   - **内联按键 Chip 点击**：命中 ≥1 个控件后渲染为橙色等宽可点芯片（悬停显示虚线下划线与提示），点击后常驻高亮对应单键或组合键，直至再次切换或关闭；
   - **教程/AI 步骤行 Hover**：渲染结构化步骤列表时，为每步绑定 `onMouseEnter` / `onMouseLeave`，鼠标滑过某一步自动点亮该步骤所有关联控件与预期屏幕提示，移开后恢复；
   - **新 AI 回复 5 秒自动预览**：收到完整 AI 回复后自动点亮回复中提及的核心控件预览 5 秒，超时自动清除；若用户期间手动点击过芯片或面板，则自动取消清除定时器。

### 3.3 Layer 3：动作语义化高亮 + 虚拟屏幕预期预览
在 `packages/hardware/src/ep133.css` 与面板组件上增加轻量状态样式，解决组合键“分不清怎么按、不知道屏幕该变成什么”的问题（且不压暗未选中的机身区域）：
- **四态高亮视觉区分**：
  - `press`：醒目橙色边框脉冲 + 扩散波纹圈（提示点击/敲击）；
  - `hold`：实心高亮锁框 + `HOLD` 小角标（在组合键中明确区分需要持续按住的键与点按的键）；
  - `turn`：旋钮外圈旋转弧线动效（提示旋转调参）；
  - `verified`：真机实际操作命中后的完成态反馈闪光（与现有真机蓝色选中态 `.device-selected` 协调共存）。
- **底部引导胶囊条**：有控件处于高亮态时，在面板底部弹出悬浮胶囊提示条（例如 `HOLD SHIFT + PRESS SOUND`），展示当前高亮组合并支持一键清除。
- **Super Segment 屏幕“预期预览”叠加**：
  - 当用户悬停教程步骤或点击教学芯片时，左侧 `Ep133Screen` 可切换进入**教学预览态**（角落标注 `PREVIEW`，展示该步完成后的预期显示，例如系统设置 `111`、项目 `P.09`、模式 `SND`），结束预览后立即恢复为真机或工作台实时画面，不污染实际状态。

### 3.4 Layer 4：真机双向闭环与可执行动作卡
依托现有 `StudioTransport` 的双向事件（`device_pad_hit`、`device_selection`、`device_transport`）与命令接口，形成完整实机闭环：
1. **交互教程步进校验器（Hardware Verification）**：
   - 教程步骤可声明 `verify` 校验规则：
     - `{ kind: "select_group", group: "A" }` → 监听真机选中 A 组即自动完成打勾；
     - `{ kind: "select_pad", pad: "C." }` → 监听真机选中 `C.` 即自动过关；
     - `{ kind: "hit_pad", pad: "A.", count: 4 }` → 用户在桌上实机连拍 4 下底鼓即过关；
     - `{ kind: "bpm_target", min: 90, max: 96 }` → 监听 `device_transport.bpm` 落入目标区间即过关。
   - **无真机兜底**：未连接物理设备时，直接在左侧 1:1 虚拟面板点击对应按键/打击垫同样触发教程校验并由浏览器合成器发声。
2. **AI 回复内的安全动作卡（Action Chips）**：
   - 除按键高亮指路外，网页 AI 教练通过 Tool Calling（与现有 MCP 工具集语义同构）可在回复底部附带可执行动作按钮：
     - 只读/试听类（直接执行）：如 `▶ 在机器上试听这段 4 小节节奏`、`🔍 打开 Device 视图检查 Pad`；
     - 写入硬件类（必须二次确认）：如 `⚙ 一键把 D. 设为 ch5 并开启 key 模式`。

---

## 4. 核心 TypeScript 数据契约草案

可在 `packages/hardware` 与 `apps/studio` 之间共享如下核心契约类型：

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
  mainText?: string;       // 例如 "111" / "SND" / "P.09"
  activeMode?: "SOUND" | "MAIN" | "TEMPO" | "FX" | "KEYS" | null;
  caption?: string;        // 一句话说明屏幕上应该出现什么现象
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

## 5. 分阶段实施路线与验收标准（T1–T4）

| 阶段 | 交付内容 | 验收门禁 |
| :--- | :--- | :--- |
| **T1：控件注册表与高亮状态层** | 在 `packages/hardware` 建立 `HARDWARE_CONTROLS` 中英别名表，为所有按键/旋钮/打击垫接入 `highlightIntent`（`press` / `hold` / `turn` / `verified`）与底部引导胶囊；支持 `Ep133Screen` 教学预览叠加 | 单元面板可独立受控同时高亮多键，动画与真机蓝色选中态（`.device-selected`）互不遮挡冲突 |
| **T2：确定性解析管线与图文联动** | 实现 `annotateHardwareControls` + `resolveHardwareActions` + `MarkdownControlRenderer`；为教程步骤列表加 `onMouseEnter/Leave` 联动与 5 秒自动预览定时器 | Vitest 单测覆盖英文/中文别名、组合键（`SHIFT + SOUND`）、区间（`PAD 1-9`）、代码块屏蔽（代码块内大写不被误解析） |
| **T3：真机/虚拟双模教程校验引擎** | 重构扩展现有新手 5 课体系：补充实机引导课（如“连接 USB → 备份 → 系统设 111 通道 → 分 Pad 弹和弦 → 拧 FX 混响”），接通 `usePadsStore` / `useDeviceStore` 实机回传自动过关 | 插真机按下指定组/Pad 可实时完成并自动进下一步；未接硬件时点击虚拟面板同样可走通全流程 |
| **T4：网页 AI 教练与动作芯片** | 接入浏览器端 AI 教练对话侧栏（BYOK），流式回复自动走 T2 高亮管线，并将试听/改 Pad/检查记谱封装成带确认的安全动作卡调用 `StudioTransport` | 对话中提问操作问题时，流式回答完即自动亮键引导，点击芯片高亮不漂移，执行写设备动作前有明确确认 |
