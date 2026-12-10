# koko.133studio 整体设计打磨与 UI 架构重构规范

> **上游文档。** 本文为 Loosand 的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 撰写，在此作为其设计记录保留。它描述的是上游项目的规划，而非本 fork 的规划；文中提到的部分路径和链接（如 `apps/site` 与 Vercel 部署工作流）在本仓库中已不存在。

- 文档日期：2026-11-30
- 适用仓库：[Loosand / EP133-studio](https://github.com/Loosand/EP133-studio)
- 参考物料目录：`.local/ko2-reference/`（本地参考物料，已在 `.gitignore` 排除，含 Teenage Engineering 官方 EP-133 K.O. II 4K 硬件摄影图、402 个官方 SVG、EP Sample Tool 界面与计算样式、OS 2.5 操作矩阵与段码屏规范）

### 完整规格文档索引

| 子文档 | 涵盖阶段 | 核心内容 |
| :--- | :--- | :--- |
| [01 · UI-SDK 地基、Tailwind v4 与 Motion 动效规范](./design-polish/01-UI-SDK-TAILWIND-MOTION-SPEC.md) | **Phase 0** | `@theme` 令牌单源化、`@ep133/ui` 组件补齐清单（含 `@ui-sdk/react` 与硬件仪器原语）、漂移与老式 CSS 逐文件清退、`motion` 规范与性能红线 |
| [02 · EP-133 K.O. II 1:1 真机组件与硬件状态机规范](./design-polish/02-EP133-HARDWARE-1TO1-SPEC.md) | **Phase 0 + Phase 1** | `@ep133/hardware` 合并双端单源架构、4K 真机 1:1 比例/材质/3D 旋钮/凹槽键帽还原、OS 2.5 模式状态机与段码屏联动 |
| [03 · 壳层与四大工作台精细化打磨规范](./design-polish/03-WORKBENCHES-AND-SHELL-SPEC.md) | **Phase 1–4** | 顶栏减负与 `InstrumentSection`、节拍音序器双向联动、音色工作台仪器化与 Sample Tool 融合、编曲与设备设置精修、全站收口 |

---

## 1. 目标与工程设计原则

本项目的目标是把 koko.133studio 从「能用的硬件伴侣工具」打磨为**手感、视觉、交互逻辑都接近一台真实 Teenage Engineering EP-133 K.O. II 的精致乐器工作站**——不仅主机面板本身做到 1:1 真实还原，节拍音序、音色合成、采样管理、Song 编曲与设备设置也必须贯彻同一套精密工业设计语言。

为确保后续实施过程不继续累积历史债与视觉分裂，所有改造严格遵守以下四项工程原则：

1. **真机级精致度（Hardware-Grade Craft）**
   - 机身比例、材质质感、键帽倒角、旋钮法兰、推子槽道、段码屏 66 图标状态机与组合键逻辑，统一对齐 `.local/ko2-reference/` 的官方原图与 OS 2.5 手册，不做“扁平贴纸风”。
   - 周边工作台摒弃“粗黑框堆叠 + 默认网页表单”的后台工具箱感，转向精密硬件控制面（细线分层、工程网格底纹、克制的 TE 橙焦点、无截断双语排印）。
2. **`@ui-sdk/react` + `@ep133/ui` 为唯一组件地基**
   - 凡属标准 UI 交互原语（按钮、切换器、滑块、数值输入、选择框、弹出层、悬浮提示、抽屉、对话框、文件选择、滚动区、Toast、全局快捷键），必须建立在 `@ui-sdk/react` 的无头状态机与无障碍能力之上，并**统一经 `@ep133/ui` 抽象输出**。
   - 严禁在业务组件中绕过 `@ep133/ui` 直接导入 `@ui-sdk/react/*`，也严禁裸写原生 `<input>` / `<select>` 或重复发明带键盘/焦点/定时逻辑的手写交互 Hook。
3. **Tailwind CSS v4 为唯一主力样式方案（Tailwind-First）**
   - 全面清退老式独立 `.css` 样式表与语义前缀类名（`ko-*`、`beat-*`、`song-*`、`ep-*`），全部组件布局、变体与响应式状态统一使用 Tailwind v4 原子类 + `@theme` 设计令牌 + `cva` / `cn()` 表达。
   - CSS 文件仅保留入口层 `@theme` 令牌与极少数无法用原子类表达的硬件材质底纹或 SVG 专用规则。
4. **`motion`（`motion/react`）统一驱动动效**
   - 引入 `motion` 作为全局动效引擎，统一处理键帽按压回弹、Tab / SegmentedControl 共享指示条（`layoutId`）、Drawer / Popover / Tooltip / Toast 进出场、以及可交互反馈；淘汰手写 `@keyframes` 与零散 CSS `transition`。
   - 对 60fps 音频频谱、步进播放头与实时 VU 表等高频数值路径，严禁触发 React 重排或昂贵布局动画，保持零抖动渲染。

---

## 2. 现状 UI 代码盘点与漂移清单

经对 `packages/ui`、`packages/hardware`、`apps/studio` 与 `apps/site` 的全面盘点，当前存在 **5 类明确的代码与设计漂移**，必须在动手大规模精修前先对齐并清理：

### 2.1 漂移一：EP-133 硬件本体双份 JSX + 三份 CSS 严重分裂

| 层面 | 当前文件 | 规模 | 问题说明 |
| :--- | :--- | :--- | :--- |
| **Studio 硬件面板** | `apps/studio/src/components/beat/Ep133Unit.tsx` | 1,145 行 | 在 Studio 内部单独实现整机外壳、旋钮、推子、Pad 与交互状态 |
| **官网 Hero 硬件面板** | `apps/site/src/components/HeroEp133Unit.tsx` | 1,079 行 | 复制了一份几乎平行的 EP-133 硬件渲染，与 Studio 演进脱节 |
| **共享硬件包** | `packages/hardware/src/ep133-screen.tsx` | 353 行 | `@ep133/hardware` 目前只抽出了 `Ep133Screen` 与 `SCREEN_LAYERS`，未承接整机外壳与物理控件 |
| **硬件样式三处割裂** | `packages/hardware/src/ep133.css`（853 行）<br>`apps/studio/src/styles/ep133-panel.css`（713 行）<br>`apps/site/src/styles/ep133.css`（252 行） | **共 1,818 行** | 同一台设备被三份 CSS 层层覆盖（`.ko-unit` / `.ep-unit` 等），局部微调极易在两端产生视觉漂移 |

> **治理目标**：将 `Ep133Unit` 与其物理控件原语彻底收敛至 `@ep133/hardware` 单一真源，Studio 与 Site 仅传入状态与回调；三份手写 CSS 全部消解并随组件转为 Tailwind v4。

### 2.2 漂移二：老式手写 CSS 规模膨胀（共 2,640 行，171 处自定义前缀类）

当前仓库中存在 8 个 CSS 文件（合计 **2,640 行**），业务组件中存在 **171 处** `ko-*`、`beat-*`、`song-*`、`ep-*` 老式类名：

| CSS 文件 | 行数 | 当前职责 | 收敛与清退策略 |
| :--- | :---: | :--- | :--- |
| `packages/hardware/src/ep133.css` | 853 | `Ep133Screen` 与旧版 `.ko-*` 样式 | 改写为 Tailwind v4 类，极少量 SVG 描边/段码遮罩规则内联或精简保留 |
| `apps/studio/src/styles/ep133-panel.css` | 713 | Studio 端面板覆写、Pad、Fader、旋钮样式 | **删除**；全部随 `@ep133/hardware` 迁移至 Tailwind v4 |
| `apps/studio/src/styles/beat.css` | 326 | `StepGrid`、`PatternList`、`ScoreView` 等样式 | **删除**；全部迁移至对应组件的 Tailwind v4 类 |
| `apps/studio/src/styles/song.css` | 301 | `SongArranger`、`SongExportPanel` 样式 | **删除**；全部迁移至对应组件的 Tailwind v4 类 |
| `apps/site/src/styles/ep133.css` | 252 | 官网 `HeroEp133Unit` 专用硬件样式 | **删除**；统一使用 `@ep133/hardware` |
| `apps/studio/src/styles/index.css` | 92 | Studio 入口样式、壳层高度规则、`.np-stripe` 动画 | 保留精简入口（`@import "tailwindcss"` + `@ep133/ui/tokens.css` + 点阵底纹）；移除重复 `@theme` 覆写、移除 `@keyframes np-stripe`、壳层约束尽量用 Tailwind 类表达 |
| `apps/site/src/app/globals.css` | 57 | 官网入口样式、`.ep-grille` 与独立 `@theme` 覆写 | 移除冲突 `@theme` 与 `.ep-grille`，复用 `@ep133/ui/tokens.css` 与 `@ep133/hardware` |
| `packages/ui/src/tokens.css` | 46 | 设计系统单一令牌源 | 扩充并收口为全站唯一 `@theme` 令牌源 |

### 2.3 漂移三：设计令牌双端覆写（Token Drift）

对比 `packages/ui/src/tokens.css`、`apps/studio/src/styles/index.css` 与 `apps/site/src/app/globals.css`，三处各自定义了不同的 `@theme` 值，导致同一组件在 Studio 与 Site 下呈现不同阴影、背景与字体：

- **阴影漂移**：`packages/ui/src/tokens.css` 定义了柔和精密阴影 `--shadow-te: 0 1px 2px rgba(24,22,20,0.05), 0 14px 32px -18px rgba(24,22,20,0.18)`，但 `apps/studio/src/styles/index.css` 将其硬覆盖成了粗硬块阴影 `--shadow-te: 5px 5px 0 var(--color-te-ink)`，这正是当前 Studio 看起来偏“粗黑框硬切”的直接原因之一。
- **底色与文字色漂移**：`apps/site/src/app/globals.css` 单独覆盖了 `--color-ground: #eceae3`、`--color-paper: #faf9f6`、`--color-te-muted: #75737b`，与 `tokens.css` 的 `#e6e3dc` / `#f8f7f3` / `#86848b` 不一致。
- **字体栈漂移**：`apps/studio/src/styles/index.css` 覆写的 `--font-sans` 漏掉了 `"PingFang SC"` 与 `"Noto Sans SC"`，而 `tokens.css` 与 `globals.css` 均已包含中文字体回退。

> **治理目标**：只允许 `packages/ui/src/tokens.css` 定义基础语义令牌，删除 `apps/studio/src/styles/index.css` 与 `apps/site/src/app/globals.css` 中的重复 `@theme` 覆盖。

### 2.4 漂移四：绕过 `@ep133/ui`、裸写表单控件与手写状态 Hook

在 `apps/studio/src` 盘点出以下“绕过或未用足 `@ui-sdk/react`”的实例（`packages/ui` 已安装 `@ui-sdk/react@0.1.0-beta.19`，该包实际提供了 50+ 原语，但目前只封装导出了 14 个）：

1. **业务层直接导入 `@ui-sdk/react`（绕过 `@ep133/ui`）**：
   - `apps/studio/src/components/ui/hover-tip.tsx` → 直接使用 `@ui-sdk/react/tooltip`
   - `apps/studio/src/components/ui/term-tip.tsx` → 直接使用 `@ui-sdk/react/popover`（且额外手写了 `useState(false)` 做 `pinned` 状态）
   - `apps/studio/src/components/ui/toast.tsx` → 直接使用 `@ui-sdk/react/toast`
   - `apps/studio/src/components/beat/StepGrid.tsx` → 直接使用 `@ui-sdk/react/popover`
2. **业务层裸写原生 `<input>`**：
   - `apps/studio/src/components/shell/RemoteMcpDrawer.tsx`（L178，裸 `<input type="url">`）→ 应使用 `@ep133/ui` `<Input>`
   - `apps/studio/src/components/shell/SampleBankDrawer.tsx`（L327，裸 `<input type="search">`）→ 应使用 `@ep133/ui` `<Input>`
   - `apps/studio/src/components/sounds/SampleLibrary.tsx`（L642）、`SampleTab.tsx`（L205）、`OfficialArchiveReviewCard.tsx`（L114）裸 `<input type="file">` → 应统一封装 `@ui-sdk/react/file-input` 到 `@ep133/ui` `<FileInput>`
3. **业务层裸写 `<button>` 与手写 Hook**：
   - `Ep133Unit.tsx` 与 `StepGrid.tsx` 存在大量原生 `<button>`：其中标准 UI 触发器（如面板操作按钮、模式切换、Step 菜单触发）应收敛为 `@ep133/ui` `<Button>` / `<Toggle>`；而真实设备按键与打击垫应在 `@ep133/hardware` 中抽象为专用物理控件原语（`HardwareKeycap`、`HardwarePad`）。
   - `apps/studio/src/components/shell/use-global-shortcuts.ts` 手写 `window.addEventListener("keydown")` 与 `isEditableTarget` 判断 → 应评估迁移至 `@ui-sdk/react/shortcuts`（与 `Popover` / `Dialog` / `Menu` 层级上下文自然兼容）。
   - `apps/studio/src/components/sounds/use-confirm-action.ts` 手写二次点击计时器 → 危险硬件写入/删除动作统一结合 `@ui-sdk/react/alert-dialog` 或 `@ep133/ui` 确认原语处理。
   - **未充分启用的 `@ui-sdk/react` 原语**：`number-input`（替代音高/时长/ATK/REL/BPM/槽位数字手写微调）、`switch`、`toolbar`、`scroll-area`、`meter`（VU/CPU/采样内存占用）、`separator`、`dialog` / `alert-dialog`、`tooltip`、`toast`、`file-input`、`gesture`。

### 2.5 漂移五：手写 CSS 动画与零散过渡

当前动效分散在手写 CSS 中，与状态和交互语义脱节：

- `apps/studio/src/styles/index.css`：`@keyframes np-stripe`（`NowPlayingBar` 进度条纹动画）
- `packages/hardware/src/ep133.css`：`@keyframes ko-svg-flash`、`@keyframes ko-led-pulse`，以及旋钮/键帽零散的 CSS `transition`
- `apps/studio/src/styles/song.css`：零散的 `transition: opacity 0.1s`

> **治理目标**：全部收敛为 `motion/react`（通过 `@ep133/ui` 提供的 `MotionConfig` 与统一动效变体/物理参数预设），清除手写 `@keyframes`。

---

## 3. 目标分层架构与组件体系

```mermaid
flowchart TD
    SDK["@ui-sdk/core + @ui-sdk/react (无头状态机 / A11y / 浮层 / 快捷键)"]
    Motion["motion/react (弹簧物理动效 / layoutId / AnimatePresence)"]
    TW["Tailwind CSS v4 + @ep133/ui/tokens.css"]

    SDK --> UI
    Motion --> UI
    TW --> UI

    UI["@ep133/ui (唯一标准 UI 与仪器基础控件库)"]
    HW["@ep133/hardware (唯一 EP-133 K.O. II 真机与物理交互组件)"]

    UI --> HW
    Motion --> HW
    TW --> HW

    UI --> Studio["apps/studio (节拍 / 音色 / 编曲 / 设备工作台)"]
    HW --> Studio
    UI --> Site["apps/site (官网 / 交互演示)"]
    HW --> Site
```

### 3.1 `@ep133/ui` 补齐与升级清单

#### A. 基于 `@ui-sdk/react` 封装的标准 UI 原语（全站严禁绕过）

| 组件 | 底层 `@ui-sdk/react` 模块 | 核心职责与视觉收敛 |
| :--- | :--- | :--- |
| `Tooltip` | `@ui-sdk/react/tooltip` | 替代业务层直接引用的 Tooltip，支持 `motion` 进出场，收敛 `HoverTip` |
| `Toast` / `Toaster` | `@ui-sdk/react/toast` | 替代 `toast.tsx` 中裸用的 Toast 原语，提供统一状态图标、进出场弹性动效 |
| `Dialog` / `AlertDialog` | `@ui-sdk/react/dialog`, `alert-dialog` | 用于危险硬件操作确认（格式化、删除项目、覆写槽位）、工程导入导出弹窗 |
| `NumberInput` | `@ui-sdk/react/number-input` | 用于 BPM、Swing、Bars、ATK/REL、Midi Channel、Sample Slot 等精密数值输入与步进 |
| `Switch` | `@ui-sdk/react/switch` | 用于监听开关、循环开关、自动量化、专业/新手模式切换 |
| `FileInput` | `@ui-sdk/react/file-input` | 替代所有隐藏 `<input type="file">`，统一本地 WAV/AIFF/FLAC 与 `.pak`/`.ppak` 上传与拖拽区 |
| `Toolbar` | `@ui-sdk/react/toolbar` | 用于 Topbar 走带区、StepGrid 画笔工具栏、SoundDesigner 操作栏，自动管理方向键焦点游走 |
| `ScrollArea` | `@ui-sdk/react/scroll-area` | 替代手写 `.thin-scroll`，提供一致的精密细滚动条与视口遮罩 |
| `Meter` | `@ui-sdk/react/meter` | 用于采样 128 MB 内存条、输入电平、步进力度条 |
| `Separator` | `@ui-sdk/react/separator` | 统一细线分隔，取代各处不一致的 `border-*` 拼凑 |
| `Tabs` / `SegmentedControl` | `@ui-sdk/react/tabs`, `segmented-control` | 叠加 `motion` `layoutId` 滑块指示，保留键盘与无障碍状态机 |

#### B. 硬件仪器风扩展原语（供工作台参数区替代裸滑块）

| 控件 | 用途 | 交互与动效要求 |
| :--- | :--- | :--- |
| `Knob`（精密旋钮） | 合成器 CutOff / Resonance / Drive / Pan / Detune 等 | 上下拖拽调参、按住 `Shift` 0.1x 细调、双击复位、滚轮微调；外圈 SVG 刻度弧 + 实时数值读数；基于 `@ui-sdk/react` 指针/数值辅助 |
| `Fader`（精密推子） | 混音电平、Send FX、ADSR 竖向推子群 | 凹槽轨道 + 刻度线 + 实体推帽，支持 `Shift` 微调与双击归零 |
| `InstrumentSection` | 替代目前粗黑框堆叠的 `ModuleCard` | 细线边框（`1px` 柔和工程线）、编号徽标（`01`、`02`）、可折叠头部、干净的呼吸留白 |
| `StatusPill` | 连接状态、播放模式、同步状态、精简中文提示胶囊 | 替代大段英文提示块，提供可点击展开的诊断 Popover |

### 3.2 `@ep133/hardware` 唯一真机组件架构

将 `apps/studio/src/components/beat/Ep133Unit.tsx` 与 `apps/site/src/components/HeroEp133Unit.tsx` 合并重构为 `@ep133/hardware` 下的模块化组件树：

- `<Ep133Unit />`：整机总装容器，严格按真机 `240 × 176 mm` 长宽比与上下双区比例排版
- `<Ep133TopBar />`：顶部 6 接口铭牌（`OUTPUT` / `INPUT` 橙块 / `SYNC` / `MIDI` / `USB` / `POWER`）与右上角突出橙色电源拨钮 + 12×12 景深扬声器开孔矩阵
- `<Ep133Screen />`：玻璃感段码 LCD（含 66 图标状态、3 位 7 段码、X/Y 环形电平、4 色 VU 柱，内置未亮暗刻底纹与玻璃斜向反光）
- `<Ep133Knob />`：X（橙）/ Y（黑）/ VOLUME（白）真机 3D 旋钮（底座法兰 + 灰色立柱 + 高光顶盖 + 旋转指针线，支持指针拖拽旋转与 `Shift` 微调）
- `<Ep133Fader />`：真机左侧推子（深凹槽道 + 中线刻度 + 实体推帽 + 12 参数刻度提示）
- `<Ep133Keycap />` / `<Ep133Pad />`：支持多种真机键帽规格（橙色 `RECORD`/`SAMPLE`、浅灰 `A-D`/`-/+`/`SHIFT`/`ERASE`、深炭黑数字打击垫 `0-9/./ENTER`），带真实按压下沉 `motion` 动画与顶部 LED 指示点

### 3.3 `motion` 动效规范

- 在根壳层包裹 `<MotionConfig reducedMotion="user">`，尊重系统减弱动效偏好。
- 统一定义 `@ep133/ui` 动效常量（避免各处硬编码时间与贝塞尔曲线）：
  - **机械键帽反馈（Tactile Press）**：`whileTap={{ y: 1.5, scale: 0.985 }}`，高刚度低延迟弹簧（`stiffness: 650, damping: 32`），既有按键击发手感又不拖泥带水。
  - **状态切换滑块（Segmented / Tabs）**：使用 `layoutId` 共享布局动画（`stiffness: 480, damping: 34`）。
  - **浮层与抽屉（Drawer / Popover / Tooltip / Toast）**：配合 `@ui-sdk/react` 的打开状态使用轻快阻尼入场/退场，避免僵硬瞬显。
  - **高频实时音频/步进链路**：Step 播放头高亮、VU 电平柱、波形/频谱 Canvas 保持直接状态/Canvas 绘制，不挂 React 重布局动画。

---

## 4. 基于官方物料的 1:1 视觉与交互打磨规范

对照 `.local/ko2-reference/` 中的官方素材，各部分精细化标准如下：

### 4.1 配色与表面材质系统（对标 `front-top-view-lit.jpg` & `design-tokens.md`）

- **工作台大环境**：延续工程网格/点阵纸张基底（`#E6E3DC` / `#F1F2F2`），模块卡片用克制的浅灰微线分隔与轻微层次阴影，**不再使用 `5px 5px 0` 的粗重黑框阴影**。
- **TE 品牌高光橙（`#F05A24` / `#F15A22`）**：仅留给核心激活状态、录音布防、`INPUT`/`SAMPLE`/`RECORD`、X 旋钮与关键 CTA，做到一眼聚焦，不淹没画面。
- **EP-133 机身双色涂装**：
  - 上面板：暖白哑光面板（`#E4E3DF`），左上印 `K.O. II` 与橙色日文 `サンプラー` 及 `128 MB SAMPLER COMPOSER`（支持与真机一致的细腻压印/丝印层级）。
  - 下操控面板：真机**喷砂中灰面板（`#A8AAA9` 金属微颗粒质感）**，恢复真机与浅白键帽、炭黑打击垫、橙色旋钮之间的强烈对比度。
  - 丝印与引导线：`BPM — METRONOME`、`GAIN`、`SWING` 引线及 Pad 上方 `LEVEL / PITCH / TIME / LPF / HPF / →FX / ATK / REL / PAN / TUNE / VEL / MOD` 精准对齐（对应 `pads-top-closeup.png` 与 `xy-knobs-and-lit-lcd.jpg`）。

### 4.2 真机操控与 OS 2.5 状态机闭环（对标 `controls-and-workflow.md` & `lcd-states.md`）

1. **核心模式切换**：`MAIN` / `SOUND` / `TEMPO` / `KEYS` / `FADER` / `SAMPLE` / `TIMING` / `FX` / `ERASE` / `SHIFT` 状态在真机上可点按/组合操作，段码屏中央 3 位数字与周边图标同步切换：
   - `MAIN`：显示当前小节.拍.步进（如 `1.1.1`），点亮 `MAIN` + 活动 `GROUP A-D` + `BAR`/`TIC`。
   - `TEMPO`：显示 BPM 整数/小数，连按支持 Tap Tempo，拖转 X 旋钮实时调 BPM（60–180），Y 调节拍器音量；`SHIFT + TEMPO` 切 `LOOP` 模式。
   - `TIMING`：X 选步进网格（1/1 ~ 1/32），Y 调 Swing，段码屏点亮 `SWING` 与 `QUANTIZE/FREE`。
   - `FADER`：`FADER + Pad` 切换 12 项调制参数并亮起对应 Pad LED，拖动推子在段码屏四级 Fader 指示条与 X/Y 环上给出实时反馈。
   - `SOUND` / `KEYS` / `FX`：点击 Pad 按对应音色/音阶发声，支持键盘触发与硬件 MIDI 双向高亮。

### 4.3 四大工作台精细化要求

1. **节拍工作台（Beat Workbench）**
   - 左侧真机与右侧音序器双向联动：切换 Group、点击 Pad、修改 BPM/Swing/Grid、播放步进头，真机 LCD 与 Pad LED 同步反应。
   - 音高轨（如 `jbass` / `wurli` / `flute`）从纯文本编辑升级为直观的紧凑音高步进交互/微调弹层（基于 `@ep133/ui` Popover + NumberInput）。
   - 把底部大块英文 MIDI 通道冲突提醒，收拢为可交互的中文状态胶囊（如「3 个音轨与打击垫音符重叠 · 点击处理」），不占用音序器主体视口。
2. **音色工作台（Sound Designer & Sample Library）**
   - **合成器参数面板仪器化**：彻底重构目前一长列细长滑块与中文标签截断的问题，改为按引擎/电平音高/包络/滤波分组的精密旋钮与垂直推子阵列，确保所有中英文标签完整清晰。
   - **波形/频谱/ADSR 视窗精修**：保持暗底仪器示波器风格，补齐更清晰的网格刻度与包络联动视觉反馈。
   - **Sample Library 融入 EP Sample Tool 设计语言**：吸收 `.local/ko2-reference/ui-and-design/sample-tool-disconnected.png` 的表格刻度感与右侧书签式分类索引（`KICK / SNARE / CYMB / PERC / BASS / MELOD / LOOP / USER / SFX`），统一由 `@ep133/ui` `Input`、`FileInput`、`Meter` 驱动。
3. **编曲工作台（Song Arranger）**
   - 强化 Timeline 的乐器感：加入清晰的小节标尺、实时播放头、更克制的 TE 配色区块、循环次数步进（`NumberInput` 风格）以及与真机 `COMMIT` / `Song List` 一致的概念衔接。
   - 整理下部“可用段落”与右侧“导出与存档”的视觉权重，消除表格生硬感。
4. **设备与设置（Device & System）**
   - 对照 `midi-system-and-specs.md` 与 `SYSTEM` 设置项规范重整布局：128 MB 采样内存条（`Meter`）、Web MIDI 端口与通道设置（`Select` / `Switch`）、MIDI 监视器流与 `.pak`/`.ppak` 备份恢复面板全部采用同一套精密仪器卡片规范。
5. **顶栏与导航壳层（Topbar & Shell）**
   - 精简顶栏按钮密度：用清晰的分组（品牌 + 四大工作台 Tab ｜ 走带核心区 ｜ 设备连接 + 辅助抽屉/语言/新手模式）取代目前一字排开 15+ 按钮的拥挤感；Tab 使用 `motion` 指示条。

---

## 5. 分阶段实施路线图（Phase 0 → Phase 4）

### Phase 0：前置整理与清除漂移（地基工程，不混改业务功能）
1. **引入 `motion` 并建立 `@ep133/ui` 动效与令牌单源**
   - 在 `packages/ui` 与 `apps/studio` / `apps/site` 安装 `motion`，清理 `apps/studio/src/styles/index.css` 与 `apps/site/src/app/globals.css` 对 `@theme` 的冲突覆写。
2. **补齐 `@ep133/ui` 对 `@ui-sdk/react` 的完整封装与仪器控件**
   - 补齐 `Tooltip`、`Toast`、`Dialog`/`AlertDialog`、`NumberInput`、`Switch`、`FileInput`、`Toolbar`、`ScrollArea`、`Meter`、`Separator`。
   - 新增硬件仪器控件：`Knob`、`Fader`、`InstrumentSection`、`StatusPill`。
3. **清理业务层绕过行为与重复硬件实现**
   - 清理 `apps/studio` 中 4 处直接 import `@ui-sdk/react/*` 与 5 处裸 `<input>`；将 `use-global-shortcuts.ts` 评估迁移至 `@ui-sdk/react/shortcuts`。
   - 将 `Ep133Unit` 与 `HeroEp133Unit` 合并收敛为 `@ep133/hardware` 唯一实现。
   - 将 `beat.css`、`song.css`、`ep133-panel.css`、`apps/site/src/styles/ep133.css`、`packages/hardware/src/ep133.css` 改写为 Tailwind v4 并删除冗余 CSS 文件，清除所有手写 `@keyframes`。

### Phase 1：全站视觉基准升级 + EP-133 真机本体 1:1 精雕
- 重做顶栏 `Topbar`、`ViewLayout` 与 `InstrumentSection` 卡片基准，建立高精度的 TE 精密仪器视觉基调。
- 对照 4K 硬件原图完成 `<Ep133Unit />` 1:1 视觉重塑（双色喷砂机身、扬声器开孔景深、顶部 6 接口色块与电源拨钮、3D X/Y/VOLUME 旋钮、凹槽键帽、玻璃反光段码屏）。
- 落地真机鼠标拖拽旋钮/推子、`Shift` 微调、`motion` 物理按压手感与 OS 2.5 模式状态机。

### Phase 2：节拍与音序器工作台精修
- 重构 `StepGrid`、`PatternList`、`ScoreView`、`PianoStrip`：统一 Tailwind v4 + `@ep133/ui` 控件，重做音高步进交互与中文 MIDI 冲突胶囊，打通与左侧真机 LCD/LED/按键的双向联动。

### Phase 3：音色与采样工作台精修
- 用 `Knob` / `Fader` / `SegmentedControl` / `NumberInput` 重构 `SoundDesigner` 参数区，消除截断与长列表拥挤感。
- 重做 `PadMapPanel` 与 `SampleLibrary`，融入官方 EP Sample Tool 分类索引与槽位视觉风格。

### Phase 4：编曲、设备设置与全站收口
- 精修 `SongArranger`、`SongExportPanel` 与 `Device` 面板群（设备身份、MIDI 监控、快照备份、`SYSTEM` 设置项）。
- 统一中英文排版、新手引导抽屉、响应式断点、无障碍键盘遍历与性能测试收口。

---

## 6. 验收标准（Definition of Done）

每阶段与最终收口均需满足以下可验证指标：

1. **架构零漂移检查**
   - `apps/studio/src` 与 `apps/site/src` 中**零直接导入 `@ui-sdk/*`**（全部通过 `@ep133/ui`）。
   - 业务层**零裸写原生 `<input>` / `<select>` / `<textarea>`**；`Ep133Unit` 在 Studio 与 Site 共用 `@ep133/hardware` 单一实现。
   - `beat.css`、`song.css`、`ep133-panel.css`、`apps/site/src/styles/ep133.css` 已清退删除；全库**零手写 `@keyframes`** 与老式 `ko-*`/`beat-*`/`song-*`/`ep-*` 样式表残留。
2. **工程构建与测试全绿**
   - `pnpm typecheck`、`pnpm lint:studio`、`pnpm test:studio`、`pnpm build:studio`、`pnpm build:site` 全部通过。
3. **视觉与真机交互走查**
   - 对照 `.local/ko2-reference/hardware-photos/` 与 `ui-and-design/` 截图逐项核验机身比例、色值、段码屏图标及工作台精密质感。
   - 对照 `.local/ko2-reference/manual-and-specs/controls-and-workflow.md` 逐项验证按键、旋钮、推子与模式状态联动。
