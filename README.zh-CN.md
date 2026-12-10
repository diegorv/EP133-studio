<p align="center">
  <a href="https://ep133.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="./docs/assets/logo.svg" />
      <img alt="koko.133studio" src="./docs/assets/logo.svg" width="260" />
    </picture>
  </a>
</p>
<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-231f20?style=flat-square" /></a>
  <a href="https://ep133.app"><img alt="Online Preview" src="https://img.shields.io/badge/preview-ep133.app-f15a22?style=flat-square" /></a>
  <a href="README.md"><img alt="English" src="https://img.shields.io/badge/docs-English-5394b5?style=flat-square" /></a>
</p>

# koko.133studio

A desktop studio for your EP-133 K.O. II.

koko.133studio 是 Loosand 开发的 [EP-133 Studio](https://github.com/Loosand/EP133-studio) 的分支（fork）。

开源、纯网页主力（Web-First）的 Teenage Engineering EP-133 K.O. II 1:1 交互工作台、46.875 kHz 音色设计引擎与 Remote MCP 协同伴侣。

打开 Chrome 访问 **[ep133.app/studio](https://ep133.app/studio)** 即可**零安装开箱使用**（内置 222 个 CC0/MIT 授权采样、Web MIDI 直连真机与 OPFS 备份）；也可通过 Cloudflare Remote MCP 中继（`apps/mcp-relay`）接入 **Codex**、**Claude Code**、**Cursor**、**Antigravity** 或 **Windsurf**，让 AI Agent 用紧凑[文本音符记号](docs/zh-CN/NOTATION.md)写鼓点、调[多层音色](docs/zh-CN/SOUND_DESIGN.md)，并实时联动网页界面与实体真机。

完整硬件连接细节见 [DEVICE.md](docs/zh-CN/DEVICE.md)，架构演进设计见 [WEB_FIRST_ARCHITECTURE.md](docs/architecture/WEB_FIRST_ARCHITECTURE.md)。

<p align="center">
  <img src="./screenshots/zh-CN/overview.png" alt="koko.133studio 网页真机工作台：1:1 物理面板与多轨步进音序器" width="920">
</p>

## 快速开始（零安装）

1. **打开纯网页工作台**：在 Chrome / Edge / Arc 打开 [ep133.app/studio](https://ep133.app/studio)。无需真机即可用内置 222 个 CC0/MIT 音色编鼓试听；插上 USB-C 即可直连 EP-133 读写槽位。
2. **开启 Remote MCP 中继**：点击顶栏右上角 **MCP** 按钮 → 点击 **「开启中继」**，复制生成的高熵接入地址（`https://mcp.ep133.app/mcp/<Token>`）。Agent 执行期间保持标签页打开即可。
3. **接入你的 AI Agent**：

   - **Codex CLI**：
     ```bash
     codex mcp add ep133-studio --url "https://mcp.ep133.app/mcp/<你的会话Token>"
     ```
   - **Claude Code**：
     ```bash
     claude mcp add --transport http ep133-studio "https://mcp.ep133.app/mcp/<你的会话Token>"
     ```
   - **Cursor / Antigravity / Windsurf (`mcpServers` JSON)**：
     ```json
     {
       "mcpServers": {
         "ep133-studio": {
           "type": "http",
           "url": "https://mcp.ep133.app/mcp/<你的会话Token>"
         }
       }
     }
     ```

## 工作台视图

界面与实体机实时双向映射——Agent 与软件发声亮信号橙（`#f15a22`），实体拍垫回传亮青蓝（`#5394b5`）。顶栏支持一键切换 **新手模式**（5 节可试听实战课 + Super Segment 屏幕图鉴）与 **专业模式**（零噪音极简桌面），完整界面说明见[工作台导览](docs/zh-CN/GUIDE.md)。

<p align="center">
  <img src="./screenshots/zh-CN/guide-atlas.png" alt="互动新手实战课与 Super Segment 屏幕图标图鉴" width="920">
</p>

<p align="center">
  <img src="./screenshots/zh-CN/sounds.png" alt="打击垫映射、46.875 kHz 多层合成器与音色变异融合" width="920">
</p>

<p align="center">
  <img src="./screenshots/zh-CN/song.png" alt="Song 多轨时间线编曲与 MIDI / MusicXML 导出" width="920">
</p>

## 记谱与协议

采用紧凑文本音符记号（一字符代表一个 16 分音符，`|` 分隔小节），任何拍数或语法问题会精准定位行列反馈给 Agent 自我修正（完整规范见 [NOTATION.md](docs/zh-CN/NOTATION.md)）：

```text
@bpm 93
@swing 68

kick:  X.......|..o.X...|X.......|....x...
snare: ....X...|....X..o|....X...|....X...
hat:   x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.xX
```

## 项目结构

| 模块 | 说明 |
|------|------|
| **[apps/studio](apps/studio)** | 纯浏览器 React 19 + TypeScript + Tailwind v4 真机工作台（`koii-wasm`、222 CC0/MIT 采样库、Web MIDI、Remote MCP 桥接） |
| **[apps/mcp-relay](apps/mcp-relay)** | Cloudflare Workers + Durable Objects 极薄 Remote MCP 中继，经 WebSocket 将外部 Agent 工具调用实时转发给网页端 |
| **[apps/site](apps/site)** | Next.js 项目官网与 `/studio` 统一生产构建承接入口（[ep133.app](https://ep133.app)） |
| **[packages](packages)** | 共享前端工作区包（`core`、`hardware`、`ui`） |
| **[crates](crates)** | Rust 核心库：记谱引擎和音序器、46.875 kHz 合成与采样编辑、Sans-IO USB SysEx 协议/WAV 及 WASM 绑定 |

## 本地开发与测试

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint:studio
pnpm test:mcp-relay
pnpm test:studio
pnpm --filter @ep133/site build
cargo test --workspace --locked
```

## 开源协议与致谢

完全免费、开源、用于学习与创意实验，基于 [MIT License](LICENSE) 发布。本项目基于上游开源仓库 [benjaminr/mcp-koii](https://github.com/benjaminr/mcp-koii) 演进，USB SysEx 传输协议参考 [kmorrill/ep-series-sysex](https://github.com/kmorrill/ep-series-sysex)（详见 [THIRD_PARTY_NOTICES.md](docs/zh-CN/THIRD_PARTY_NOTICES.md)）。

与 Teenage Engineering AB 无任何隶属、合作或官方背书关系。通过 USB SysEx 写入自定义样本前会自动强制执行全机备份与校验和核对；使用期间请关闭官方 EP Sample Tool。
