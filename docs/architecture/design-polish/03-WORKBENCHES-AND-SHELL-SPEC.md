# 03 · 壳层与四大工作台精细化打磨规范

> **上游文档。** 本文为 Loosand 的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 撰写，在此作为其设计记录保留。它描述的是上游项目的规划，而非本 fork 的规划；文中提到的部分路径和链接（如 `apps/site` 与 Vercel 部署工作流）在本仓库中已不存在。

- 所属总纲：[DESIGN_POLISH_AND_UI_ARCHITECTURE.md](../DESIGN_POLISH_AND_UI_ARCHITECTURE.md)
- 对应阶段：**Phase 1（壳层与基准）→ Phase 2（节拍）→ Phase 3（音色）→ Phase 4（编曲 / 设备 / 收口）**

---

## 1. 全局壳层与导航减负（`apps/studio/src/components/shell/`）

对照 [overview.png](../../../screenshots/zh-CN/overview.png) 与 [Topbar.tsx](../../../apps/studio/src/components/shell/Topbar.tsx)，当前顶栏与侧栏把大量按钮平铺成高密度边框块，导致第一眼缺乏呼吸感。

### 1.1 `Topbar` / `Sidebar` / `TransportControls` / `NowPlayingBar` 改造要点
1. **三段式仪器顶栏秩序**：
   - **左区（品牌 + 当前工作台标题/Tab）**：保留克制的 TE `EP` 徽标与四视图切换（`Tabs` + `motion` `layoutId` 滑块）。
   - **中区（核心走带 `TransportControls` + `NowPlayingBar`）**：由 `@ep133/ui/toolbar` 承载，集成 `Play Pattern`、`Play Song`、`Stop`、`Loop`、`Focus`，中间状态窗保留暗色仪器显示屏风；`NowPlayingBar` 进度条纹动画改由 `motion.div` 驱动，删除 CSS `@keyframes np-stripe`。
   - **右区（设备连接 `ConnectionMenu` + 工具抽屉收纳）**：保留 Web MIDI 状态指示、`USB`/`试听` 实时状态、Remote MCP、采样库快捷入口；次级操作（布局编辑、日志、语言、新手模式开关）通过 `Menu` / `Switch` 分层收纳，避免单排挤满 15 个方框按钮。
2. **容器级统一：`ModuleCard` → `InstrumentSection`**
   - 将 `apps/studio/src/components/ui/module-card.tsx` 收敛升级为 `@ep133/ui/instrument-section`：
     - 去掉硬黑色实线框（`border-[1.5px] border-te-ink`）与 `5px 5px 0` 阴影，改用 `1px border-te-ink/15` + 极细内高光与柔和阴影（`var(--shadow-te-sm)`）。
     - 统一模块编号徽标（`01`、`02`、`03`）、等宽标题、副标题说明槽与折叠动画（`@ep133/ui/collapsible` + `motion`）。
3. **全局快捷键与提示卡片合规化**
   - `HoverTip` / `TermTip` / `StudioToastRegion` 全部改从 `@ep133/ui/tooltip`、`@ep133/ui/popover`、`@ep133/ui/toast` 导入，消除直接引用 `@ui-sdk/react/*`。
   - `useGlobalShortcuts` 迁移至 `@ep133/ui/shortcuts`，与浮层/输入框上下文自然隔离。

---

## 2. 节拍工作台精修（Phase 2 · `apps/studio/src/components/beat/`）

涉及组件：`PatternEditor`、`StepGrid`、`PatternList`、`ScoreView`、`PianoStrip`、`PatternText`。

### 2.1 当前问题与打磨细则

| 痛点 | 改造方案 | 依赖原语 |
| :--- | :--- | :--- |
| **`Ep133Unit` 与右侧步进器联动不够直接** | 在 Beat 视图建立双向同步：点真机 `Group A–D` / `Pad` 自动高亮右侧音轨；调真机 `X/Y` 旋钮在 `TEMPO`/`TIMING` 模式下直接刷新 `BPM` / `Swing` / `Grid`；播放时真机屏幕小节读数、VU 柱、Pad LED 与右侧步进游标严格同频 | `@ep133/hardware` `<Ep133Unit />` + `realtimeBus` |
| **`StepGrid` 存在 `beat.css` 326 行老式样式与裸 `<button>`** | 全部迁移至 Tailwind v4 网格布局；保留 4 拍强弱节拍底色分明度；画笔工具栏迁移至 `@ep133/ui/toolbar`，力度/时值编辑弹窗从 `@ep133/ui/popover` + `NumberInput` 构建 | `@ep133/ui/toolbar`, `popover`, `number-input`, `toggle` |
| **音高轨（`jbass` / `wurli` / `flute`）目前是整行纯文本展示** | 在保留快捷文本编辑的同时，为每步音符提供可读音高胶囊与点击展开的迷你钢琴/八度微调 Popover（复用 `PianoStrip` 视觉基因），支持步进内快速移调/改时值 | `@ep133/ui/popover`, `segmented-control` |
| **底部三大段英文 MIDI 冲突提示占据过多高度** | 替换为一条紧凑的中文 `@ep133/ui/status-pill`（例如：`3 条旋律轨音符与打击垫键位重叠 · 点击查看或设为 MIDI Ch 1`），点击展开中文诊断 Popover 并支持一键定位调整 | `@ep133/ui/status-pill`, `popover` |

---

## 3. 音色与采样工作台精修（Phase 3 · `apps/studio/src/components/sounds/`）

涉及组件：`SoundDesigner`、`DesignControls`、`PadMapPanel`、`SampleLibrary`、`SampleLibraryInspector`、`SampleTab`、`KitTab`、`PackListPanel`。

### 3.1 `DesignControls.tsx`（929 行）仪器化重构

对照 [sounds.png](../../../screenshots/zh-CN/sounds.png)，当前最大问题是“全列细长橙色滑块堆叠 + `88px` 首列导致中文标签被硬截断（如 `unison voic...`、`基准音高 Pit...`）+ 粗黑框嵌套 + 手写 `editingExact` 输入逻辑”。

1. **拆分与仪器化布局**：
   - 将巨型 `DesignControls.tsx` 按职责拆为独立子面板（`EngineSection`、`LevelPitchSection`、`EnvelopeSection`、`FilterModSection`、`LayerHeader`）。
   - **参数控件升级**：
     - 频率、共振、失谐、立体声宽度、Drive、Cutoff 等连续旋钮类参数 → 改用 `@ep133/ui/knob`（3 列或 4 列精密旋钮网格，完整显示中英文名称与 `--font-num` 数值，**零标签截断**）。
     - 音量、ADSR（Attack / Hold / Decay / Sustain / Release）→ 改用水平/垂直 `@ep133/ui/fader` + `NumberInput` 组合（保留 ADSR 推子群的视觉直觉）。
     - 波形/模式/开关类参数 → 改用 `@ep133/ui/select`、`SegmentedControl` 与 `Switch`。
   - **消除手写状态 hook**：移除 `ParamRow` 中手写 `editingExact` 状态与 `exactInputRef`，统一交由 `@ep133/ui/number-input` 与 `Knob` 双击/滚轮交互处理。
2. **波形 / 频谱 / 声学视窗精修**：
   - 保持 `design-draw.ts` 的暗底高精度示波器视觉，优化画布外框、db/Hz/ms 刻度排印与试听/长按/输出路由栏的按钮秩序；`Vary` 与 `Morph` 区块用细线分组并配 `NumberInput` / `Knob`。

### 3.2 `SampleLibrary` 与 `PadMapPanel`（融入官方 EP Sample Tool 美学）

对照 `.local/ko2-reference/ui-and-design/sample-tool-disconnected.png`（[sample-tool-interaction.md](../../../.local/ko2-reference/ui-and-design/sample-tool-interaction.md)）：

1. **右侧书签式分类索引**：在 `SampleLibrary` 引入贴合官方 Sample Tool 的分类快速切换页签（`ALL / KICK / SNARE / CYMB / PERC / BASS / MELOD / LOOP / USER / SFX`），与当前 CC0 采样库与设备槽位打通。
2. **精密槽位表格与详情检查器（`SampleLibraryInspector`）**：清晰展示槽位编号 `001–999`、名称、声道（`MONO`/`STEREO`）、采样率（`46.875 kHz`）、体积、时长与一键分配到当前选中 `Group + Pad`。
3. **`PadMapPanel` 与真机映射一致**：4×3 格子排布严格匹配真机 `7 8 9 / 4 5 6 / 1 2 3 / . 0 ENT`，高亮当前选中 Pad 与槽位号，写回设备按钮统一采用 `@ep133/ui/button` + `AlertDialog` / 确认反馈。
4. **全面清除原生 `<input type="file">`** ：`SampleLibrary.tsx` 与 `SampleTab.tsx` 改用 `@ep133/ui/file-input`。

---

## 4. 编曲与设备设置精修（Phase 4 · `song/` & `device/`）

### 4.1 编曲工作台（`apps/studio/src/components/song/`）
涉及组件：`SongArranger`、`SongExportPanel`（消除 `song.css` 301 行）。

1. **Timeline 乐器感重构**：
   - 顶部增加清晰的小节标尺（Bar Ruler）、累计时长与实时播放头竖线（跟随 `realtimeBus` 移动）。
   - 段落色块采用克制的 Teenage Engineering 信号色（橙 `#F05A24` / 蓝 `#5394B5` / 炭黑 `#231F20` / 沙金 `#DDA574` / 洋红 `#BC487D`），加细微顶部内高光与圆角。
   - 列头循环次数（`×1`、`×2`…）使用紧凑步进控件（`@ep133/ui/number-input` 风格），新增/删除/重排段落辅以 `motion` 列表微过渡。
2. **底部“可用段落”与右侧“导出与存档”秩序**：
   - 用 `@ep133/ui/scroll-area` 承接可用段落与已保存 Song 列表，搜索框使用 `@ep133/ui/input`；对齐 EP-133 真机的 `COMMIT` / `Scene` / `Song List` 术语说明。

### 4.2 设备与系统工作台（`apps/studio/src/components/device/`）
涉及组件：`DeviceIdentityPanel`、`MidiMonitorPanel`、`PadBankSnapshotPanel`、`SamplesBackupAliasesPanel`、`OfficialArchiveReviewCard`。

1. **硬件规格与内存可视化**：对照 `.local/ko2-reference/manual-and-specs/midi-system-and-specs.md`，用 `@ep133/ui/meter` 精确展示 **128 MB**（含老型号 64 MB 识别兼容）设备存储空间、已用样本数与连接方式。
2. **`SYSTEM` 与 MIDI 参数面板化**：以真机三位设置码（如 MIDI 通道、时钟同步 IN/OUT、节拍器/电平参数）的逻辑组织设备配置，使用 `@ep133/ui/select` 与 `Switch` 替代零散表单。
3. **安全文件导入与危险操作保护**：
   - `OfficialArchiveReviewCard.tsx` 原生 `<input type="file">` 替换为 `@ep133/ui/file-input`。
   - 整机/项目恢复、清空槽位等写硬件操作统一接入 `@ep133/ui/dialog`（`AlertDialog`）二次安全确认，明确告知影响范围。
4. **`MidiMonitorPanel`**：使用 `@ep133/ui/scroll-area` + 等宽实时字节流配色标签（SysEx / Note On / CC / Clock），支持一键暂停/过滤/清空。

---

## 5. 全站收口与跨端一致性检查（Phase 4 尾声）

1. **官网（`apps/site`）同步升级**：`LandingPage.tsx` 替换掉旧 `HeroEp133Unit.tsx`，改用 `@ep133/hardware` `<Ep133Unit />`，确保官网展示与 Studio 工作台在硬件造型、段码屏和交互体验上 100% 同源。
2. **无障碍与键盘体验**：所有交互元素支持键盘导航（`Toolbar` 方向键、`Tabs` 左右键、`Esc` 关闭浮层、`Shift` 精细调参、`Space` 全局走带），符合 `<MotionConfig reducedMotion="user">`。
3. **中英文混排走查**：在中文（`zh-CN`）与英文（`en`）双语下分别完整走查四个视图与新手指南抽屉，确认零文字截断、零英文残留告警块。
