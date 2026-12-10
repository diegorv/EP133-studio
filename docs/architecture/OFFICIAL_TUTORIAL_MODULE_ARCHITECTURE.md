# EP-133 1:1 官方交互教程模块架构规划

> **上游文档。** 本文为 Loosand 的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 撰写，在此作为其设计记录保留。它描述的是上游项目的规划，而非本 fork 的规划；文中提到的部分路径和链接（如 `apps/site` 与 Vercel 部署工作流）在本仓库中已不存在。

- 文档日期：2026-11-30
- 文档状态：P0–P3 核心实现已完成（`STUDIO_UI_REDESIGN_PLAN.md` 底层原语合入后接入，P4 待后续扩展）
- 适用模块：`packages/ui/`、`packages/hardware/`、`apps/studio/`、`docs/.local/ep133-reference/`
- 关联文档：[DESIGN.md](../../DESIGN.md) · [STUDIO_UI_REDESIGN_PLAN.md](./STUDIO_UI_REDESIGN_PLAN.md) · [WEB_FIRST_ARCHITECTURE.md](./WEB_FIRST_ARCHITECTURE.md) · [INTERACTIVE_TUTORIAL_DESIGN.md](./INTERACTIVE_TUTORIAL_DESIGN.md)

---

在学习 EP-133 K.O. II 编曲的初期，如果将大模型对话或 Remote MCP 耦合进教学链路，学习者很难区分问题是出在「编曲概念本身」还是「按键与设备同步」。因此，当前阶段暂停 AI 教练与外部 Agent 相关的交互探索，优先建设一个零外部依赖的纯教程模块。

仓库目前已经具备四项可复用的基础输入：`packages/hardware` 的 1:1 交互面板与 Super Segment 屏幕组件、`BrowserSynth` 与 222 个 CC0-1.0 / MIT 授权采样、`StudioTransport` 的 Web MIDI 双向状态回传链路，以及本地爬取整理的 EP-133 OS 2.5 官方指南镜像（`catalog.json` 含 89 篇中英双语文档与 448 张配图）。

本规划将上述输入组织进 `apps/studio` 左侧栏独立的 `learn` 视图（左半屏 1:1 真机面板 + 右半屏官方教程工作台），并用**「四阶段规则编译管线 + 稀疏外挂增强层（Sparse Overlay）」**呈现全部 89 篇教程：通用规则确保全库零手工配置即可按统一版式与联动方式渲染，稀疏增强层只负责听觉示范、屏幕预期预览与真机校验这类无法从静态原文推导的增量能力。本文固定架构原则、规则体系、核心契约、协议边界与演进里程碑；视觉动画与文案微调等易变细节留到各阶段实现时再定。

---

## 1. 稳定的架构原则

1. **纯教程独立运行**：`learn` 视图不依赖 LLM、BYOK 密钥、Cloudflare Relay 或任何云端推理接口。文档编译、键位解析、音频示范与真机校验均在浏览器本地完成。
2. **固定 50/50 双栏契约隔离**：桌面端左侧半屏始终承载 `Ep133Unit`（硬件视觉载体与音频触发入口），右侧半屏承载 `TutorialWorkbench`（官方教程、步骤闯关与状态条）。两侧只通过 `useLearnStore` 的状态契约交互，不互相查询或改写对方的内部 DOM。
3. **规则引擎兜底全库，稀疏增强层按需叠加**：89 篇官方教程全部经由同一套前端编译规则自动完成分页、分步拆解、键帽高亮与反向查章；只有「屏幕预期读数」「听觉对比示范」「新手编曲补课」「真机过关规则」才作为稀疏 `ChapterOverlay` 挂载到高频章节。不写按页面编号硬编码的独立组件。
4. **原文只读与版权隔离**：`docs/.local/ep133-reference/` 维持只读且保留在 `.gitignore` 中，不进入 Git 仓库也不随 `apps/studio/dist` 静态产物分发。本地开发与预览经 `apps/studio/vite.config.ts` 的 `/__local-guide/` 中间件按需读取；当该目录不可用时，工作台自动降级到内置 `GuideDrawer` 或后续原创基础课程。
5. **真机 / 虚拟面板 / 手动勾选三轨兜底**：对于 EP-133 硬件本身通过 USB MIDI / SysEx 上报的状态（切项目、选组、换采样、拍击打击垫、播放与 BPM），系统执行自动校验；对于硬件不上报的功能键或机内私有状态，支持左侧虚拟面板演练以及手动点击确认，保证学习流程在任何环境下都不会阻塞。
6. **全站设计体系与零分叉约束**：所有教程界面、`@ep133/hardware` 引导环（`CoachRing`）与 LCD 预览（`ScreenPreviewOverlay`）必须统一遵循 [DESIGN.md](../../DESIGN.md) 与 [STUDIO_UI_REDESIGN_PLAN.md](./STUDIO_UI_REDESIGN_PLAN.md) §5.2–5.3：
   - 样式一律使用 `packages/ui/src/tokens.css` `@theme` 语义类（`bg-te-plate`、`text-te-ink`、`border-line`、`font-num`、`font-mono`），禁止新建组件级 `.css` / `@keyframes`、禁止 Tailwind 任意值（`bg-[#...]` / `shadow-[...]`）或静态内联 `style={{}}`、禁止 `dark:` 分支；
   - 交互控件直接复用 `@ep133/ui` 封闭原语（`SegmentedControl`、`Collapsible`、`StatusPill`、`Button`、`Toggle`、`Input`、`KeycapBadge`、`ComboDiagram`、`CoachRing`），严禁在 `apps/studio` 直接引入 `@ui-sdk/react` 或扩展私有变体；
   - 教程内容区使用 `InstrumentSection variant="flush"` 与 `1px` 工程线切分，消除嵌套阴影卡片与发光晕影，保持 TE 信号橙占比 ≤ 8%，动画统一使用 `@ep133/ui/motion` 预设曲线并响应 `prefers-reduced-motion`。

---

## 2. 核心体系：用一套规则呈现全部 89 篇官方教程

对本地镜像 `docs/.local/ep133-reference/` 的全量 89 篇中英文文档做结构扫描后，可以观察到两组稳定的规律：

1. **结构可归约性**：全库 89 篇文档按 `catalog.json` 的父子关系、二级标题（`##`）编号形态以及表格存在性，可以无遗漏地归入 **5 种页面原型**（`7 + 16 + 35 + 5 + 26 = 89`）。
2. **键位词条高度收敛且中英同构**：全库中文与英文正文出现的反引号词条完全对应，共 24 种，其中 22 种直接映射到物理硬件控件——`SHIFT`（82 次）、`+`（77）、`−`（60）、`X`（35）、`Y`（33）、`PLAY`（33）、`MAIN`（30）、`RECORD`（30）、`ERASE`（28）、`ENTER`（23）、`SOUND`（18）、`D`（17）、`KEYS`（16）、`A`（14）、`SAMPLE`（14）、`FX`（13）、`C`（11）、`TIMING`（11）、`TEMPO`（11）、`FADER`（10）、`B`（9）、`CHOP`（3），其余仅 `FMT`（1）与 `TE032AS001`（1）两例非键位编号。

基于这两组规律，教程渲染引擎采用四阶段确定性编译管线，将任意一篇只读 Markdown 编译为统一中间表示 `TutorialDocument`，再交给单一渲染器呈现：

```mermaid
flowchart LR
  RAW["只读源数据 (catalog.json + 89 篇 MD)"] --> S1["Stage 1: 文档标准化 (Markdown -> TutorialDocument IR)"]
  S1 --> S2["Stage 2: 5 条原型判定规则 (自动选模板)"]
  S2 --> S3["Stage 3: 键位与动词意图规则 (自动生成高亮)"]
  S3 --> S4["Stage 4: 稀疏 Overlay 合并 (屏幕预览 / 示范 / 补课 / 校验)"]
  S4 --> RENDER["统一 TutorialRenderer + useLearnStore"]
  RENDER <-- "正向高亮 / 反向查章" --> HW["左侧 Ep133HardwareUnit + Ep133Screen"]
  RENDER -- "触发示范" --> AUDIO["BrowserSynth / StudioTransport"]
  VERIFY["VerifyEngine (realtimeBus / pads / device)"] -- "过关状态" --> RENDER
```

### 2.1 Stage 1：文档标准化解析（Markdown → `TutorialDocument` IR）

解析器在读取原始 Markdown 后执行三步归一化，使后续规则与语言版本解耦：
- 剥离每页顶/底部的静态镜像导航行（如 `[English](...)`、`[教程目录](...)`、`[官方页面](...)`），由工作台顶栏/底栏统一提供语言切换与来源链接；
- 按二级标题 `##` 将正文切分为 `introBlocks`（导语区）与有序的 `sections[]`（小节数组），同时提取每个小节的原始编号（如有 `## 1.`、`## 12.`）与锚点；
- 将配图相对路径（`../../../assets/...`）统一重写为 `/__local-guide/assets/...`。

### 2.2 Stage 2：5 条页面原型自动判定规则（覆盖全部 89 篇）

编译器按优先级依次执行 `R1` 到 `R5`，为每一篇文档分配唯一 `PageArchetype`，无需逐篇手写路由或页面组件：

| 优先级 | 原型 (`PageArchetype`) | 判定条件（全确定性） | 命中篇数与典型章节 | 统一呈现形态与默认互动 |
| :--- | :--- | :--- | :--- | :--- |
| **R1** | `hub`（章节导航页） | `catalog` 存在子条目（`children.length > 0`）且正文 `sections.length <= 2` | **7 篇**：`3`、`4`、`7`、`8`、`9`、`10`、`12` | 子节卡片网格 + 导语说明 + 本章各小节完成进度总览 |
| **R2** | `step-flow`（分步实操页） | 存在 `>= 2` 个以数字编号开头的 `## <数字>.` 小节 | **16 篇**：`7.1`（16 步）、`7.2`（19 步）、`12.1`–`12.11`、`1.1`、`2`、`product-page` | 自动提供「单步闯关 / 整页长文」切换、步骤编号胶囊进度条、上下步按钮与单步校验栏 |
| **R3** | `table-ref`（参数速查表页） | 正文包含 Markdown 管道表格（`\| --- \|`） | **5 篇**：`14`、`14.1`、`14.2`、`14.4`、`14.5` | 带即时关键词过滤的检索表格；在 `14.2` MIDI 音符映射中点击行可直接联动试听对应 Pad |
| **R4** | `topic-cards`（功能主题卡页） | 存在 `>= 2` 个非编号 `##` 小节 | **35 篇**：`8.1`–`8.4`、`9.1`–`9.7`、`10.1`–`10.5`、`11`–`11.9`、`1`、`5`、`6`、`16` 等 | 每个 `##` 渲染为独立可悬停/点击的专题操作卡；鼠标滑过某张卡即同步点亮左侧对应键位 |
| **R5** | `simple-note`（单主题精讲页） | 不满足 R1–R4 的其余短篇 | **26 篇**：`3.1`、`4.1`–`4.8`、`6.1`–`6.2`、`8.2.1`–`8.2.6`、`11.9.1`、`15` 等 | 单页精讲卡；进入页面自动点亮该页提及的核心控件与组合键 |

当官网后续新增小节或修订文字时，只要 Markdown 仍遵循上述结构约定，新文档会自动按 `R1`–`R5` 落入对应模板，不需要同步修改前端代码。

### 2.3 Stage 3：键位与动作意图抽取规则

针对每个 `TutorialSection` 的文本，编译器执行三项纯前端规则生成默认高亮与行内可点键帽：
1. **控件词典白名单**：识别标准反引号控件名（上述 22 个高频物理键、`1–9` / `.` / `0` / `ENTER`、以及中文环境中的 `推子`、`打击垫`、`橙色旋钮`、`灰色旋钮`），同时明确跳过代码块与 `FMT`、`TE032AS001` 等非控件文本，避免误亮。
2. **前置动词意图分类**：扫描控件前紧邻的中文或英文动词以决定 `ControlActionIntent`：
   - 命中 `按住` / `同时按住` / `长按` / `hold` → `"hold"`；
   - 命中 `转动` / `旋转` / `拧` / `turn` → `"turn"`；
   - 命中 `推高` / `推拉` / `滑动` / `slide` / `fader` → `"slide"`；
   - 其余点按、敲击或默认情况 → `"press"`。
3. **分句组合归组**：同一分句内通过 `+`、`／`、`和`、`再按`、`并按`、`后转动`、`and` 连接的多个控件，自动聚合成一组组合动作（例如 `按住 MAIN + 点按 PAD 6`），统一显示在左侧面板底部的引导胶囊条上。

### 2.4 Stage 4：稀疏外挂增强层（Sparse Overlay）与反向查章

Stage 1–3 负责 100% 页面的结构、键帽与基础按键高亮；Stage 4 仅在「原文文本无法直接推导出」的地方按需叠加增强元数据：
- **何时写 Overlay**：需要向左侧 Super Segment 小屏注入预期读数（`screenPreview`）、需要给出节奏/Swing 声音对比（`demos`）、需要补充零基础乐理或术语（`theoryNote`）、需要接入 USB 真机过关条件（`verify`），或少数句子需要修正区间展开（`controlsOverride`，如将「按 1–9 中的一枚打击垫」收敛为默认高亮 `PAD_6`）。
- **缺省退化**：未配置 `ChapterOverlay` 的章节在 Stage 4 直接透传 Stage 1–3 产出，不报缺失错误，也不影响阅读与按键高亮。
- **反向联动规则（左面板 → 右教程）**：维护一张静态 `CONTROL_TO_CHAPTER_MAP`（映射 `HardwareControlId` 到对应官方 `chapterId`）。开启「点左侧按键查章节」后，点按左侧任意控件即可直接切换右侧文档。

---

## 3. 核心稳定数据契约

以下契约在 `packages/hardware` 与 `apps/studio/src/domain/learn/` 之间共享，构成编译器、状态库与硬件面板的唯一接口边界：

```ts
export type HardwareControlId =
  | "OUTPUT" | "INPUT" | "SYNC" | "MIDI" | "USB"
  | "VOLUME" | "SOUND" | "MAIN" | "TEMPO" | "KNOB_X" | "KNOB_Y"
  | "KEYS" | "FADER" | "FADER_SLIDER" | "SHIFT"
  | "GROUP_A" | "GROUP_B" | "GROUP_C" | "GROUP_D"
  | "SAMPLE" | "TIMING" | "FX" | "ERASE" | "MINUS" | "PLUS" | "RECORD" | "PLAY"
  | "PAD_DOT" | "PAD_0" | "PAD_ENTER"
  | "PAD_1" | "PAD_2" | "PAD_3" | "PAD_4" | "PAD_5" | "PAD_6" | "PAD_7" | "PAD_8" | "PAD_9";

export type ControlActionIntent = "press" | "hold" | "turn" | "slide" | "verified";

export interface ControlHighlight {
  id: HardwareControlId;
  intent: ControlActionIntent;
  label?: string;
}

export type PageArchetype = "hub" | "step-flow" | "table-ref" | "topic-cards" | "simple-note";

export interface ScreenPreviewOverlay {
  digits: string; // 例如 "P.06" | "014" | "1.1.1" | "LN.1" | "C-b" | "Cmt"
  activeMode?: "main" | "tempo" | "sound" | "fx" | "keys" | null;
  caption: string;
}

export interface AudioDemoSpec {
  id: string;
  label: string;
  bpm: number;
  swing?: number; // 50..75
  /** 复用现有记谱文本交由 BrowserSynth / StudioTransport 播放，同步点亮左侧打击垫 */
  notationText: string;
}

export type VerificationRule =
  | { kind: "manual" }
  | { kind: "device_project"; min: number; max: number }
  | { kind: "device_group"; group: "A" | "B" | "C" | "D" }
  | { kind: "device_pad_selection"; pad: string }
  | { kind: "device_pad_sound_changed"; pad: string }
  | { kind: "device_pad_hit"; pad?: string; count: number; minVelocitySpread?: number }
  | { kind: "device_transport_bpm"; min: number; max: number; requirePlaying?: boolean }
  | { kind: "virtual_control_action"; controls: HardwareControlId[] };

export interface StepOverlay {
  /** 对应官方 Markdown 中 `## <stepNumber>.` 标题锚点或小节序号 */
  stepAnchor: string;
  controlsOverride?: ControlHighlight[];
  screenPreview?: ScreenPreviewOverlay;
  theoryNote?: { title: string; body: string };
  demos?: AudioDemoSpec[];
  verify?: VerificationRule;
}

export interface ChapterOverlay {
  chapterId: string;
  steps?: StepOverlay[];
}

export interface TutorialSection {
  id: string;
  anchor: string;
  stepNumber: number | null;
  heading: string;
  rawMarkdown: string;
  controls: ControlHighlight[];
  screenPreview?: ScreenPreviewOverlay;
  theoryNote?: { title: string; body: string };
  demos?: AudioDemoSpec[];
  verify?: VerificationRule;
}

export interface TutorialDocument {
  id: string;
  archetype: PageArchetype;
  title: string;
  docPath: string;
  sourceUrl: string;
  introMarkdown: string;
  sections: TutorialSection[];
  children: GuideCatalogEntry[];
}

/** 唯一文档编译入口：整合 Stage 1–4 产出标准 TutorialDocument */
export function compileTutorialDocument(
  rawMarkdown: string,
  entry: GuideCatalogEntry,
  children: GuideCatalogEntry[],
  overlay?: ChapterOverlay,
): TutorialDocument;
```

---

## 4. EP-133 真机协议边界与校验策略

结合仓库现有的 [`types.ts`](../../apps/studio/src/api/types.ts)、[`pads-store.ts`](../../apps/studio/src/stores/pads-store.ts) 与 [`device-store.ts`](../../apps/studio/src/stores/device-store.ts)，网页端通过 Web MIDI / SysEx 能直接感知的状态与硬件不上报的动作存在明确边界：

| 类别 | 具体硬件行为 | 协议层状态 / 事件来源 | 教程校验与交互策略 |
| :--- | :--- | :--- | :--- |
| **可直接感知** | 切换当前工程（P1–P9） | `usePadsStore` 的 `project`、`project` 事件与 `openProject()` | 在 7.1 / 7.2 第 1 步实时显示当前工程，支持一键切到空项目 `P.06` 或检测切入 `6–9` 自动过关 |
| **可直接感知** | 选择组（A–D）或点击打击垫 | `realtimeBus` 的 `device_pad_selection` 事件 | 监听 `group` 与 `pad` 字段，对应选组/选垫步骤实时打勾 |
| **可直接感知** | 为打击垫分配或更换采样 | `device_pad_metadata` 事件与 `pads` 命令快照 | **结果态间接校验**：检测目标 Pad 的 `sound` 槽位发生变化即过关，并展示当前名称/编号 |
| **可直接感知** | 敲击打击垫与演奏力度 | `realtimeBus` 的 `device_note`（含 `note` 与 `velocity`） | 用于「敲 4 下底鼓」「12.1 力度感应测试（比较轻重敲击的 `velocity` 差值）」自动过关 |
| **可直接感知** | 走带播放与 BPM 调整 | `useDeviceStore` 的 `deviceTransport`（`playing`、`bpm`） | 用于调整速度区间或启动播放的步骤校验 |
| **可直接感知** | 实时音频与滤波听感 | `LiveStripBar` 的 USB Audio 输入监控 | 在 `11 效果器` 等章节提示开启侧栏 USB 监听，配合频谱观察滤波变化 |
| **不上报动作** | 按下 `SHIFT`、`SOUND`、`MAIN`、`TIMING`、`FX`、`RECORD`、`COMMIT` 等功能键 | EP-133 硬件不通过 USB MIDI / SysEx 发送修饰键或模式键按键事件 | 不检测按键本身，改为**检测后续结果态**，或通过左侧虚拟面板点击 + 手动「我已完成」过关 |
| **不上报动作** | 机内步进写入音符、切换长度 `LN.1`、提交 Scene | 机器不会在录音/提交瞬间向电脑流式推送 Pattern 内部音符变更 | 保留左侧虚拟面板演练过关，同时允许真机操作后一键手动勾选下一步 |

---

## 5. 代码模块边界与影响面

| 模块路径 | 当前状态 | 目标实施内容 | 隔离与兼容边界 |
| :--- | :--- | :--- | :--- |
| [`apps/studio/vite.config.ts`](../../apps/studio/vite.config.ts) | 已完成（纯数据层，零 UI 耦合） | 挂载 `/__local-guide/` dev/preview 只读本地指南代理中间件（`catalog.json` / `doc` / `assets`） | 带路径穿越防护，不参与生产构建产物打包 |
| [`apps/studio/src/domain/learn/types.ts`](../../apps/studio/src/domain/learn/types.ts) & [`guide-client.ts`](../../apps/studio/src/domain/learn/guide-client.ts) | 已完成（纯数据层，零 UI 耦合） | 定义核心契约类型，提供本地目录校验、相对配图 URL 重写与清单/正文异步获取 | 纯 TypeScript 契约与 fetch 封装 |
| [`apps/studio/src/domain/learn/control-registry.ts`](../../apps/studio/src/domain/learn/control-registry.ts) | 已完成（纯数据层，零 UI 耦合） | 维护 40 个物理控件中英别名表、前置动词意图词典与 `CONTROL_TO_CHAPTER_MAP` 反向查章映射 | 纯数据与查表函数，无 React / DOM 依赖 |
| [`apps/studio/src/domain/learn/compiler.ts`](../../apps/studio/src/domain/learn/compiler.ts) | 已完成（纯数据层，零 UI 耦合） | 实现 `compileTutorialDocument`（Stage 1 IR 切分 + Stage 2 五原型判定 + Stage 3 键位高亮抽取 + Stage 4 Overlay 合并） | 已通过真实 89 篇全库单测与 1,040 处配图资源校验 |
| [`apps/studio/src/domain/learn/chapter-overlays.ts`](../../apps/studio/src/domain/learn/chapter-overlays.ts) | 已完成 `7.1` / `7.2` 与 `8–12` 章 | 存放高频章节稀疏 `ChapterOverlay`（屏幕读数、新手乐理、A/B 听觉示范、`Verify` 规则） | 仅做声明式数据挂载，全部示范均经 `parsePatternNotation` 校验 |
| [`apps/studio/src/domain/learn/builtin-curriculum.ts`](../../apps/studio/src/domain/learn/builtin-curriculum.ts) | 已完成（P4 原创双语课程） | 提供公网/Vercel 部署时的 15 节原创中英互动课程（覆盖全部 5 原型、40 个物理控件与 48 键 MIDI 表） | 原创编写，零引用 `docs/.local/` 本地官方文本与图片资源 |
| [`apps/studio/src/domain/learn/verify-engine.ts`](../../apps/studio/src/domain/learn/verify-engine.ts) | 已完成（纯数据层，零 UI 耦合） | 提供无头校验求值器与 `realtimeBus` / `usePadsStore` / `useDeviceStore` 订阅入口 | 仅在 `learn` 视图激活且存在待校验步骤时订阅事件 |
| [`apps/studio/src/stores/learn-store.ts`](../../apps/studio/src/stores/learn-store.ts) | 已完成（纯数据层，零 UI 耦合） | 收拢章节选择、视图模式（单步/整页）、`activeHighlights`、`screenPreview`、反向查章开关与步骤完成记录（`localStorage` 持久化） | 与 `editor-store`、`song-store` 解耦，无 React 依赖 |
| `packages/ui/src/`（`KeycapBadge` / `ComboDiagram` / `CoachRing`） | 已复用（由 `@ep133/ui` 提供） | 由全站 UI 重构统一建设 `@ep133/ui` 教程原语与封闭变体 | 通过 `@ep133/ui` 对外暴露，禁止 `apps/studio` 手写平行样式 |
| [`packages/hardware/src/ep133-unit.tsx`](../../packages/hardware/src/ep133-unit.tsx) | 已完成（P1） | 增加可选 `tutorialHighlights`（`motion` 零发光高亮框）、`reverseLookupActive` 与 `onTutorialControlClick` | 不传教程属性时，`beat` 视图视觉与交互保持原样 |
| [`packages/hardware/src/ep133-screen.tsx`](../../packages/hardware/src/ep133-screen.tsx) | 已完成（P1） | 增加可选 `previewOverlay` 覆盖显示（使用授权暖沙色 `--color-te-screen-sand` `#dda574`）与 `PREVIEW` 标记 | 退出预览后立即回退显示原有 `setDisplay` 与实时模式状态 |
| [`apps/studio/src/components/beat/Ep133Unit.tsx`](../../apps/studio/src/components/beat/Ep133Unit.tsx) | 已完成（P1） | 在 `learn` 视图透传 `useLearnStore` 的高亮、预览与反向查章回调，并拦截切页键跳出 | 通过可选 prop 或视图隔离，不影响 `beat` 性能 |
| [`apps/studio/src/components/learn/`](../../apps/studio/src/components/learn/TutorialWorkbench.tsx) | 已完成（P0–P4） | 已实现 `LearnHardwareUnit`、`LearnHardwareStatusBar`、`TutorialWorkbench`、`TutorialArchetypeRenderer` 与 `GuideMarkdownView`（全部基于 `@ep133/ui` 与 `flush` 细线） | 本地自动挂载 `/__local-guide/` 官方镜像（目录可切 Built-in），公网自动进入原创内置课程 |

---

## 6. 演进里程碑（P0–P4）与暂不锁死的细节

### 6.1 分阶段里程碑

> **实施前置依赖**：在 [STUDIO_UI_REDESIGN_PLAN.md](./STUDIO_UI_REDESIGN_PLAN.md) 的 Phase 0–3（`tokens.css` 与 `@ep133/ui` 原语升级、新壳层与主工作台重构）完成后，按以下 P0–P4 阶段推进本模块实现，确保全部界面直接建立在统一组件原语与样式纪律之上。

| 阶段 | 核心交付范围 | 验收标准 |
| :--- | :--- | :--- |
| **P0：分屏骨架与本地只读镜像代理（已完成）** | 接入左侧栏 `learn` 视图、`ViewLayout` 50/50 分屏、Vite `/__local-guide/` 本地代理、`GuideMarkdownView` 与降级卡片 | `typecheck`、`biome check`、`vitest run` 与 `vite build` 全部通过；不修改 `docs/.local/`；通过反漂移静态检查 |
| **P1：规则编译器 + 5 原型呈现 + 双向高亮（已完成）** | 实现 `control-registry.ts`、`compiler.ts`、`learn-store.ts`；复用 `@ep133/ui` 呈现 5 种页面原型，并在 `Ep133HardwareUnit` 接入无发光引导框与 `Ep133Screen` `PREVIEW` 叠加 | 单测验证全库 89 篇无遗漏归入 5 原型及键位抽取准确；全部 89 篇具备左面板联动与反向查章；`beat` 视图无回归 |
| **P2：`7.1` / `7.2` 稀疏增强 + 听觉示范（已完成）** | 为 `7.1`（16 步）与 `7.2`（19 步）补充 `ChapterOverlay`（屏幕预期读数、可折叠编曲补课、`BrowserSynth` 四踩/反拍/时值/Swing 对比示范） | 无真机状态下可在左侧虚拟面板走通 `7.1` / `7.2` 全流程，试听示范时对应打击垫同步闪烁 |
| **P3：USB 真机状态条 + `VerifyEngine`（已完成）** | 接入 `verify-engine.ts` 订阅 `realtimeBus` / `usePadsStore` / `useDeviceStore`；在教程顶部展示当前真机工程、组别与已装音色状态条 | 插上 EP-133 后可一键切入空项目 `P.06`；在真机选组、换采样、敲击打击垫可实时完成步骤打勾 |
| **P4：高频章节扩展 + 公网版原创新手课程（已完成）** | 为第 8–12 章补充 `ChapterOverlay`（`KEYS`、采样切片、FX/推子、力度动态）与 `14.1` 组合键表格点击高亮；新增 `builtin-curriculum.ts` 原创中英 15 节完整课程 | 第 7–12 章均具备预览、示范与校验；公网无 `/__local-guide/` 时无缝运行完整互动教程 |

### 6.2 暂不在架构层锁死的细节

以下交互打磨与文案细节允许在各阶段实现时灵活调整，不提前在架构文档中写死：

- 键帽高亮的具体动画曲线、角标位置及色板微调；
- 每篇补课折叠块的文案长短、配图方式及是否附带迷你 16 步示意图；
- 音频示范预设的具体数量、BPM 默认值与音色分配细节；
- 学习进度在 `localStorage` 中的存档粒度与版本号结构。
