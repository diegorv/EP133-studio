# koko.133studio Web-First（纯浏览器主力版）技术架构文档

> **上游文档。** 本文为 Loosand 的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 撰写，在此作为其设计记录保留。它描述的是上游项目的规划，而非本 fork 的规划；文中提到的部分路径和链接（如 `apps/site` 与 Vercel 部署工作流）在本仓库中已不存在。

- 文档日期：2026-11-30
- 适用仓库：[Loosand / EP133-studio](https://github.com/Loosand/EP133-studio)
- 演进说明：本文在前期的双壳设计基础上，将**纯网页版（`/studio`）确定为唯一的官方交付目标**；外部 Agent（Codex / Claude Code / Cursor）接入改由轻量级 **Cloudflare Workers + Durable Objects Remote MCP 中继（`apps/mcp-relay`）** 经 WebSocket 直连浏览器工作台承接。随着正式域名上线与 Remote MCP 验证通过，旧本地 Rust 后端 `apps/server/` 及前端双模式入口已正式退役。

---

## 1. 背景与三阶段产品定位

koko.133studio 面向 Teenage Engineering EP-133 K.O. II（及同协议 EP-1320 / EP-40 家族），基于 **MIT 开源许可**发布（与官方无隶属关系），从零基础入门学习、硬件协同体验与纯浏览器工程化角度出发，按以下三阶段演进：

1. **阶段一（基础功能：完整的纯浏览器设备伴侣与无硬件工作台）**
   - 无硬件开箱使用：内置 222 个 CC0-1.0 / MIT 授权采样与 5 套 48-Pad 套件，支持浏览器内直接编鼓、试听、M/S 混音与 MIDI / MusicXML 导出。
   - 真机硬件协同：通过 Chrome Web MIDI API 浏览 999 采样槽位、从本地音频或浏览器标签页 / 麦克风采样录制为 46,875 Hz 16-bit WAV、拖拽分配到 Pad、整机/单项目备份与**恢复**（含 `.pak` / `.ppak` 兼容）。
2. **阶段二（核心体验：交互式教学与 AI 助手）**
   - 将系统化教程直接嵌进 1:1 交互式硬件工作台：实机按键/选组/选 Pad 双向同步、步骤自动校验、内置网页端 AI 教练（BYOK）直接调用工具集协助排拍、配通道与解释乐理（定位为交互式教练与设备助手，而非「AI 一键代写歌曲」）。
3. **阶段三（轻量分享，不背重运维与版权包袱）**
   - 先把前两阶段做实、完成功能验收；远期如有分享需求，优先采用**零后端 URL Hash 曲谱分享**（纯文本记谱编码进 `#hash`，不含音频和出厂采样），不在早期搭建托管音频的社区与账号系统，规避 TE 出厂样本再分发版权风险。

---

## 2. 代码库现状盘点与核心架构选型

### 2.1 当前代码模块与演进状态

| 模块路径 | 当前职责与已落地实现 | 演进去向 |
| :--- | :--- | :--- |
| `crates/koii-notation` | 记谱解析、展开、Score 生成、MIDI / MusicXML 导出 | 零 OS 依赖，已全量编入 WASM |
| `crates/koii-studio` | `synth/`（7 引擎合成 + FFT 分析 + 重采样）、`kit`、`variation`、`design` 与 `library`；已完成 `fs` feature 门控 | 纯计算与内存曲库已全量编入 WASM |
| `crates/koii-device` | EP-133 私有 SysEx 协议、WAV 编解码、增量备份；已完成 `native` feature 门控与 Sans-IO `protocol.rs` / `wav.rs` 拆分 | `protocol.rs` 与 `wav.rs` 已编入 WASM 并供纯浏览器端驱动 |
| `crates/koii-wasm` | 负责导出记谱、合成、协议状态机与 WAV 编码至 Web Worker；已通过 CI 自动化编译（产出 `koii_wasm_bg.wasm`，约 3.14 MB / gzip 1.00 MB） | 随 `apps/studio` 浏览器构建同步更新，重点控制包体与 Worker 初始化开销 |
| `apps/studio` | React 19 + TS + Tailwind v4 + Zustand v5 四视图全视口工作台；已抽象 `StudioTransport`，内置 `BrowserSynth`、`public/samples/cc0/`（222 采样 / 5 套件）与 `RemoteMcpDrawer` WebSocket 桥接 | **唯一前端工作台与官方交付主体**；统一承接网页人工操作、内置 AI 教练与 Remote MCP 外部 Agent 指令 |
| `apps/mcp-relay` | Cloudflare Workers + Durable Objects（SQLite + WebSocket Hibernation）极薄 Remote MCP 中继，对外暴露 Streamable HTTP `/mcp/:token`，通过 `/ws/:token` 转发 35 个工作台与硬件工具调用 | **外部 Agent 官方接入中继**；零本地安装，实时联动网页 UI 与 USB EP-133 |
| `packages/*` | `@ep133/core`、`@ep133/hardware`、`@ep133/ui` 与 `storybook` 组件工作区 | 统一官网、工作台与教程的共享 UI / 硬件面板基础 |
| `apps/site` | Next.js 16 官网；已清除旧的独立 `/studio` 副本，`/studio` 在构建同步后通过 `next.config.ts` 重写至 `apps/site/public/studio/index.html` | 保持官网、文档与教程入口定位，与工作台静态构建产物聚合发布 |
| `apps/server` | 原本地单二进制后端（Axum HTTP/SSE、`midir` 调度、stdio MCP 工具） | **已退役删除**（连同 `tests/backend-contract.test.mjs`、`browser-main.tsx` 及 Vite `/api` 代理一并清除） |

### 2.2 为什么用 Rust Core → WASM 而不是全量纯 TS 重写？

对比「纯 TypeScript 重写全部约 9,000 行 Rust Core」、「仅 DSP 用 WASM、协议另写 TS」与「Rust Core 编译 WASM + 唯一 TS 前端」三种方案：

1. **单一事实源，避免二进制协议与 DSP 双端分叉**：7 种合成引擎、FFT 频谱分析、`46,875 Hz` 重采样、7-bit SysEx 打包、CRC-32 校验与 `.pak` 编解码均为强字节序/强数值计算逻辑。把核心计算留在 Rust，可避免浏览器端与本地 MCP 工具各自维护一套解析器而产生行为不一致。
2. **WASM 在 Worker 后台执行，不影响首屏交互**：当前实际编译出的 `koii_wasm_bg.wasm` 为 `3.14 MB`（gzip 后 `1.00 MB`），运行在 Web Worker 线程内，配合 `BrowserSynth` 的 Web Audio 采样回放，UI 主线程不承担重度 DSP 与解析阻塞。
3. **浏览器仅保留极薄 Web 宿主适配层**：Web MIDI 收发、硬件时间戳预调度、OPFS 128 MB 增量缓存与标签页/麦克风 `AudioWorklet` 采样属于纯 I/O 胶水，用 TypeScript 编写更直接，核心算力和协议状态机全部留在 WASM Worker。
4. **保持边界清晰但不背桌面维护成本**：通过 `StudioTransport` 把传输与计算拆开后，项目在当前阶段只需维护纯网页在线版本即可；若未来确有系统级内录或独立桌面发行需求，仍可在不改动核心逻辑的前提下外接本地运行壳。

---

## 3. 纯网页能力边界与浏览器宿主策略

| 能力 | 浏览器实现方式 | 硬约束与兜底策略 |
| :--- | :--- | :--- |
| **无硬件开箱编鼓与套件试听** | `public/samples/cc0/` 存放 222 个 CC0-1.0 / MIT 采样（共 `3.71 MB`）与 5 套 48-Pad 预设；`BrowserSynth` 按 `BASE_URL` 懒加载 `catalog.json` 并按套件预热解码，支持 Pad 音高映射、OpenHat 互斥消音（Choke）与程序合成兜底 | 采样按当前选中套件及 Pad 按需加载，避免首屏一次性拉取全部音频；离线或请求失败时自动回退至程序波形合成 |
| **999 槽位管理 / 上传 / 删改 / 分配 Pad** | `navigator.requestMIDIAccess({ sysex: true })` + `koii-device::protocol` Sans-IO 状态机 | 不兼容 Safari（界面顶部显式提示切换 Chrome / Edge / Arc）；同源标签页用 Web Locks 独占设备会话，`BroadcastChannel` 通知占用状态。提示用户关闭 TE 官方 Sample Tool 等其他设备客户端 |
| **浏览器数据持久化与防丢（设备备份 + 创作状态）** | 设备端：浏览器 **OPFS** 存储 128 MB 增量槽位缓存与项目快照，**File System Access API** 导出/读取本地 `.pak`/`.ppak` 文件。<br>创作端：Pattern、Kit 切换与自定义 Pad 音色映射暂存于 `localStorage` | 浏览器清除站点数据会清空 OPFS 与 `localStorage`。M4 将补齐**「工作区一键导出/导入」**（含 Pattern 文本与 Pad 映射配置），并在备份前提示用户下载本地存档 |
| **本地音频 & 电脑声音采样成 WAV** | 本地拖拽音频解码 + 麦克风/USB 音频接口录制 + `getDisplayMedia({ audio: true })` 内录浏览器标签页音频 → `AudioWorklet` / `koii-device::wav` 重采样为 46,875 Hz 16-bit PCM | macOS 下浏览器无法静默捕获任意桌面非浏览器 App 的系统混音，界面说明引导「使用标签页音频内录（YouTube / B 站 / BeepBox）或音频线/USB Audio 回采」 |
| **低抖动 MIDI 编曲播放** | Worker 生成音符批次，页面持有 MIDI 端口并在主时钟上调用 `MIDIOutput.send(bytes, timestamp)`，配合 80 ms 预调度队列与急停清理 | 需分别实测前台、后台切换及急停后是否有残留音符，页面冻结时按暂停与恢复处理 |
| **网页内置 AI 教练 / 编排** | 前端 BYOK 直连模型 + Tool Calling，工具语义与现有 MCP 工具集同构 | 无需自建云端中继，零服务器状态维护成本 |
| **外部 Agent 接管（Codex / Claude Code / Cursor）** | 通过 Cloudflare Workers + Durable Objects（`apps/mcp-relay`）暴露 Streamable HTTP Remote MCP（`/mcp/:token`），经 WebSocket（`/ws/:token`）转发工具调用至已打开的浏览器 `BrowserStudioTransport`，实时驱动 UI 与 USB 真机 | 零本地二进制安装；节拍时钟与合成留在浏览器本地，无云端抖动。要求保持 Chrome 标签页开启；支持一键重置高熵 Token 及「允许写入真机硬件」安全开关 |

---

## 4. 目标架构与核心接口设计

```mermaid
flowchart TD
  subgraph AGENT["外部 Agent 客户端"]
    CODEX["Codex / Claude Code / Cursor"]
  end

  subgraph RELAY["Cloudflare 极薄中继 apps/mcp-relay"]
    CFW["Worker 路由 (/mcp/:token · /ws/:token)"]
    DO["Durable Object (McpRelayRoom · WebSocket Hibernation)"]
    CFW --> DO
  end

  subgraph UI["唯一前端工作台 apps/studio (React 19 + TS)"]
    VIEWS["Beat / Song / Sounds / Device / RemoteMcpDrawer"]
    STORE["Zustand Stores (studio / editor / sample-bank / remote-mcp)"]
    PORT["StudioTransport 契约接口"]
    VIEWS --> STORE --> PORT
  end

  subgraph WEB["纯网页运行时 BrowserTransport (唯一官方交付端)"]
    WORKER["Web Worker + koii-wasm"]
    SYNTH["BrowserSynth + 222 CC0/MIT 采样库"]
    WEBMIDI["Web MIDI API + 80ms Lookahead 调度"]
    STORAGE_WEB["OPFS 缓存 + localStorage + 工作区/.pak 导入导出"]
    CAPTURE["AudioCapture (麦克风 / 标签页内录 / 文件拖入)"]
    PORT -- "唯一运行入口 (main.tsx)" --> WORKER
    PORT --> SYNTH
    WORKER <--> WEBMIDI
    WORKER --> STORAGE_WEB
    WORKER --> CAPTURE
  end

  subgraph CORE["共享 Rust Core (~9,000 LOC)"]
    N["koii-notation"]
    S["koii-studio (--no-default-features: 纯计算 + 内存曲库)"]
    D["koii-device::protocol & wav (--no-default-features: Sans-IO + WAV)"]
  end

  CODEX -- "Streamable HTTP (POST /mcp/:token)" --> CFW
  DO <-- "WSS (mcp_call / mcp_result)" --> STORE
  WORKER --> N & S & D
```

### 4.1 Rust Core 跨端隔离规则

1. **`koii-notation`**：保持零 OS 依赖，无条件通过 `cargo check --target wasm32-unknown-unknown`。
2. **`koii-studio`**：
   - 保持 `default = ["fs"]`、`fs = ["dep:chrono", "dep:getrandom", "dep:tempfile"]`。
   - `design_store`、`json_file`、`source_index` 与 `Library` 的文件系统打开/加锁持久化方法以 `#[cfg(feature = "fs")]` 门控。
   - `design`、`kit`、`synth`（全部 7 引擎 DSP + FFT + 分析）、`variation`、`LibraryData` 保持无条件编译；宿主负责提供保存时间、曲库持久化与随机种子。
3. **`koii-device`**：
   - 保持 `default = ["native"]`、`native = ["dep:chrono", "dep:midir", "dep:tempfile"]`。
   - 将与 OS / `midir` / `std::fs` / `Instant` 无关的 EP-133 协议常量、7-bit `pack7`/`unpack7`、请求帧构建、响应解码、校验逻辑及 `Sound` / `Node` 类型下沉到 `crates/koii-device/src/protocol.rs`。
   - `wav.rs` 与 `protocol.rs` 在 `wasm32-unknown-unknown` 下编译，由浏览器宿主驱动时钟与 I/O。

### 4.2 前端传输契约：`StudioTransport`

[apps/studio/src/api/transport.ts](file:///Volumes/ssd/EP133-studio/apps/studio/src/api/transport.ts) 抽象所有命令、状态与二进制读写边界，UI 组件与 Zustand Store 禁止直接硬编码 `fetch("/api/...")`：

```ts
export interface StudioTransport {
  readonly mode: "http" | "browser";
  command<K extends CommandName>(
    name: K,
    body?: CommandMap[K]["req"],
  ): Promise<CommandMap[K]["res"]>;
  getState(): Promise<FullState>;
  listenEvents(
    onEvent: (event: StudioEvent) => void,
    onStatus: (online: boolean) => void,
  ): () => void;
  exportScore(format: ScoreFormat, what: string): Promise<BinaryAsset>;
  fetchSampleWav(slot: number, options?: SampleReadOptions): Promise<BinaryAsset>;
}
```

- **纯网页运行（`BrowserStudioTransport`）**：在 `main.tsx` 直接注入作为唯一运行时，通过 `postMessage` 与 Web Worker 内的 `koii-wasm` 通信，把设备目录、OPFS 缓存、Web MIDI 播放进度与硬件 Pad 通知统一映射为相同的 `CommandMap` 与 `StudioEvent` 事件流；所有音频试听与 222 个 CC0 采样回放由主线程 Web Audio `BrowserSynth` 承担。
- **测试 Stub 边界（`http-transport.ts`）**：旧后端 `apps/server/` 已删除；仅保留 75 行 `http-transport.ts` 供既有的 `fetch("/api/...")` 单元测试桩使用，后续可随测试迁至 `setStudioTransport` mock 后移除。

---

## 5. 构建发布架构与纯网页性能预算

### 5.1 构建与部署流水线（GitHub Actions → Vercel Prebuilt）

线上主域名（`ep133-studio.vercel.app`）需在同一域名下同时提供 Next.js 官网（`/`）与纯浏览器工作台（`/studio`）。因为 Vercel 默认 Node 构建镜像不包含 Rust 工具链（`cargo`、`wasm32-unknown-unknown`、`wasm-bindgen-cli 0.2.130`），若直接依赖 Vercel 原生 Git 构建，会因缺失 `apps/site/public/studio/index.html` 而回退到开发提示页。

当前采用 **CI 预编译 + Prebuilt 发布**链路：

1. **屏蔽 Vercel 原生 Git 构建**：[apps/site/vercel.json](file:///Volumes/ssd/EP133-studio/apps/site/vercel.json) 配置 `"git": { "deploymentEnabled": false }`，避免 Vercel 默认构建机覆盖完整产物。
2. **GitHub Actions 统一编排**：[.github/workflows/deploy-web.yml](file:///Volumes/ssd/EP133-studio/.github/workflows/deploy-web.yml) 在 `push main`（发布 Production）、`push feat/**` 与 PR（发布 Preview）时执行：
   - 安装 Node 22 / pnpm 10、Rust `wasm32-unknown-unknown` 及 `wasm-bindgen-cli 0.2.130`（均配置构建缓存）；
   - 执行 [sync-studio.mjs](file:///Volumes/ssd/EP133-studio/apps/site/scripts/sync-studio.mjs)，以 `STUDIO_BASE=/studio/` 编译 `koii-wasm` 与 `apps/studio` 浏览器包，同步进 `apps/site/public/studio/`；
   - 通过 `vercel pull` → `vercel build` → `vercel deploy --prebuilt` 发布一体化产物。

### 5.2 纯网页包体指标与首屏性能预算

依据最新 GitHub Actions（`build:browser`）实测构建输出：

| 产物类别 | 当前实测体积 | 加载策略与约束 |
| :--- | :--- | :--- |
| `koii_wasm_bg.wasm` | `3.14 MB`（gzip `1.00 MB`） | 仅在 Web Worker 内异步拉取与初始化，禁止阻塞页面首屏渲染 |
| 主应用 JS（`index.js`） | `1.14 MB`（gzip `366 KB`） | 当前已触发 Vite `> 500 kB` 提示；M4 需按视图（`Song` / `Sounds` / `Device`）及大型面板拆出动态 `import()` |
| CSS（`index.css`） | `101.5 kB`（gzip `19.6 kB`） | 单文件同步加载，控制 Tailwind 产物无冗余 |
| CC0/MIT 采样库（`public/samples/cc0/`） | 222 个 MP3 共 `3.71 MB` | 首屏仅拉取 `catalog.json` 并按当前 Kit 预加载所用 Pad 音色，其余音色仅在试听或切换套件时按需获取 |

### 5.3 Remote MCP 云端中继部署与端到端实测基线

- **线上 Worker 地址**：`https://ep133-mcp-relay.loosandzzz.workers.dev`（`23.44 KiB` / gzip `6.50 KiB`，Durable Object `RELAY_ROOM / McpRelayRoom`，开启 WebSocket Hibernation 与 Workers Logs/Traces）。
- **已验证实测链路**：
  1. **协议与离线保护**：`/health` 返回 `35` 个工具，`initialize` 协商协议版本 `2025-03-26`；浏览器未连接时调用工具返回明确的 `isError: true` 离线引导。
  2. **Vercel Preview 真实浏览器联动**：在 Chrome 打开带 SSO 的 Preview `/studio` 并启用右上角「MCP」中继后，外部 Streamable HTTP 连续调用 `status` → `save_pattern` → `list_sample_bank` → `select_kit("electronic-808")` → `play`，实时写入步进音序器、切换 222 采样库套组并触发本地 Web Audio 音频播放，全程无云端时钟抖动。

---

## 6. 分阶段实施路线图与验收门禁（M1–M4）

| 里程碑 | 状态 | 核心工作内容 | Go / No-Go 验收标准 |
| :--- | :---: | :--- | :--- |
| **M1：核心解耦与边界固化** | 已完成 | 1. 验证 Chrome Web MIDI SysEx 权限、握手与目录分页<br>2. 拆出 Sans-IO 协议层与无 `fs` 依赖的 Rust Core<br>3. 通过 `StudioTransport` 统一前端命令、事件和二进制读取 | `cargo test --workspace --locked` 与三 crate 的 `wasm32` 检查通过；`pnpm typecheck`、`pnpm test:studio` 通过 |
| **M2：WASM 封装与 Web MIDI SysEx 验证** | 已完成 | 1. 建立 `crates/koii-wasm` 并通过 `wasm-bindgen` 导出能力<br>2. 在独立 Web MIDI 页跑通目录读取、空槽上传、CRC-32 回读与 Lookahead 播放 | 桌面端 Chrome + EP-133 实机通过连续 10/10 次空槽上传回读校验 |
| **M3：纯网页四视图工作台与 CI/CD 验证** | 已完成 | 1. 四视图全面接入 `BrowserStudioTransport`，淘汰 `apps/site` 旧 `/studio` 副本<br>2. 接入 222 个 CC0/MIT 采样库、`BrowserSynth`、三区侧栏与全视口 DAW 布局<br>3. 建立 GitHub Actions → Vercel Prebuilt 自动构建发布链路，并在 Preview 环境验证 `/studio` 与 `catalog.json` | Preview `/studio` 返回完整 WASM 工作台与 222 采样目录；`pnpm lint:studio` 与核心视图单测全数通过 |
| **M4：生产上线、Remote MCP 验证与退役收尾** | 进行中 | **已验证完成**：<br>1. `apps/mcp-relay` 已部署至 Cloudflare Workers，并在 Vercel Preview Chrome 标签页完成 `status` / `save_pattern` / `select_kit` / `play` 端到端实时联动验证<br>2. 官网（`apps/site`）接入指引与双语 README 已统一切换至纯网页 + Remote MCP 口径<br>3. 已将 `feat/web-first-studio`（`cef257a`）合入 `main` 并发布生产环境，`https://ep133-studio.vercel.app`、`/studio` 与 `catalog.json` 匿名访问均返回 `HTTP/2 200`<br>4. 已正式退役 `apps/server/`、`tests/backend-contract.test.mjs`、`browser-main.tsx` 及 Vite 双模式构建分支<br>**待收尾项**：<br>5. 补充**工作区配置（Pattern + Pad 映射）一键导出/导入**，并拆分 `apps/studio` 路由代码消除 `> 500 kB` chunk 告警 | 主域名 `/studio` 开箱可用、支持匿名公开访问（已达标）；旧后端代码平滑退役且无功能回退（已达标）；工作区备份导入导出可完整还原曲谱与音色映射；生产构建无超标主包体 |

> [!NOTE]
> **上层新功能独立演进**（与第一层核心工作台保持解耦）：
> - **交互式教学与模拟器演示引擎**：见 [INTERACTIVE_TUTORIAL_DESIGN.md](./INTERACTIVE_TUTORIAL_DESIGN.md)（按 T1–T4 独立演进）。
> - **网页端 AI 协同副驾驶（BYOK）**：与教学层分离，后续独立推进。
> - **纯前端 `#hash` 曲谱分享**：按需单独排期。
