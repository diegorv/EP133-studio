# 02 · EP-133 K.O. II 1:1 真机组件与硬件状态机规范

> **上游文档。** 本文为 Loosand 的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 撰写，在此作为其设计记录保留。它描述的是上游项目的规划，而非本 fork 的规划；文中提到的部分路径和链接（如 `apps/site` 与 Vercel 部署工作流）在本仓库中已不存在。

- 所属总纲：[DESIGN_POLISH_AND_UI_ARCHITECTURE.md](../DESIGN_POLISH_AND_UI_ARCHITECTURE.md)
- 对应阶段：**Phase 0（合并单源） + Phase 1（1:1 精雕与 OS 2.5 状态机）**
- 视觉与操作基准：`.local/ko2-reference/hardware-photos/front-top-view-lit.jpg`、`xy-knobs-and-lit-lcd.jpg`、`pads-top-closeup.png`、`manual-and-specs/controls-and-workflow.md`、`manual-and-specs/lcd-states.md`

---

## 1. `@ep133/hardware` 单一真源架构

消除 `apps/studio/src/components/beat/Ep133Unit.tsx`（1,145 行）与 `apps/site/src/components/HeroEp133Unit.tsx`（1,079 行）的双端分裂。所有真机外观、物理交互与段码屏逻辑全部收口到 `packages/hardware/src/`：

```text
packages/hardware/src/
├── index.ts                  # 统一导出 Ep133Unit, Ep133Screen, 类型与常量
├── ep133-unit.tsx            # 整机总装（比例容器 + 键盘映射 + 组合键分发）
├── ep133-top-bar.tsx         # 顶部 6 接口铭牌 + 右上角橙色电源拨钮 + 12×12 扬声器开孔
├── ep133-screen.tsx          # 玻璃感段码 LCD（66 图标层 + 3 位 7 段码 + VU/XY 电平）
├── ep133-screen-data.ts      # 890×251 官方 SVG 图层路径（SCREEN_LAYERS）
├── ep133-knob.tsx            # 3D 阶梯旋钮（VOLUME / X / Y）指针拖拽与 Shift 细调
├── ep133-fader.tsx           # 左侧凹槽推子（12 参数调制 + Shift 细调 + 双击复位）
├── ep133-keycap.tsx          # 物理键帽与 4×3 打击垫（凹槽座 + LED 指示 + motion 压感）
└── ep133.css                 # 极简残余规则（仅 SVG 段码特殊规则，其余 100% Tailwind v4）
```

### 1.1 受控组件契约（Studio 与 Site 共用）

`Ep133Unit` 采用**状态注入 + 动作回调**的受控/半受控接口，不直接耦合 Zustand 或 `apps/studio` 业务 Store：

- **`apps/studio`**：通过轻薄容器适配器（`apps/studio/src/components/beat/StudioEp133Unit.tsx`）把 `studio-store`、`editor-store`、`device-store`、`pads-store`、`realtimeBus` 绑定到 `<Ep133Unit />`。
- **`apps/site`**：官网首页 `LandingPage.tsx` 直接引入 `<Ep133Unit />` 绑定轻量演示状态，**彻底删除 `HeroEp133Unit.tsx` 与 `apps/site/src/styles/ep133.css`**。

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
  /** 硬件实时状态 */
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
  knobX: number;             // 0..100（按模式映射到 GAIN/BPM/GRID/CUTOFF 等）
  knobY: number;             // 0..100（按模式映射到 METRONOME/SWING/FX 等）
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
  /** 操作回调 */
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

## 2. 1:1 物理尺寸、材质与细节还原（对标官方 4K 原图）

严格依照官方实物规格 **`240 × 176 × 16 mm`**（`aspect-[176/240]` ≈ `0.7333`）纵向分区排布，杜绝拉扁或畸变。

### 2.1 四段式机身结构

| 区域 | 高度占比 | 材质与配色还原 | 关键丝印与细节 |
| :--- | :---: | :--- | :--- |
| **1. 顶部接口棱条（Top I/O Strip）** | ~5% | 嵌入式六段独立色块底座 + 右上角突出的橙色物理电源拨钮（`w-3 h-1.5 bg-te-orange rounded-t-xs`） | 从左到右：`OUTPUT`（暖白）、`INPUT`（TE 橙 `#F05A24`）、`SYNC`（深灰含 `I` `O` 孔标）、`MIDI`（深灰含 `I` `O` 孔标）、`USB`（中灰）、`POWER`（暖灰） |
| **2. 上面板与扬声器（Upper Faceplate）** | ~19% | 左侧暖白哑光塑料（`#E4E3DF`），右侧微沉降方形声学腔体 | 左上：`K.O. II` 几何空心双线字标 + 橙色日文 `サンプラー`；左下浅凹槽压印 `128 MB SAMPLER COMPOSER`；右侧 **12 × 12 圆形开孔矩阵**（孔内含深色腔体渐变与上沿内阴影） |
| **3. 玻璃感段码 LCD（Glass Screen）** | ~18% | 纯黑深邃玻璃镜面（`#050506`），极细倒角包边 | 加入微妙右上→左下斜向玻璃反光层；未点亮段落保持 `opacity-[0.07]` 的暗刻液晶纹理；底部左侧保留细腻状态信息条（如 Pad 名/音色号/快捷键提示） |
| **4. 下半部操控甲板（Control Deck）** | ~58% | **喷砂中灰面板（`#A8AAA9` + 极微细径向噪点底纹）**，与浅灰/炭黑键帽形成真机级的明确层级反差 | 精确对齐丝印引线：`VOLUME`、`BPM — METRONOME` 横跨线、围绕 X 旋钮的橙色 `GAIN` 引线、围绕 Y 旋钮的细灰 `SWING` 引线、Pad 矩阵上方 12 枚参数圆点与标签 |

### 2.2 三类物理控件精雕细则

#### A. 3D 阶梯旋钮（`Ep133Knob`：`VOLUME` 白 / `X` 橙 / `Y` 黑）
对照 `xy-knobs-and-lit-lcd.jpg`，真机旋钮并非扁平圆盘，而是**三层阶梯结构**：
1. **底层法兰圆盘**：`VOLUME` 为暖白（`#ECEAE4`）、`X` 为高亮橙（`#F05A24`）、`Y` 为亮黑（`#1E1E20`），带底部向右下方的物理投影。
2. **中层浅灰立柱**：居中圆柱短轴（`bg-gradient-to-b from-[#d8d8d6] to-[#9b9c9e]`），体现轴体立体感。
3. **顶盖与指针刻度**：对应色顶盖 + 边缘高光环 + 旋转刻度线（随值 `0..100` 映射 `-135° .. +135°` 旋转）。
4. **交互手势**：Pointer Capture 垂直拖拽调参；按住 `Shift` 进入 **0.1x 精密微调**；支持鼠标滚轮与双击复位；底层法兰下方分别带小方块丝印标 `X`（橙底白字）与 `Y`（黑底白字）。

#### B. 凹槽推子（`Ep133Fader`）
对照 `fader-closeup.png`：
1. **深凹槽道**：垂直狭长黑槽（`w-1.5`）带两侧斜切坡面阴影，槽道中点左右画出精确白色/深灰水平校准刻度线。
2. **实体推帽**：圆柱金属灰轴心 + 横向防滑推帽 + 投射阴影，拖拽时实时更新 `0..100` 值与左侧 LCD 四级 `FADER VALUE` 图标，按住 `Shift` 进入精细微调。

#### C. 凹槽键帽与双段功能键（`Ep133Keycap` & `Ep133Pad`）
对照 `keycap-exploded-view.webp` 与 `pads-top-closeup.png`：
1. **键座凹槽**：每个键帽坐落在比面板深一阶的方形凹槽井中，露出 `1.5px` 的四边井壁阴影，按下时通过 `motion.button`（`y: 1.5, scale: 0.985`）真正“沉入井中”。
2. **七枚双层丝印功能键**（上方为实体凸起键帽，下方嵌平贴丝印铭牌）：
   - `SOUND` / `EDIT`（黑帽 + 白铭牌）
   - `MAIN` / `COMMIT`（黑帽 + **橙铭牌**）
   - `TEMPO` / `LOOP`（黑帽 + 灰铭牌）
   - `SAMPLE` / `CHOP`（**橙帽** + 白铭牌）
   - `TIMING` / `CORRECT`（黑帽 + 白铭牌）
   - `FX` / `OUTPUT`（黑帽 + 白铭牌）
   - `ERASE` / `SYSTEM`（浅白帽 + 灰铭牌）
3. **4 × 3 打击垫与组键上方 LED**：
   - `A` / `B` / `C` / `D` 浅灰键帽右侧/上方配真实红色贴片 LED 点（当前组常亮，播放/触发时脉冲，且不依赖 CSS `@keyframes`）。
   - `7 8 9`、`4 5 6`、`1 2 3`、`. 0 ENTER` 炭黑打击垫上方依次印有官方 12 枚 `FADER` 参数圆点（其中 `LPF`、`HPF`、`VEL` 为橙点，其余为深灰点）及对应参数名：
     - 顶行：`LEVEL` · `PITCH` · `TIME`
     - 二行：`LPF` · `HPF` · `→FX`
     - 三行：`ATK` · `REL` · `PAN`
     - 底行：`TUNE` · `VEL` · `MOD`
   - `RECORD` 为 TE 橙色高亮键帽，`PLAY` 为深灰键帽；上方均配备独立橙/红状态 LED 点。

---

## 3. OS 2.5 真机操作状态机与段码屏联动

基于 `.local/ko2-reference/manual-and-specs/controls-and-workflow.md` 与 `lcd-states.md`，补齐以下核心真机交互闭环：

### 3.1 扩展现有截断/简化的常量到官方完整集合
- **Fader 参数全量 12 项**：把当前 `Ep133Unit.tsx` 中只有 5 项的 `FADER_TARGETS` 补齐为官方 12 项（对应 Pad `7, 8, 9, 4, 5, 6, 1, 2, 3, ., 0, ENTER` 的丝印：`LEVEL / PITCH / TIME / LPF / HPF / →FX / ATK / REL / PAN / TUNE / VEL / MOD`）。
- **Timing Grid 全量 8 档**：支持 `1/1`, `1/2`, `1/4`, `1/8`, `1/8T`, `1/16`, `1/16T`, `1/32` 步进网格循环与展示。

### 3.2 核心模式与组合键状态表

| 操作 / 组合键 | 模式与行为 | 段码屏中央读数 | 点亮图标（`Ep133Screen`） |
| :--- | :--- | :--- | :--- |
| **`MAIN`** | 回到主页面；`-/+` 切步/切 Pattern | `小节.拍.步`（如 `1.1.1`）或待机 Pattern 号 | `modeMain` + `groupA..D` + `barBadge` |
| **`SHIFT + MAIN` (`COMMIT`)** | 提交当前场景组合到下一 Scene 并提示 | 短显 `CMT` → 返回小节显示 | `modeMain` + `copy/commit` 闪烁反馈 |
| **`TEMPO`**（连按 Tap） | 进速度页，连按计算 Tap Tempo；X 调 BPM（60–180），Y 调节拍器音量 | 3 位 BPM（如 `124`、`93`） | `modeTempo` + `bpmBadge` + `dialX` + `dialY` + `metronomeIcon` |
| **`SHIFT + TEMPO` (`LOOP`)** | 切换循环开启/关闭 | 短显 `LOP` / `OFF` | `loopIcon` + `modeTempo` |
| **`SOUND`** | 浏览当前 Pad 音色与槽位；`-/+` 切槽位，X 调电平，Y 调音高 | 槽位号 `001`–`999` | `modeSound` + `groupA..D` + `dialX` + `dialY` |
| **`KEYS`** | 切换 12 键音阶键盘模式；`KEYS + -/+` 变八度 | 短显八度（如 `OC3`）或音符名 | `keysIcon` + `barBadge` |
| **`FADER` + Pad** | 按住 `FADER` 后点任意 Pad（12 个之一）切换推子目标参数；拖动推子调当前参数 | 显示 3 位参数简码（`LVL` / `PTC` / `TIM` / `LPF` / `HPF` / `FXS` / `ATK` / `REL` / `PAN` / `TUN` / `VEL` / `MOD`）随后显示 `000`–`100` | `faderIcon` + 对应 Pad LED 高亮 + 四级 Fader 图形 |
| **`TIMING`** | X 切网格精度，Y 调 Swing（0–100%）；`-/+` 切量化/自由时间 | 显示 Grid 或 Swing 百分比（如 `68`） | `swingIcon` + `barBadge` |
| **`FX`** | 进入效果页，`-/+` 切效果类型（Delay/Reverb/Distortion/Chorus/Filter/Comp），长按 `FX + Pad` 触发 Punch-in 预览 | 显示 FX 编号/强度 | `fxIcon` + 两侧 FX 动画条 |
| **`SHIFT + ERASE` (`SYSTEM`)** | 打开/高亮设备系统设置上下文（同步跳转或聚焦 Device 系统面板） | `SYS` | `modeSystem` |
| **`RECORD` / `PLAY`** | 布防/录制/启停播放，与工作台 `TransportControls` 双向实时同步 | 实时走带 `Bar.Beat.Step` | `recIcon`（布防/录制）+ `playIcon` + 4 色实时 VU 柱 |
