# koko.133studio UI 全面评估与重构规划（STUDIO_UI_REDESIGN_PLAN）

> **上游文档。** 本文为 Loosand 的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 撰写，在此作为其设计记录保留。它描述的是上游项目的规划，而非本 fork 的规划；文中提到的部分路径和链接（如 `apps/site` 与 Vercel 部署工作流）在本仓库中已不存在。

> **文档定位**：本文是面向工程落地的**现状评估报告与分阶段实施规划**。全站视觉基调、色彩预算、空间深度与设计红线一律遵循根目录 [DESIGN.md](../../DESIGN.md)；基础底座工程迁移记录参见 [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](./DESIGN_POLISH_AND_UI_ARCHITECTURE.md)。

---

## 1. 文档定位与参考资产索引

### 1.1 文档分工
| 文档 | 职责边界 | 目标读者 |
| :--- | :--- | :--- |
| [DESIGN.md](../../DESIGN.md) | 终态设计规范（基调、色彩、深度、字体、图形语言、模块定调与红线） | 设计师、前端开发者与 AI 协作者 |
| **本文（STUDIO_UI_REDESIGN_PLAN.md）** | 现状实测病灶诊断、M0–M7 代码映射与组件重构蓝图、Phase 0–4 实施计划 | 负责执行改造与回归验收的工程师 / Agent |
| [DESIGN_POLISH_AND_UI_ARCHITECTURE.md](./DESIGN_POLISH_AND_UI_ARCHITECTURE.md) | `@ui-sdk/react`、Tailwind v4 与 `motion` 底层工程迁移清单 | 负责组件库地基整理的工程师 |
| [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md) | 独立 `learn` 视图的 50/50 分屏架构、四阶段规则编译管线、5 类页面原型与真机校验边界 | 负责实现与维护联动官方教程的工程师 |

### 1.2 实测参考资产
- **官网产品页高清资产**：`docs/.local/ep133-reference/assets/product-page/`（28 张高清 WebP + 工程矢量图）。
- **OS 2.5 全量教学矢量库**：`docs/.local/ep133-reference/assets/`（420 个优化 SVG，17 章 68 节指南；统计主墨线 `#231f20` 描边 3,912 次、主力线宽 `1.75`、小圆角 `rx=2/2.5/5`）。
- **Super Segment LCD 图鉴**：`docs/.local/ep133-reference/assets/03-screen/652aefdb07d0cb5536e0edd2_opt.svg` & `68b18e6515c8d9516a4fa88e_opt.svg`（66 图标体系）。
- **官方操作图例原语**：`docs/.local/ep133-reference/assets/05-guide-conventions/`（17 枚单按/组合/顺序/长按/旋钮/推子图例）。
- **`PROJECT.01` 轨道编排总图**：`docs/.local/ep133-reference/assets/06-workflow/67ecee1d61aab54920723f42_opt.svg` & `shared/67f6576fa83b625d845c6643_opt.svg`。
- **EP Sample Tool**：官方网页端采样管理与活页夹书签交互范本。

---

## 2. 现状实测评估与病灶诊断

对照 `http://localhost:3000/studio` 实机渲染及 `apps/studio/src` 源码审计，当前工作台存在 **6 大交互与视觉病灶**，导致产品呈现出较重的「Demo 感 / 后台表单感」：

### 2.1 六大核心病灶（附代码定位）
1. **容器套娃与厚框投影**：`apps/studio/src/components/ui/module-card.tsx` 等面板在页面中层层嵌套带圆角、独立标题栏与阴影的框体，旧构建缓存甚至留有 `5px 5px 0 #231f20` 硬黑投影，失去 TE 工程图纸通透感。
2. **后台 CRUD 表单化**：
   - `apps/studio/src/components/sounds/DesignControls.tsx`（994 行）：将 15+ 个连续声学参数堆成全宽橙色滑块列，窄首列导致中文混排标签被硬截断（如 `unison voic...`、`基准音高 Pit...`）；
   - `apps/studio/src/components/beat/StepGrid.tsx`（779 行）：直接暴露程序员 ASCII DSL（`↻ x X o – ·` 画笔、底部成行音高字符串、`[kick v] [+ 添加]` 表单与大段英文 `see DEVICE.md` 警告）；
   - `apps/studio/src/components/song/SongArranger.tsx`（595 行）：时间轴退化为空白二维表 + 彩虹五色扁平色块 + 底部常驻原始 `<textarea>`（`intro x2, verse x4`），完全看不到节拍点阵或音频波形。
3. **壳层平铺失焦与桌面裁切**：
   - `Topbar.tsx` + `TransportControls.tsx` + `Sidebar.tsx` 同时平铺十余枚带框按钮，每页顶部常驻 `ViewGuideBanner.tsx` 橙色横幅；
   - **实测在 `1041px` 常见分屏宽度下，`Beat` 视图右侧发生明显横向裁切**（右侧 `?` 按钮、`新建` 及 `1.3` / `1.4` 小节溢出视口）。
4. **Sounds 页控件重复与空洞死区**：
   - 上方 `SampleLibrary.tsx` + `SampleLibraryInspector.tsx` 已包含一套 `真机 Pad (4×3)`，下方 `PadMapPanel.tsx`（`01 打击垫映射`）又摆出一套重复 `4×3` 网格；
   - 未连接实体机时露出大块空白表格与纯黑空波形盒；10 个分类按钮以平铺灰块排列，且提示文案「点击左侧『读取机内采样库』」与按钮实际位置（在 Device 页）错位。
5. **教程、图标与翻译割裂**：仓库已有 420 个官方 SVG，但 `GuideDrawer.tsx` 与 `TutorialWorkbench.tsx` 仍偏重文本；工具栏多处密集出现 `(?)` 问号图标；`Device` 页 2 列网格右下方留白失衡；`apps/studio/src/stores/device-store.ts` 中文界面残留 `"Choose a sample to inspect"`；多处按钮存在 `保存 Save` 等叠词。
6. **AI Agent 入口工具化且无协同感**：当前 `RemoteMcpDrawer.tsx` 仅是一份开发者配置抽屉（输入 Relay URL、复制 CLI 命令、列表日志），与创作工作台、试听和真机教学完全割裂。

### 2.2 「Studio 截图放进官网格格不入」四维根因对比

| 视觉维度 | `apps/site` 官网画廊 | 当前 `apps/studio` 实况 | 规划整改目标 |
| :--- | :--- | :--- | :--- |
| **色温与底纸** | 纯白 `#ffffff` + 冷中性 `#f5f5f4` 展台 + `#111111` | 偏黄暖米 `#e6e3dc` 大圆点阵底 | 切换至冷中性 `#eceeed` 切割垫 + `24px` 细正交工程网格 |
| **信号橙密度** | 全页克制点睛，极少面积使用 | Banner、15 条滑块、次级按钮全亮橙 | 严格压至 **≤ 8%**，90%+ 回归中性灰白与 `#231f20` 墨线 |
| **内容充实度** | 每张画面聚焦真实硬件与工作流 | 未连硬件时大片空白表与死黑框 | 离线预置 Lo-Fi 工程 + 内置 222 CC0 样本 + 真实波形/点阵 |
| **结构秩序** | 极简画廊秩序、零噪音 | 顶栏多排方框 + 重复 Pad + 满屏 `(?)` | 单行 44px 走带顶栏 + `flush` 细线分区 + 唯一 Pad 矩阵 |

---

## 3. 全产品 7 大模块全景架构图

```mermaid
flowchart TD
  Shell["M0 · 全局仪器壳层 (极简图标轨 + 44px LCD 走带顶栏)"] --> M1["M1 · 1:1 硬件真机与触感模拟 (@ep133/hardware)"]
  Shell --> M2["M2 · 节拍与步进音序 (Beat Workbench)"]
  Shell --> M3["M3 · 轨道编排与 Song 结构 (PROJECT.01 Arranger)"]
  Shell --> M4["M4 · 音色合成与声学示波 (Sound Synth Lab)"]
  Shell --> M5["M5 · 音色与采样库管理 (EP Sample Tool 活页夹)"]
  Shell --> M6["M6 · 硬件连接、MIDI 监视与系统设置 (Device Telemetry)"]
  Shell --> M7A["M7A · AI Agent 接线板 (MCP 独立演进)"]
  Shell --> M7B["M7B · 联动式官方教程 (learn 50/50 分屏，零 AI 依赖)"]

  M1 <-->|"Group / Pad / X·Y / 播放头双向同步"| M2
  M1 <-->|"真机点按 ↔ 槽位试听"| M5
  M1 <-->|"正向步骤高亮 / 反向查章 / LCD PREVIEW"| M7B
  M4 -->|"合成渲染 46.875 kHz WAV 入库"| M5
  M2 -->|"Pattern 点阵嵌入 Scene"| M3
  M7A -->|"MCP 工具流直接驱动"| M2
  M7A -->|"MCP 音色/采样写入"| M4
  M7A -.->|"后续可按需桥接教学卡片"| M7B
```

---

## 4. 模块 × 细粒度组件重构蓝图（M0–M7）

### M0 · 全局壳层与走带（`apps/studio/src/components/shell/`、`ViewLayout.tsx`）
- **涉及现存文件**：`Sidebar.tsx`、`Topbar.tsx`、`TransportControls.tsx`、`NowPlayingBar.tsx`、`LiveStripBar.tsx`、`ViewLayout.tsx`、`view-guide-banner.tsx`。
- **目标空间线框**：
```text
+----+-------------------------------------------------------------------------------+
|133 | [BEAT 节拍]   [ ▶ PAT  ▶ SONG  ■  ↻ 120.0 BPM | 1.2.4 | ▇▇ ]   [● USB] [🤖 MCP] |
+----+-------------------------------------------------------------------------------+
| ▤  |                             主工作台桌面 (Level 0 切割垫)                        |
```

| 目标组件 | 视觉与构造规格 | 交互与改造要点 |
| :--- | :--- | :--- |
| **`MinimalIconRail`** | 左侧窄轨（折叠 `52px` / 展开 `184px`），`#f1f2f2` 底 + `1px` 右边框；`2px` 橙标线高亮当前视图 | 底部统一收纳语言、布局锁、日志与设置菜单；支持 `1–5` 切屏 |
| **`SingleRowTopbar`** | 严格单行 `44px` 高：左（视图名 + 工程名）、中（一体化走带胶囊）、右（连接与 Agent 胶囊） | **移除常驻 `ViewGuideBanner`**；`1024px–1440px` 全宽零折行、零裁切 |
| **`LcdTransportCluster`** | 嵌入顶栏中央的 `#050506` 黑底胶囊，合并 `TransportControls` + `NowPlayingBar` + 迷你 `LiveStrip` 电平 | 在 BPM 读数上**上下拖拽直接变速**；USB 监听电平直接内嵌右侧，不再撑开第二行 |
| **`GlobalUtilityCluster`** | 精简为 `DeviceLinkPill` 与 `AgentLinkPill` 两枚紧凑胶囊 | 悬浮显端口/采样率/当前 MCP 工具，点击打开对应浮层或抽屉 |

---

### M1 · 1:1 硬件真机模拟（`packages/hardware/src/`）
- **涉及现存文件**：`ep133-unit.tsx`、`ep133-screen.tsx`、`ep133-screen-data.ts`、`PianoStrip.tsx`。

| 目标组件 | 视觉与构造规格 | 交互与改造要点 |
| :--- | :--- | :--- |
| **`ChassisShell`** | 保持 `176×240mm`（`1:1.3636`）与 `cqw` 流体比例；上 `#e4e3df` 阳极铭牌 + 14×12 扬声器网孔，下 `#a8aaa9` 喷砂底盘 | 在 `< 1200px` 分屏宽度（如 `1041px` Beat 视图）下等比收紧至 `300–320px` 防挤占右侧音序器 |
| **`TopIoJackStrip`** | 顶部 6 枚 I/O 端口块（`OUTPUT` / `INPUT` / `SYNC` / `MIDI` / `USB` / `POWER`） | 外部音频/时钟/MIDI 激活时实时点亮端口灯与 Tooltip |
| **`SuperSegmentLcd`** | `#050506` 偏光黑底、66 枚官方图标、Group 电平柱与 7 段主数字（未亮段码 `9%` 底影） | 60fps 直写播放进度与电平；与 OS 2.5 组合键状态同步 |
| **`SplitModeKeycap`** | `SOUND/EDIT`、`MAIN/COMMIT`、`TEMPO/LOOP` 等双色切分键帽 + 2.5D 底边 | 短按/结合 `SHIFT` 切换；按下呈现 `1.5px` 下陷 |
| **`RotaryEncoder`** | `VOLUME`（白）、`KNOB X`（橙）、`KNOB Y`（黑）3D 法兰旋钮 | 垂直拖拽 + 滚轮 + `Shift` 0.1x 精调 + 双击复位；`TEMPO` 下联动右侧 `BPM/Swing` |
| **`HardwareFader`** | 左侧垂直凹槽推子 + 12 路分配丝印（`LEVEL`/`PITCH`/`LPF` 等） | `FADER` + Pad 绑定目标并支持实时推子录制 |
| **`VelocityPadMatrix`** | Group `A/B/C/D` + 4×3 `#221f1f` 压感打击垫 + 行间参数丝印 | 软件触发亮信号橙 `#f15a22`，真机按下亮工程青蓝 `#5394b5` |
| **`QwertyLegendToggle` & `CollapsiblePianoStrip`** | 底部键盘丝印开关（叠加 `123/QWE/ASD/ZXC`）+ 可折叠 `C0–C4` 音阶琴条 | `KEYS` 模式下自动展开琴条并联动高亮八度 |

---

### M2 · 节拍与步进音序（`apps/studio/src/components/beat/`）
- **涉及现存文件**：`PatternEditor.tsx`、`StepGrid.tsx`、`PatternList.tsx`、`ScoreView.tsx`、`PatternText.tsx`。
- **目标空间线框**：
```text
+------------------------------------------------------------------------------+
| [ luvsic_pt1 ]  [● 保存] [新建] [↶][↷]      1/16  4 Bars  [格子|乐谱|代码] [导出▾] |
+------------------------------------------------------------------------------+
| 轨道 \ 刻度 |1 . . . 2 . . . 3 . . . 4 . . .| (1.5px 信号橙 60fps 播放头竖线)     |
| [A] kick   | ▉ · · · ▉ · ░ · · · ▉ · · · ▓ · |  (上下拖拽直调力度高矮，右缘拉连音)  |
| [B] jbass  | [F#1]── · [A1] · [C#2] [B1] · · |  (紧凑音高胶囊，点击弹出迷你琴键选择) |
+------------------------------------------------------------------------------+
|  + 添加音轨 / MIDI 别名         [ ⚠ 3 条旋律轨与打击垫键位重叠 · 一键设为 Ch 1 ]     |
+------------------------------------------------------------------------------+
```

| 目标组件 | 视觉与构造规格 | 交互与改造要点 |
| :--- | :--- | :--- |
| **`PatternToolbar`** | 单行工程名 + 唯一橙 `保存` + `新建`/`撤销重做` + `格子/乐谱/代码` SegmentedControl + `导出` 菜单 | 取消多余 `(?)`；在 `1041px` 下自动紧凑排版，彻底修复按钮截断 |
| **`GrooveRulerHeader`** | `Grid`、`Bars`（`NumberInput`）、同步 `BPM/Swing` 与贴合网格顶部的双层小节/拍刻度尺 | 标尺每小节起始带橙刻记，下方贯穿 `60fps` 播放头 |
| **`TrackControlRail`** | 左侧粘滞轨头（`168px`）：Group 色标 + 等宽名 + 槽位号 + 悬停 `M`/`S`/试听 | 点击试听并联动选中真机 Pad；双击音轨名就地内联改名（淘汰 `window.prompt`） |
| **`DirectStepCell`** | `30px` 方形格内嵌底部生长**力度柱**（Ghost 35% 灰 / Hit 75% 炭黑 / Accent 100% 橙）；Hold 打通右边框 | **直接操纵替代强迫 ASCII 画笔**：单击开关、**按住上下拖拽调力度 `1–127`**、**按住右缘拉连音**、右键擦除 |
| **`PitchNoteCapsule` & `ChordPopover`** | 旋律/贝斯轨格内直接渲染紧凑音高徽标（如 `F#3` / `Am9`），淘汰底部整行长字符串 | 点击弹出迷你 `PianoStrip` 琴键与和弦/八度选择器 |
| **`MidiConflictStatusPill`** | 将多段英文 `see DEVICE.md` 冲突告警合并为底部右侧 **1 枚中文 `StatusPill`** | 点击展开中文诊断 Popover，提供**一键全切 MIDI Ch 1**按钮 |
| **`PatternShelfStrip`** | 已存节奏列表，每条附带 `MiniStepMatrix` 4 行节奏缩略点阵与小节/BPM 徽标 | 一键载入编辑器，或直接拖入 `M3` 编曲工作台 |

---

### M3 · 轨道编排与 Song 结构（`apps/studio/src/components/song/`）
- **涉及现存文件**：`SongArranger.tsx`、`SongExportPanel.tsx`。
- **目标空间线框（深度对标 `PROJECT.01`）**：
```text
+---------------------------------------------------------------------------------+
| [ ▓▓▓ PROJECT.01 ▓▓▓ (堆叠橙脊) ]     [ 已保存 Song ▾ ] [ 保存 ] [ 导出 MIDI ] [时间|文本]|
+---------------------------------------------------------------------------------+
| ⏱ 120 BPM  | INTRO (S.01) ×1 |     VERSE (S.02) ×2      | BREAK (S.03) ×1 | (+) |
| 总长 01:32  |1   2   3   4   |1   2   3   4   5   6  7  8|1   2   3   4   |     |
+------------+-----------------+--------------------------+-----------------+-----+
| [A] 鼓组    | [MIDI点阵Clip]  | [MIDI点阵Clip] [墨线波形]  | [MIDI点阵Clip]  |     |
| [B] 贝斯    |                 | [━━●━━●━━○━━●━ FADER曲线]  | [墨线波形 Bass] |     |
| [C] 旋律    | [===== 墨线对称波形 SAMPLE 1 =====]         | [墨线波形 S2]   |     |
+---------------------------------------------------------------------------------+
|  ▾ 可用段落抽屉： [ 🔍 搜索 ] [boombap_v1 ⠿] [luvsic_full ⠿] [reflection_piano ⠿]    |
+---------------------------------------------------------------------------------+
```

| 目标组件 | 视觉与构造规格 | 交互与改造要点 |
| :--- | :--- | :--- |
| **`ProjectStackHeader`** | 信号橙 `#f15a22` 堆叠工程横幅（带 2 层纸页描边），右置工程选择/保存/导出与 `时间轴 / 文本` 切换 | **移除底部常驻裸露 `<textarea>`**，文本编排收敛为次级切换视图 |
| **`TimelineCornerLcd`** | 时间轴左上角交汇格：黑底红字迷你节拍器 + BPM + 总时长 `01:32` | 对标 `PROJECT.01` 角标，点击联动走带 |
| **`SceneRulerBar`** | 上层 Scene 头（`INTRO (S.01)` 等 + `− ×2 +` 循环步进 + 微操作）；下层高精度小节/拍刻度尺 | 列宽按物理时长等比缩放；支持拖曳排序 Scene |
| **`GroupKeycapRail`** | 左侧 2.5D 挤出方键帽轨头（`A`/`B`/`C`/`D` 或轨道名）+ LED 激活灯 | 拖拽排序、点按试听、Mute/Solo |
| **`ClipCapsule`** | `#e5e5e5` 圆角胶囊 + `1px #231f20` 框，三态内容：**`midi-grid` 微型点阵 / `ink-wave` 墨线中轴波 / `automation-curve` 空心圆点曲线** | 淘汰彩虹扁平色块；单击叠奏、**双击直接跳入 M2 Beat 编辑**，播放时整列信号橙竖线扫过 |
| **`PatternDockDrawer`** | 可折叠可用段落抽屉，展示全部 Pattern 的迷你点阵缩略图 | 支持直接拖入任意 Scene 列或拖至右侧 `[+]` 建新 Scene |

---

### M4 · 音色合成与声学示波（`apps/studio/src/components/sounds/`）
- **涉及现存文件**：`SoundDesigner.tsx`、`DesignControls.tsx`、`SampleTab.tsx`、`design-draw.ts`。

| 目标组件 | 视觉与构造规格 | 交互与改造要点 |
| :--- | :--- | :--- |
| **`DarkLcdScopeDeck`** | `#050506` 黑底示波区 + 顶部单行刻度标尺，切换**波形 / 72dB 频谱 / 语谱图**；支持 Trim / Loop / Chop 标线 | 未载入时显示清晰的工程十字基准网而非死黑空盒 |
| **`AcousticMetricsStrip`** | 紧凑等宽体检带：时长、音高音分、LUFS、峰值、`46.875 kHz` 体积与 USB 传输估算时长 | 支持与机内最接近音色自动比对试听 |
| **`LayerRackStrip`** | 横向多声层标签槽（1–6 层）+ `Solo` / 复制 / 引擎切换（`analog` / `fm` / `wavetable` 等） | `+ 添加层` 收口为清晰弹出菜单 |
| **`OscKnobBank`** | **彻底淘汰 15 条全宽滑块**：改用 3–4 列三色法兰旋钮（白/橙/黑），**上全称标签 + 中旋钮 + 下 `--font-num` 数值** | 彻底消除中文截断；支持垂直拖拽、`Shift` 0.1x 与双击复位 |
| **`AdsrFaderBank`** | `A / H / D / S / R` 改为 **5 根垂直实体凹槽推子**，右侧实时联动一张白心控制点包络曲线图 | 推子与曲线双向联动拖拽 |
| **`VaryMorphConsole`** | `Vary ×6` 六宫格试听方垫 + 模块锁开关 + `Morph` 双源融合推杆 | 支持数字键 `1–6` 快速试听变体，一键采纳写入槽位 |
| **`SamplerCaptureDeck`** | 采集开关组（`● 录制 EP-133` 警示红、`麦克风`、`标签页音频`、`内录 Bounce`）+ 瞬态 `Chop` 切片旋钮 | 录后直接在示波器裁剪/标准化/自动切片送入 M5 |

---

### M5 · 音色与采样管理（`apps/studio/src/components/sounds/`）
- **涉及现存文件**：`SampleLibrary.tsx`、`SampleLibraryInspector.tsx`、`PadMapPanel.tsx`、`KitTab.tsx`、`PackListPanel.tsx`。
- **目标空间线框（深度对标 EP Sample Tool）**：
```text
+------------------------------+-----------------------------------------------+--+
| [ P1 2 3 4 5 6 7 8 9 ] [读取]| ▓▓▓▓▓ SAMPLE LIBRARY   ◐ 42.1/128MB  [上传][刷新]|K |
| [A]  [B]  [C]  [D]           +-----------------------------------------------+I |
| +-------+ +-------+ +-------+| 🔍 搜索名称或 001–999      [○ 仅显示已占槽位]     |C |
| | 7 perc| | 8 ride| | 9 rid2||-----------------------------------------------+K |
| +-------+ +-------+ +-------+| ● 001  MICRO KICK             0.21s  19KB [▶]  |S |
| ...                          | ● 014  KICK 9X9 DIRT D [▶]   0.32s  35KB [×][↓]|N | ←(橙框)
| | . kick| | 0 kic2| | E clap|+-----------------------------------------------+A |
| +-------+ +-------+ +-------+| 行内波形: ──◆──◆─── (墨线中轴波) [分配到 A.] [写入] |R |
| [A. kick thud #018] 音量/声像 |===============================================|E |
|   [撤销]        [写入真机]    |  [ HELP ]          [ PACKS 装机 ]  [ BACKUP ]  |  |
+------------------------------+-----------------------------------------------+--+
```

| 目标组件 | 视觉与构造规格 | 交互与改造要点 |
| :--- | :--- | :--- |
| **`UnifiedPadMatrix`** | **合并两套重复 Pad 为左侧全页唯一权威 `4×3` 打击垫矩阵**（含 `P1–P9` 与 `A/B/C/D` 键） | 支持从右侧列表或桌面直接拖放样本到 Pad 即刻分配；真机联动高亮蓝框 |
| **`PadInspectorStrip`** | 矩阵下方紧凑单垫调音区：`PLAY MODE`、`LEVEL`、`PAN`、`ATK`、`REL`、`MIDI CH` + `撤销 / 写入设备` | 替换零散输入框为 `NumberInput` 与迷你推子 |
| **`SampleBinder`** | 2.5D 活页夹容器：顶部 `#f15a22` 橙脊（`SAMPLE LIBRARY` + 圆形 `MemoryDial` 容量仪表）+ 底边叠纸线 | **未连真机时默认无缝展示内置 222 CC0 样本与 Kit 套件**，彻底消除空白死表与错位提示 |
| **`SampleBinderRow`** | `28px` 紧凑单行：状态点 + `001–999` + 大写等宽名 + Pad 徽标 + 时长/体积 + 操作键；选中行亮 `1.5px` 橙框 | 单击试听，多选批量操作，展开显示 `InkWave` 中轴波形 |
| **`BinderIndexTabs`** | 贴附活页夹右外缘的物理外凸书签：`ALL`、`KICK 1–99` … `SFX 900–999` | 选中亮白+信号橙点；支持把样本直接拖到分类页签自动找空槽上传 |
| **`PackInstallerBar`** | 底部实体倒角键群：`PACKS 一键装机` / `BACKUP & RESTORE` | 通过 `AlertDialog` 明确提示将覆盖的槽位后写入 |

---

### M6 · 设备遥测、MIDI 与系统备份（`apps/studio/src/components/device/`）
- **涉及现存文件**：`DeviceIdentityPanel.tsx`、`PadBankSnapshotPanel.tsx`、`MidiMonitorPanel.tsx`、`SamplesBackupAliasesPanel.tsx`、`OfficialArchiveReviewCard.tsx`、`device-store.ts`。

| 目标组件 | 视觉与构造规格 | 交互与改造要点 |
| :--- | :--- | :--- |
| **`DeviceTelemetryCard`** | 2 列均衡左上方卡片：3 态连接胶囊 + 端口下拉 + 外部时钟 `CLK` 徽标 + **128/64 MB `MemoryDial`** + 四项资源计数 | 消除右栏大块留白，清晰展示真实硬件容量与状态 |
| **`SystemCodePanel`** | 对照官方 `14-system` 三位编码（`100–511`）组织的系统设置开关组（MIDI 通道、Clock、Sync PPQN） | 用 `Switch` 与 `SelectField` 呈现，玩家零学习成本 |
| **`MidiProtocolConsole`** | `#050506` 黑底等宽监视器：筛选芯片（Note/CC/Clock/SysEx）、`OUT` 橙 / `IN` 蓝标签、毫秒时码 | 补齐所有中英文标签（修复 `"Choose a sample to inspect"` 等遗漏） |
| **`BackupArchiveVerifier`** | 全机冷备份按钮 + `FileInput` 拖拽官方备份核验卡 + `AlertDialog` 写前保护锁 | 离线即可校验压缩包内容后再执行恢复 |

---

### M7 · AI Agent × 联动式官方教程（`RemoteMcpDrawer.tsx`、`GuideDrawer.tsx`、`components/learn/`）
- **定位与解耦策略**：将远程 MCP 控制（`7A · Agent Patch Bay`）与官方教程体系（`7B · 联动式官方教程与视觉教练`）划分为可独立演进的双轨——**`7B` 可先以纯本地、零 AI/LLM/MCP 依赖形态在左侧栏独立 `learn` 视图完整交付**，后续再通过 `AgentToCoachBridge` 与 `7A` 衔接；全量规范参见 [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md)。
- **`learn` 视图空间线框（50/50 双栏，无顶栏冗余横幅）**：
```text
+--------------------------------------+-----------------------------------------------+
|  [◀ 目录]  7.2 用步进音序写节拍 [中|EN] |  USB 已连 P.06 · Group A · 单步 3/19 [步|整] |
+--------------------------------------+-----------------------------------------------+
|  [ 点左侧按键查章节 ]                 |  (1) (2) [3] (4) ... (19)                      |
|  +--------------------------------+  |  ## 3. 选择 Group A，按下 Pad 6              |
|  |  EP-133 1:1 硬件真机            |  |  [按住 MAIN] + [点按 PAD 6]                   |
|  |  [LCD: PREVIEW P.06 / 1.1.1]   |  |  -------------------------------------------  |
|  |  Super Segment + 无发光 CoachRing|  |  ▸ 新手编曲补课（Collapsible 折叠说明）         |
|  +--------------------------------+  |  ▸ 听觉示范对比（BrowserSynth 四踩 / Swing）    |
|  操作引导胶囊：按住 MAIN + 点按 PAD 6   |  [ ○ 真机/演练/手动过关 ]       [ 上步 | 下步 ]  |
+--------------------------------------+-----------------------------------------------+
```

| 子系统 | 目标组件 | 视觉与交互规则 |
| :--- | :--- | :--- |
| **7A · Agent Patch Bay** | **`AgentLinkPill`** | 顶栏状态指示灯：AI 调用 MCP 工具时信号橙呼吸脉动并滚动当前工具名 |
| | **`PatchCordSetupCard`** | `Codex` / `Claude` / `MCP JSON` 三端极简接入卡 + 端点复制 + Token 轮换 |
| | **`HardwareWriteProtectSwitch`** | 物理拨动开关样式防擦写保护锁：默认 `PROTECTED`，允许写硬件时拨片亮警示红 |
| | **`AgentCommandTape`** | `#050506` 黑底指令纸带：每条 AI 操作均带 `[试听]`、`[跳转视图]`、`[撤销此步]` 微操作 |
| | **`GeekPromptRecipes`** | 玩家实战指令配方胶囊（如「写 96 BPM Bossa Lo-Fi」「合成 808 底鼓」），一键带上下文复制 |
| **7B · 联动式官方教程与视觉教练** | **`LearnSplitStage`** | 桌面端固定左半屏 `Ep133Unit`（仅通过 `useLearnStore` 契约联动）+ 右半屏 `TutorialWorkbench`；本地镜像缺失时自动降级到 `GuideDrawer` 或原创基础课 |
| | **`RuleCompiledTutorialView`** | 四阶段规则编译器将 89 篇 OS 2.5 官方 Markdown 自动归入 5 种页面原型（`hub` / `step-flow` / `table-ref` / `topic-cards` / `simple-note`），全部采用 `flush` 细线切分与 `@ep133/ui` 原语（`SegmentedControl`、`Collapsible`、`StatusPill`、`Input`），零嵌套阴影卡片 |
| | **`CoachRing` & `ScreenPreviewOverlay`** | 左侧真机高亮改用 `@ep133/ui/motion` 与零发光 `1.5px` 工程框（依 `tokens.css` 语义色区分 `press`/`hold`/`turn`/`slide`/`verified`）；开启「点左侧按键查章节」后可反向跳章；`Ep133Screen` 支持以授权段码暖沙色 `--color-te-screen-sand` 叠加预期读数与 `PREVIEW` 角标 |
| | **`SparseOverlayDeck` & `VerifyEngine`** | 仅向高频章节按需挂载 `ChapterOverlay`（`BrowserSynth` 节奏/Swing 对比示范并同步点亮打击垫、折叠乐理补课、USB 状态条与结果态间接校验），同时保留虚拟面板演练与手动确认兜底 |
| | **`ComboDiagramCard` & `InteractiveLcdAtlas`** | 复用 `05-guide-conventions/` 2.5D 键帽图例原语与 66 图标 LCD 图鉴；教程内全部组件与覆层严格执行 §5.2 样式纪律与 §5.3 动效约束，禁止自建 `.css`、任意值或发光阴影 |
| | **`AgentToCoachBridge`** | 后期衔接 `7A`：Agent 生成作品或回答真机技巧时，可按相同 `ControlHighlight` 契约弹出教学卡并点亮左侧 `CoachRing` |

---

## 5. `@ep133/ui` 原语演进与性能工程约束

### 5.1 组件演进与模块映射
| 分类 | 组件名 | 服务模块 | 关键规格 |
| :--- | :--- | :--- | :--- |
| **现有升级** | `Button` / `Toggle` | M0–M7 | 收敛圆角 `3–4px`；分级 `ghost` / `default` / `tactile` / `primary`（限量） |
| **现有升级** | `InstrumentSection` | M0–M7 | 新增 `variant="flush"`，仅以顶部细工程线切分，消除嵌套圆角阴影卡片 |
| **现有升级** | `Knob` / `Fader` | M1, M4, M5 | `Knob` 支持白/橙/黑三色硬件帽与上标签+下读数；`Fader` 支持垂直 ADSR 阵列 |
| **新增原语** | `LcdReadout` | M0, M2, M3 | `#050506` 黑底数字窗，支持上下指针拖拽改值 |
| **新增原语** | `RulerBar` & `ClipCapsule` | M2, M3 | 双层 Scene/小节刻度标尺 + 3 态内容胶囊（`MiniStepMatrix` / `InkWave` / `CurveCanvas`） |
| **新增原语** | `InkWave` | M3, M4, M5 | 水平 `1px` 中轴 + 上下对称炭黑 `#231f20` 尖锐菱形包络波 |
| **新增原语** | `BinderTabs` & `MemoryDial` | M5, M6 | 活页夹右外缘物理书签（含槽位区间）+ 圆形扇形容量仪表盘 |
| **新增原语** | `KeycapBadge` / `ComboDiagram` | M1, M7 | 官方 `05-guide-conventions` 同源 2.5D 按键组合图例 |
| **新增原语** | `CommandTape` & `CoachRing` | M7 | 可试听回滚的 Agent 指令流水带 + 真机交互式引导序号环 |

### 5.2 Tailwind v4 样式纪律、主题锁定与反漂移工程约束
为了从代码层面彻底压低后续迭代与 AI 协作时的视觉漂移和幻觉，Phase 0–4 全程执行以下硬约束：

- **Tailwind v4 `@theme` 单源语义类优先**：所有色板、字体、圆角、边框、阴影统一声明在 `packages/ui/src/tokens.css` 的 `@theme` 块中，业务组件统一使用生成的 Tailwind 语义类（`bg-ground`、`bg-te-plate`、`text-te-ink`、`border-line`、`rounded-sm`、`shadow-te-key`、`font-num`、`font-mono`）。禁止在 `apps/studio/src/` 内新建组件级原生 `.css` / `.module.css` 文件（仅保留全局入口 `apps/studio/src/styles/index.css` 负责 `@import`、切割垫底纹与壳层视口锁高）。
- **封禁任意值逃生舱与静态内联样式**：
  - 禁止使用 Tailwind arbitrary values 绕过主题系统（如 `bg-[#...]`、`text-[#...]`、`border-[#...]`、`text-[11.5px]`、`rounded-[5px]`、`shadow-[...]`）。若确需新增高频视觉档位，必须先沉淀到 `packages/ui/src/tokens.css`，再由语义类消费。
  - 禁止用 `style={{ ... }}` 写静态配色、间距、圆角或字号；`style` **仅允许**用于动态几何与 60fps 运行时绑定（播放头 `transform`、旋钮旋转角、步进力度柱高度、比例时间轴宽度、CSS 变量透传）。
- **单主题锁定（禁 `dark:` 分支漂移）**：Studio 固定单一冷中性 `light` 切割垫主题，不引入 `dark:` 类名、主题 Context 或主题切换器；所有 `#050506` 黑底仪窗（`LcdReadout`、`DarkLcdScopeDeck`、`MidiProtocolConsole`、`AgentCommandTape`）均作为自包含原语封装其内部段码色与对比度，禁止在业务页面手拼暗色块。
- **标准 `@ui-sdk/react` 封装契约**：
  - 所有交互型基础组件与新增乐器原语统一在 `packages/ui/src/` 内基于 `@ui-sdk/react/*` 无头原语标准封装，遵循统一骨架：`"use client"` + `data-slot` + `data-[selected]`/`data-[pressed]`/`data-[disabled]` 状态类 + `cva` 变体 + `cn()`，并同步注册到 `packages/ui/src/index.ts` 与 `packages/ui/package.json#exports`。
  - 新增乐器原语优先建立在对应 `@ui-sdk/react` 行为之上（如 `BinderTabs` → `@ui-sdk/react/tabs`、`LcdReadout` 拖拽调值 → `@ui-sdk/react/number-input`、`Fader` → `@ui-sdk/react/slider`、`MemoryDial` → `@ui-sdk/react/meter`、`HardwareWriteProtectSwitch` → `@ui-sdk/react/switch`、`AlertDialog` 写前保护锁 → `@ui-sdk/react/dialog`），禁止重复造焦点管理、键盘导航和弹层状态机。
  - 业务应用（`apps/studio`、`apps/site`）**严禁直接 import `@ui-sdk/react` / `@ui-sdk/core`**，严禁手写裸 `<select>` / `<dialog>` / 自制弹层或 Tab 状态；遇到通用交互缺口，先沉淀为 `@ep133/ui` 标准封装并补齐 Storybook 用例再在业务层调用。
- **封闭的 `cva` 变体矩阵与 `className` 边界**：
  - `@ep133/ui` 基础原语的 `variant` / `size` 枚举保持封闭小集合，禁止为单一页面需求随手扩张变体：
    - `Button`：`variant` 限于 `ghost | default | tactile | primary | danger`，`size` 限于 `sm | md`；
    - `InstrumentSection`：`variant` 限于 `plate | flush`；
    - `Knob`：`cap` 限于 `white | orange | ink`；
    - `StatusPill`：`tone` 限于 `neutral | active | hardware | warn | danger`。
  - 页面向 `@ep133/ui` 传 `className` 时**仅允许外部布局与定位类**（`w-full`、`flex-1`、`min-w-0`、`shrink-0`、`col-span-*`），不得覆写原语自身的底色、边框、圆角、字号或阴影。
- **PR 级自动化反漂移扫描**：每阶段合并前在 `apps/studio/src` 执行静态检查，确认无新增组件 `.css`、无 `bg-[#`/`text-[#`/`border-[#`/`shadow-[` 硬编码、无 `dark:` 漂移，用代码约束让后续 AI 改动天然落在轨道内。

### 5.3 动效与 60fps 性能硬约束
- 全部交互动画通过 `@ep133/ui/motion` 使用预设曲线（`TACTILE_PRESS`、`SPRING_KEYCAP`、`SPRING_INDICATOR`、`SPRING_OVERLAY`），清除手写 CSS `@keyframes`，根部包在 `<MotionConfig reducedMotion="user">` 中。
- 步进播放头、Song 扫描竖线、USB 实时频谱/VU 表、示波器扫描头与段码跳动**禁止经 React/Zustand 触发组件树重渲染**，一律使用 `requestAnimationFrame` 直接操作 DOM `transform` / `classList` 或 `Canvas 2D`。

---

## 6. 官网画廊 4 张标杆案例截图验收标准

改造完成后，重拍 `apps/site/public/screenshots/{zh-CN,en}/` 下的 4 张展示图，确保放进纯白官网毫无违和感：
1. **`overview.png`（Beat）**：`1440×900` 冷中性切割垫底；左侧真机亮起 `96 BPM` LCD 与橙/青蓝键帽；右侧完整展示 4 小节 Lo-Fi 工程的力度柱与音高胶囊，零英文告警。
2. **`song.png`（Song）**：顶部醒目 `#f15a22` 堆叠式 `PROJECT.01` 横幅，下方为比例刻度标尺、`A/B/C/D` 2.5D 轨头与画满微型点阵、墨线波形和空心圆点曲线的 `ClipCapsule`。
3. **`sounds.png`（Sounds）**：左侧唯一 `4×3` 打击垫矩阵 + 右侧 EP Sample Tool 风格 `SAMPLE LIBRARY` 活页夹（含 `MemoryDial`、右侧 `KICK..SFX` 书签与选中行墨线波形）或 `Sound Designer` 旋钮/推子仪表台。
4. **`guide-atlas.png`（Agent & Guide）**：左侧真机亮起 `① → ②` 引导环，右侧展示官方 2.5D `ComboDiagram` / 66 图标图鉴或 `AgentCommandTape` 指令流水。

---

## 7. PR 审查清单与分阶段施工路线图

### 7.1 PR Review 检查清单（14 项红线）
- [ ] **01 底面**：冷中性 `#eceeed` + `24px` 正交网格，与官网同色温。
- [ ] **02 层级**：使用 `flush` 细线切分，无卡片内套圆角阴影二级卡片。
- [ ] **03 投影**：仅 2.5D 物理实体使用克制侧壁，常规容器无 `5px 5px 0` 硬投影。
- [ ] **04 色彩**：TE 信号橙 ≤ 8%，无彩虹五色块或 15 条全亮橙滑块。
- [ ] **05 表单**：连续合成参数已由 `Knob` 网格 + 垂直 `Fader` 组承接。
- [ ] **06 排印**：上标签+下读数结构，中英文**零 `...` 截断**。
- [ ] **07 文案**：纯净单语，无 `保存 Save` 叠词、`"Choose a sample..."` 或 `see DEVICE.md`。
- [ ] **08 图形**：`ClipCapsule` 与步进格直接呈现音乐图形与力度，收起常驻 `<textarea>`。
- [ ] **09 去重**：`Sounds` 页全页仅保留一套权威 `4×3` Pad 矩阵。
- [ ] **10 离线**：未连真机时默认呈现内置 Lo-Fi 工程与 222 CC0 样本，无大块死黑空洞。
- [ ] **11 协同**：消灭一排 `(?)`；上线 `ComboDiagram` + `CoachRing` + 可回滚 `AgentCommandTape`。
- [ ] **12 适配**：`1024–1440px` 全视图零横向溢出，4 张官网截图达画报级标准。
- [ ] **13 样式纪律**：全站走 Tailwind v4 `@theme` 语义类，无新增组件 `.css`、无 `[#hex]`/`shadow-[...]` 任意值、无 `dark:` 漂移、无 `@ep133/ui` 变体泛滥。
- [ ] **14 SDK 封装**：所有交互控件与新增原语按 `@ui-sdk/react` 标准封装在 `@ep133/ui` 中；`apps/studio` 零直引 `@ui-sdk/*`，零手写裸表单/自制弹层状态机。

### 7.2 分阶段施工路线图（Phase 0–4）

1. **Phase 0 · `@ep133/ui` 令牌与乐器原语升级**
   - 更新 `packages/ui/src/tokens.css` 与 `apps/studio/src/styles/index.css`（冷中性切割垫 + 正交网格），收敛封闭的 `cva` 变体枚举并确立 Tailwind v4 `@theme` 语义类反漂移基线。
   - 升级 `Button` / `InstrumentSection` / `Knob` / `Fader`，研发 `LcdReadout`、`RulerBar`、`ClipCapsule`、`InkWave`、`BinderTabs`、`MemoryDial`、`KeycapBadge`、`ComboDiagram`、`CoachRing`、`CommandTape` 并在 `@ep133/storybook` 立项验证，为 M0–M6 重构与后续 `learn` 联动教程提供唯一共用地基。
2. **Phase 1 · M0 壳层减负与 M1/M2 Beat 节拍工作台重塑**
   - 实现 `MinimalIconRail` + `SingleRowTopbar`（44px 走带胶囊），移除 `ViewGuideBanner`。
   - 修复 `1041px` Beat 横向裁切；升级 `StepGrid` 为上下拖拽调力度、右缘拉连音、音高胶囊与单枚中文 `MidiConflictStatusPill`。
3. **Phase 2 · M5 Sounds 活页夹与 M4 Sound Designer 仪器化**
   - 合并双套重复 Pad 为唯一 `UnifiedPadMatrix`；用 `SampleBinder` + `BinderIndexTabs` + `MemoryDial` 复刻 EP Sample Tool，提供离线 222 CC0 样本与预设套件。
   - 重构 `DesignControls.tsx` 为 `DarkLcdScopeDeck` + `OscKnobBank` + `AdsrFaderBank` + `VaryMorphConsole`。
4. **Phase 3 · M3 Song `PROJECT.01` 编排与 M6 Device 均衡收口**
   - 改造 `SongArranger`（`ProjectStackHeader` + `SceneRulerBar` + `GroupKeycapRail` + 多态 `ClipCapsule`），收起 `<textarea>`。
   - 均衡 `Device` 双栏布局，完成 `SystemCodePanel`、分色 `MidiProtocolConsole`、`AlertDialog` 安全锁及全站漏翻清理。
5. **Phase 4 · M7 联动官方教程（`learn` P0–P4）、Agent 协同与官网画报回归**
   - 基于 Phase 0–3 的新壳层、冷中性切割垫与 `@ep133/ui` 原语，按 [OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md](./OFFICIAL_TUTORIAL_MODULE_ARCHITECTURE.md) 推进 `learn` 视图 P0–P4（规则编译器 + 5 原型工作台 + `CoachRing` / `PREVIEW` 双向联动 + `7.1`/`7.2` 及 8–12 章听觉示范与 USB 过关校验）。
   - 同步升级 `RemoteMcpDrawer` 与 `GuideDrawer`，通过 `AgentToCoachBridge` 复用 `ComboDiagram` 与 `CoachRing`。
   - 执行 `node apps/site/scripts/sync-studio.mjs` 同步产物，在 `1041px` / `1440px`、中/英文下全量验收，重拍 `apps/site` 4 张案例截图。
