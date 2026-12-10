# 01 · UI-SDK 地基、Tailwind v4 与 Motion 动效规范

> **上游文档。** 本文为 Loosand 的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 撰写，在此作为其设计记录保留。它描述的是上游项目的规划，而非本 fork 的规划；文中提到的部分路径和链接（如 `apps/site` 与 Vercel 部署工作流）在本仓库中已不存在。

- 所属总纲：[DESIGN_POLISH_AND_UI_ARCHITECTURE.md](../DESIGN_POLISH_AND_UI_ARCHITECTURE.md)
- 对应阶段：**Phase 0（前置整理与清除漂移）**

---

## 1. 设计令牌单源化（`packages/ui/src/tokens.css`）

当前存在三处互相冲突的 `@theme` 声明：`packages/ui/src/tokens.css`、`apps/studio/src/styles/index.css`（覆写了硬黑块阴影 `--shadow-te: 5px 5px 0 var(--color-te-ink)` 并丢失中文字体回退）与 `apps/site/src/app/globals.css`（覆写了 `--color-ground` / `--color-paper` / `--color-te-muted`）。

### 1.1 收敛规则
1. **唯一 `@theme` 来源**：只有 `packages/ui/src/tokens.css` 允许定义全站语义色彩、字体、阴影与硬件色板令牌。
2. **清理冲突覆写**：
   - 删除 `apps/studio/src/styles/index.css` 第 12–19 行的 `@theme` 块与第 45–59 行的 `@keyframes np-stripe` / `.np-fill-active`。
   - 删除 `apps/site/src/app/globals.css` 第 9–21 行的 `@theme` 块与第 45–57 行的 `.ep-grille`。
3. **统一后的核心令牌定义**（对齐 `.local/ko2-reference/ui-and-design/design-tokens.md` 与 4K 真机实测色值）：

```css
@theme {
  /* 工作台环境与纸张层级 */
  --color-ground: #e6e3dc;
  --color-ground-dot: rgba(35, 31, 32, 0.11);
  --color-paper: #f8f7f3;
  --color-paper-2: #ecebe5;
  --color-paper-3: #d9d7cf;

  /* EP-133 硬件机身与表面 */
  --color-te-chassis: #e4e3df;       /* 上半部暖白哑光面板 */
  --color-te-deck: #a8aaa9;          /* 下半部喷砂中灰操控面板（1:1 还原真机） */
  --color-te-plate: #f1f2f2;         /* 指南/Sample Tool 浅灰底 */
  --color-te-line-soft: #d1d3d4;     /* 工程细分隔线 */
  --color-te-grey: #989fa5;
  --color-te-grey-dark: #818e95;
  --color-te-ink: #231f20;
  --color-te-ink-2: #4a4950;
  --color-te-muted: #75737b;
  --color-te-pad: #221f1f;           /* 炭黑打击垫 */
  --color-te-pad-text: #ebe8de;

  /* TE 信号色（克制使用，只留给核心激活与硬件特征） */
  --color-te-orange: #f05a24;
  --color-te-orange-hot: #f15a22;
  --color-te-orange-soft: #ffd8c7;
  --color-te-blue: #5394b5;
  --color-te-red: #e52817;

  /* 段码屏（LCD） */
  --color-te-screen: #050506;
  --color-te-screen-text: #ffffff;
  --color-te-screen-orange: #f05424;
  --color-te-screen-blue: #5394b5;
  --color-te-screen-magenta: #bc487d;
  --color-te-screen-sand: #dda574;

  /* 语义状态色 */
  --color-good: #3fa96b;
  --color-warn: #efb02e;

  /* 字体栈（保留完整中文与等宽数字支持） */
  --font-num: "DIN Alternate", "Bahnschrift", "D-DIN", "Barlow Semi Condensed", "Arial Narrow", sans-serif;
  --font-sans: "Helvetica Neue", Helvetica, "PingFang SC", "Noto Sans SC", Arial, sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;

  /* 精密仪器阴影（淘汰 5px 5px 0 粗硬阴影） */
  --shadow-te: 0 1px 2px rgba(24, 22, 20, 0.05), 0 14px 32px -18px rgba(24, 22, 20, 0.16);
  --shadow-te-sm: 0 1px 2px rgba(24, 22, 20, 0.05), 0 6px 16px -12px rgba(24, 22, 20, 0.12);
  --shadow-te-key: 0 1.5px 0 rgba(35, 31, 32, 0.28);
}
```

---

## 2. `@ep133/ui` 组件库规格（以 `@ui-sdk/react` 为唯一交互地基）

当前 `packages/ui` 仅导出了 14 个组件，但 `@ui-sdk/react@0.1.0-beta.19` 已内置 50+ 无头原语。所有**标准交互能力与浮层/表单/快捷键状态机**必须通过 `@ep133/ui` 封装提供，业务层禁止直接 import `@ui-sdk/react/*`。

### 2.1 现有组件保留与视觉精修（14 个）

| 导出模块 | 底层 `@ui-sdk/react` | 精修要点 |
| :--- | :--- | :--- |
| `./button` (`Button`, `PlainButton`, `buttonVariants`) | `@ui-sdk/react/button` | 统一细边框与微妙顶部内高光；加入可选 `motion` 轻按反馈；淘汰业务层零散定义的 `MINI_BTN_CLS` |
| `./checkbox` | `@ui-sdk/react/checkbox` | 对齐 1px 精细框体与勾选过渡 |
| `./collapsible` | `@ui-sdk/react/collapsible` | 配合 `motion` 展开高度/透明度过渡，用于 `InstrumentSection` 与合成器分组 |
| `./drawer` | `@ui-sdk/react/drawer` | 移除 `shadow-[-6px_0_0_rgba(35,31,32,0.18)]` 硬阴影，改为精密柔和侧滑阴影 + `motion` 进出场 |
| `./input` (`Input`, `Textarea`) | `@ui-sdk/react/input` | 统一紧凑/标准尺寸、搜索与 URL 前缀槽位，覆盖全站所有文本输入 |
| `./menu` | `@ui-sdk/react/menu` | 统一弹出菜单进出场与条目聚焦态 |
| `./popover` | `@ui-sdk/react/popover` | 吸收 `TermTip` 的悬停/点击固定语义，淘汰业务层手写 `useState(false)` pin 状态 |
| `./resizable` | `@ui-sdk/react/resizable` | 精细分割线拖把样式（细槽线 + 悬停高亮橙线） |
| `./segmented-control` | `@ui-sdk/react/segmented-control` | 引入 `motion` `layoutId` 滑块指示器，替代纯 CSS 阶跃切换 |
| `./select` | `@ui-sdk/react/select` | 替换所有原生 `<select>` 与手写 `PARAM_SELECT_CLS` / `ADDER_SELECT_CLS` |
| `./slider` | `@ui-sdk/react/slider` | 保留用于水平/垂直细调滑条，工作台主力参数由下方 `Knob` / `Fader` 承接 |
| `./surface` (`Card`, `Panel`) | 纯样式容器 | 对齐细线 + 工程面板内高光；新增 `InstrumentSection` 替代 `ModuleCard` 的硬黑边框 |
| `./tabs` | `@ui-sdk/react/tabs` | 支持 `motion` `layoutId` 指示器 |
| `./toggle` | `@ui-sdk/react/toggle` | 统一音序器步进状态、静音/独奏/循环等开关按钮 |

### 2.2 必须补齐的 `@ui-sdk/react` 标准封装（10 个新导出）

| 新增导出 | 底层 `@ui-sdk/react` | 替代的裸写/漂移代码 | 核心设计规范 |
| :--- | :--- | :--- | :--- |
| `./tooltip` (`Tooltip`, `TooltipTrigger`, `TooltipContent`) | `@ui-sdk/react/tooltip` | `apps/studio/src/components/ui/hover-tip.tsx` 直接引入 `@ui-sdk/react/tooltip` | 统一 `HoverTip` 卡片视觉（1px 细边 + 柔和阴影 + 快捷键 `<kbd>`）与 `motion` 淡入 |
| `./toast` (`ToastRegion`, `Toast`, `createToaster`) | `@ui-sdk/react/toast` | `apps/studio/src/components/ui/toast.tsx` 直接引入 `@ui-sdk/react/toast` | 统一 Toast 卡片边框、状态色带与 `AnimatePresence` 弹性滑入滑出 |
| `./dialog` (`Dialog`, `AlertDialog`, …) | `@ui-sdk/react/dialog`, `@ui-sdk/react/alert-dialog` | 替换手写二次点击确认/浏览器原生确认弹窗 | 用于恢复出厂/格式化、覆盖硬件槽位、导入导出确认 |
| `./number-input` (`NumberInput`) | `@ui-sdk/react/number-input` | `DesignControls.tsx` 手写 `editingExact`、`StepGrid.tsx` 手写加减、BPM/Bars/Slot 数字框 | 内置 `−`/`+` 步进、方向键微调、`Shift` 10x 步进与失焦校验，支持等宽 `--font-num` |
| `./switch` (`Switch`) | `@ui-sdk/react/switch` | 用 `Button` 模拟的开关（如自动量化、监听、新手/专业切换、允许硬件写入） | 精密硬件拨动开关外观（短行程滑块 + TE 橙启用态） |
| `./file-input` (`FileInput`) | `@ui-sdk/react/file-input` | `SampleLibrary.tsx` / `SampleTab.tsx` / `OfficialArchiveReviewCard.tsx` 隐藏 `<input type="file">` | 统一触发按钮 + 拖拽区状态（`data-[dragging]` 高亮橙框）与文件校验提示 |
| `./toolbar` (`Toolbar`, `ToolbarButton`, `ToolbarSeparator`) | `@ui-sdk/react/toolbar` | Topbar 走带区、StepGrid 画笔工具栏、SoundDesigner 操作栏 | 由 SDK 自动托管左右方向键焦点游走与无障碍 `role="toolbar"` |
| `./scroll-area` (`ScrollArea`) | `@ui-sdk/react/scroll-area` | `apps/studio/src/styles/index.css` `.thin-scroll` | 统一细滚动条轨道与交互态 |
| `./meter` (`Meter`) | `@ui-sdk/react/meter` | 手写百分比 div（128 MB 采样存储条、输入电平条、步进力度条） | 内置 `aria-valuemin/max/now` 与分段刻度样式 |
| `./separator` (`Separator`) | `@ui-sdk/react/separator` | 零散 `border-l` / `h-4 w-px` | 统一横向/纵向工程细分隔线 |
| `./shortcuts` (`ShortcutsProvider`, `useShortcut`) | `@ui-sdk/react/shortcuts` | `apps/studio/src/components/shell/use-global-shortcuts.ts` | 由 SDK 统一处理输入框屏蔽、浮层作用域隔离与快捷键注册 |

### 2.3 硬件仪器扩展控件（4 个新导出，构建于 `@ui-sdk/react` 能力之上）

| 新增导出 | 用途 | 交互与视觉规范 |
| :--- | :--- | :--- |
| `./knob` (`Knob`) | 合成器频率/共振/驱动/声像/失谐等旋转参数 | 支持指针垂直拖拽（270° 行程）、滚轮微调、`Shift` 0.1x 精调、双击复位默认值；外圈 SVG 刻度弧 + 指针线 + 不截断参数标签与 `--font-num` 读数 |
| `./fader` (`Fader`) | 音色包络 ADSR、通道电平、效果发送推子 | 封装 `@ui-sdk/react/slider`（vertical/horizontal），增加凹槽轨道、刻度标尺、实体推帽与 `Shift` 细调 |
| `./instrument-section` (`InstrumentSection`) | 替代 `ModuleCard` 的工作台面板容器 | 1px `border-te-ink/15` + 柔和顶部内高光；左侧编号徽标（`01` / `02`）+ 标题 + 右侧操作槽；集成 `Collapsible` |
| `./status-pill` (`StatusPill`) | 连接状态、通道提醒、MIDI 冲突提示胶囊 | 紧凑胶囊外显核心状态（中文），点击通过 `@ep133/ui/popover` 展开详细诊断与一键处理 |

---

## 3. 漂移与老式代码逐文件清退清单

### 3.1 绕过 `@ep133/ui` 与裸写表单清单

| 文件路径 | 当前违规写法 | Phase 0 目标迁移 |
| :--- | :--- | :--- |
| `apps/studio/src/components/ui/hover-tip.tsx` | `import { ... } from "@ui-sdk/react/tooltip"` | 改从 `@ep133/ui/tooltip` 导入 |
| `apps/studio/src/components/ui/term-tip.tsx` | `import { ... } from "@ui-sdk/react/popover"` + 手写 `useState` pin | 改从 `@ep133/ui/popover` 导入并简化受控逻辑 |
| `apps/studio/src/components/ui/toast.tsx` | `import { ... } from "@ui-sdk/react/toast"` | 改从 `@ep133/ui/toast` 导入 |
| `apps/studio/src/components/beat/StepGrid.tsx` | `import { ... } from "@ui-sdk/react/popover"` + 原生 `<button>` 步进格 | Popover 改从 `@ep133/ui/popover`；步进操作与力度选择器用 `@ep133/ui` 组件 |
| `apps/studio/src/components/shell/RemoteMcpDrawer.tsx` | 第 178 行裸 `<input type="url">` | 替换为 `@ep133/ui/input` `<Input type="url" />` |
| `apps/studio/src/components/shell/SampleBankDrawer.tsx` | 第 327 行裸 `<input type="search">` | 替换为 `@ep133/ui/input` `<Input type="search" />` |
| `apps/studio/src/components/sounds/SampleLibrary.tsx` | 第 642 行裸 `<input type="file">` | 替换为 `@ep133/ui/file-input` `<FileInput />` |
| `apps/studio/src/components/sounds/SampleTab.tsx` | 第 205 行裸 `<input type="file">` | 替换为 `@ep133/ui/file-input` `<FileInput />` |
| `apps/studio/src/components/device/OfficialArchiveReviewCard.tsx` | 第 114 行裸 `<input type="file">` | 替换为 `@ep133/ui/file-input` `<FileInput />` |
| `apps/studio/src/components/shell/use-global-shortcuts.ts` | 手写 `window.addEventListener("keydown")` + `isEditableTarget` | 迁移至 `@ep133/ui/shortcuts` |
| `apps/studio/src/components/sounds/use-confirm-action.ts` | 手写计时器二次确认 | 危险硬件写入统一接入 `@ep133/ui/dialog` (`AlertDialog`)，保留轻确认模式时仅作视觉状态封装 |
| `apps/studio/src/components/beat/Ep133Unit.tsx` & `apps/site/src/components/HeroEp133Unit.tsx` | 两份平行 1,100 行真机组件 + 大量裸 `<button>` | 合并为 `@ep133/hardware` `<Ep133Unit />`，物理键帽统一使用 `<Ep133Keycap />` / `<Ep133Pad />` |

### 3.2 老式 CSS 文件清退与 Tailwind v4 迁移清单（2,640 行 → 极简入口）

| 原 CSS 文件 | 行数 | 处置方式 |
| :--- | :---: | :--- |
| `apps/studio/src/styles/ep133-panel.css` | 713 | **删除**：全部规则随 `@ep133/hardware` 重构转为 Tailwind v4 原子类 |
| `apps/site/src/styles/ep133.css` | 252 | **删除**：官网首页直接复用 `@ep133/hardware` |
| `apps/studio/src/styles/beat.css` | 326 | **删除**：迁移至 `StepGrid`、`PatternList`、`ScoreView` 等组件内 Tailwind 类 |
| `apps/studio/src/styles/song.css` | 301 | **删除**：迁移至 `SongArranger`、`SongExportPanel` 组件内 Tailwind 类 |
| `packages/hardware/src/ep133.css` | 853 | **拆解精简（目标 < 60 行或内联）**：布局、外壳、按钮全部转 Tailwind v4；仅保留极少量 SVG 段码阴影/遮罩等无法原子化的规则，删除 `@keyframes ko-svg-flash` 与 `@keyframes ko-led-pulse` |
| `apps/studio/src/styles/index.css` | 92 | **精简（< 45 行）**：仅保留 `@import "tailwindcss"`、`@import "@ep133/ui/tokens.css"`、点阵底纹与视口容器规则；移除重复 `@theme` 与 `@keyframes np-stripe` |
| `apps/site/src/app/globals.css` | 57 | **精简（< 30 行）**：移除重复 `@theme` 与 `.ep-grille` |

---

## 4. `motion/react` 动效体系规范

在 `packages/ui`、`packages/hardware`、`apps/studio` 与 `apps/site` 统一引入 `motion`，由 `@ep133/ui/motion` 导出全站统一物理曲线，严禁在各组件内手写零散 `@keyframes` 或不一致的 `duration`。

### 4.1 统一动效预设（`@ep133/ui/motion`）

```ts
// packages/ui/src/motion.ts 规划导出
export { AnimatePresence, MotionConfig, motion } from "motion/react";

export const SPRING_KEYCAP = {
  type: "spring" as const,
  stiffness: 680,
  damping: 32,
  mass: 0.6,
};

export const SPRING_INDICATOR = {
  type: "spring" as const,
  stiffness: 500,
  damping: 36,
};

export const SPRING_OVERLAY = {
  type: "spring" as const,
  stiffness: 420,
  damping: 34,
};

export const TACTILE_PRESS = {
  y: 1.5,
  scale: 0.985,
};
```

### 4.2 应用场景与性能红线

| 场景 | Motion 实现方式 | 性能约束 |
| :--- | :--- | :--- |
| **真机键帽与 Pad 按压** | `motion.button` + `whileTap={TACTILE_PRESS}` + `transition={SPRING_KEYCAP}`，键盘触发同步驱动 `animate` | 只变更 `transform`，零重排 |
| **Topbar / 工作台 Tab / SegmentedControl** | `motion.span layoutId="..."` + `transition={SPRING_INDICATOR}` | 同一分组下 `layoutId` 唯一，禁用跨视图误飞 |
| **Drawer / Popover / Tooltip / Dialog / Toast** | 配合 `@ui-sdk/react` 状态与 `AnimatePresence` 做轻快缩放/位移过渡 | 支持 `<MotionConfig reducedMotion="user">` |
| **NowPlayingBar 进行条纹** | 用 `motion.div` 替代原 CSS `@keyframes np-stripe`（`animate={{ backgroundPositionX: ["0px", "16px"] }}`） | 仅播放时运行，停播立即卸载动画 |
| **高频音频路径（60fps 红线）** | StepGrid 播放头高亮、Ep133Screen 4 色 VU 柱、SoundDesigner 波形/FFT Canvas | **禁止**对高频刷新的步进格或 VU 段挂 `motion` layout 动画；继续使用直接 Canvas 绘制或 SVG 属性更新 |
