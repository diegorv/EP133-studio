export type Locale = "zh-CN" | "en";

export const OFFICIAL_EP133_URL = "https://teenage.engineering/products/ep-133";

export type StudioViewId = "beat" | "song" | "sounds" | "guide";

export interface SiteCopy {
  nav: {
    studio: string;
    capabilities: string;
    mcp: string;
    launch: string;
    github: string;
  };
  hero: {
    title: string;
    subtitle: string;
    ctaPrimary: string;
    ctaSecondary: string;
    hint: string;
  };
  showcase: {
    title: string;
    subtitle: string;
    cta: string;
    tabs: ReadonlyArray<{
      id: StudioViewId;
      label: string;
      caption: string;
      src: string;
      alt: string;
    }>;
  };
  capabilities: {
    title: string;
    items: ReadonlyArray<{
      id: "hardware" | "export" | "agent";
      title: string;
      body: string;
    }>;
  };
  setup: {
    title: string;
    subtitle: string;
    copied: string;
    copy: string;
    clients: ReadonlyArray<{
      id: string;
      label: string;
      code: string;
    }>;
  };
  footer: {
    note: string;
    studioLink: string;
    githubLink: string;
    officialLink: string;
  };
}

export const SITE_COPY: Record<Locale, SiteCopy> = {
  "zh-CN": {
    nav: {
      studio: "工作台",
      capabilities: "核心能力",
      mcp: "MCP 接入",
      launch: "进入 Studio",
      github: "GitHub",
    },
    hero: {
      title: "浏览器里的 EP-133 工作站",
      subtitle: "零安装 1:1 可弹奏采样器，直连真机与 AI Agent。",
      ctaPrimary: "进入 Studio",
      ctaSecondary: "接入 AI Agent",
      hint: "点击打击垫试听 · 拖动旋钮调 BPM / Swing",
    },
    showcase: {
      title: "一套工作台，覆盖完整创作流",
      subtitle: "45px 极简顶栏，切换步进编曲、多轨时间线、46.875 kHz 合成与屏幕图鉴。",
      cta: "打开完整 Studio",
      tabs: [
        {
          id: "beat",
          label: "Beat 编曲",
          caption: "1:1 真机面板与多轨步进音序器实时联动，支持键盘打鼓与即时试听。",
          src: "/screenshots/zh-CN/overview.png",
          alt: "koko.133studio Beat 编曲工作台界面",
        },
        {
          id: "song",
          label: "Song 编排",
          caption: "纵向叠加声部、横向排列段落，支持一键导出标准 MIDI 与 MusicXML。",
          src: "/screenshots/zh-CN/song.png",
          alt: "koko.133studio Song 编排时间线界面",
        },
        {
          id: "sounds",
          label: "Sound 音色",
          caption: "46.875 kHz 多层合成器、瞬态自动切片与 12 打击垫音色映射。",
          src: "/screenshots/zh-CN/sounds.png",
          alt: "koko.133studio Sound 音色设计界面",
        },
        {
          id: "guide",
          label: "Guide 图鉴",
          caption: "内置 5 节互动实战课与官方 Super Segment 66 图标点亮速查。",
          src: "/screenshots/zh-CN/guide-atlas.png",
          alt: "koko.133studio 互动教程与屏幕图鉴界面",
        },
      ],
    },
    capabilities: {
      title: "为真机玩家、开发者与 AI 准备",
      items: [
        {
          id: "hardware",
          title: "USB-C 真机双向同步",
          body: "通过 Chrome Web MIDI 即插即连 EP-133，写入采样前自动全机备份校验。",
        },
        {
          id: "export",
          title: "零安装引擎与无损导出",
          body: "内置 222 个 CC0 采样与 WebAudio 合成，直接导出无缝循环 .WAV 与 .MID。",
        },
        {
          id: "agent",
          title: "AI Agent 实时编曲",
          body: "通过 Remote MCP 用简洁记号写鼓点与音色，在小节边界无感热切换。",
        },
      ],
    },
    setup: {
      title: "一行命令接入 AI Agent",
      subtitle: "打开 Studio 顶栏 MCP 开启中继，复制你的会话地址即可联动网页与真机。",
      copied: "已复制",
      copy: "复制",
      clients: [
        {
          id: "codex",
          label: "Codex CLI",
          code: `codex mcp add ep133-studio --url "https://mcp.ep133.app/mcp/<你的会话Token>"`,
        },
        {
          id: "claude-code",
          label: "Claude Code",
          code: `claude mcp add --transport http ep133-studio "https://mcp.ep133.app/mcp/<你的会话Token>"`,
        },
        {
          id: "mcp-json",
          label: "Cursor / JSON",
          code: `{
  "mcpServers": {
    "ep133-studio": {
      "type": "http",
      "url": "https://mcp.ep133.app/mcp/<你的会话Token>"
    }
  }
}`,
        },
      ],
    },
    footer: {
      note: "MIT 开源项目 · 非 Teenage Engineering 官方产品",
      studioLink: "进入 Studio",
      githubLink: "GitHub",
      officialLink: "Teenage Engineering 原厂 EP-133",
    },
  },
  en: {
    nav: {
      studio: "Studio",
      capabilities: "Features",
      mcp: "MCP",
      launch: "Launch Studio",
      github: "GitHub",
    },
    hero: {
      title: "koko.133studio, right in your browser",
      subtitle: "Zero-install 1:1 playable sampler, USB-C hardware sync, and Remote MCP for AI Agents.",
      ctaPrimary: "Launch Studio",
      ctaSecondary: "Connect Agent",
      hint: "Tap pads to play · Drag knobs for BPM & Swing",
    },
    showcase: {
      title: "One clean workspace for the entire flow",
      subtitle: "Switch between step sequencing, song arrangement, 46.875 kHz sound design, and the screen atlas.",
      cta: "Open Full Studio",
      tabs: [
        {
          id: "beat",
          label: "Beat",
          caption: "1:1 hardware surface synchronized live with the multi-track step sequencer.",
          src: "/screenshots/en/overview.png",
          alt: "koko.133studio Beat workbench interface",
        },
        {
          id: "song",
          label: "Song",
          caption: "Stack patterns across vertical sections and export standard MIDI or MusicXML.",
          src: "/screenshots/en/song.png",
          alt: "koko.133studio Song arranger interface",
        },
        {
          id: "sounds",
          label: "Sound",
          caption: "46.875 kHz multi-layer synth, transient auto-chop, and 12-pad kit mapping.",
          src: "/screenshots/en/sounds.png",
          alt: "koko.133studio Sound Designer interface",
        },
        {
          id: "guide",
          label: "Guide",
          caption: "5 playable beginner lessons paired with the interactive 66-icon Super Segment atlas.",
          src: "/screenshots/en/guide-atlas.png",
          alt: "koko.133studio interactive lessons and screen atlas",
        },
      ],
    },
    capabilities: {
      title: "Built for hardware players, devs, and agents",
      items: [
        {
          id: "hardware",
          title: "Bidirectional USB-C Sync",
          body: "Plug in your EP-133 via Chrome Web MIDI with automatic checksum-guarded backups.",
        },
        {
          id: "export",
          title: "Zero-Install Audio & Export",
          body: "222 built-in CC0 samples and WebAudio synthesis, exporting seamless .WAV loops and .MID.",
        },
        {
          id: "agent",
          title: "Live AI Agent Control",
          body: "Drive beats and sound design over Remote MCP with glitch-free bar-boundary switching.",
        },
      ],
    },
    setup: {
      title: "Connect your AI Agent in one line",
      subtitle: "Open MCP in the Studio top bar, start the relay, and paste your session URL below.",
      copied: "Copied",
      copy: "Copy",
      clients: [
        {
          id: "codex",
          label: "Codex CLI",
          code: `codex mcp add ep133-studio --url "https://mcp.ep133.app/mcp/<YOUR_SESSION_TOKEN>"`,
        },
        {
          id: "claude-code",
          label: "Claude Code",
          code: `claude mcp add --transport http ep133-studio "https://mcp.ep133.app/mcp/<YOUR_SESSION_TOKEN>"`,
        },
        {
          id: "mcp-json",
          label: "Cursor / JSON",
          code: `{
  "mcpServers": {
    "ep133-studio": {
      "type": "http",
      "url": "https://mcp.ep133.app/mcp/<YOUR_SESSION_TOKEN>"
    }
  }
}`,
        },
      ],
    },
    footer: {
      note: "MIT Open Source · Not affiliated with Teenage Engineering AB",
      studioLink: "Studio",
      githubLink: "GitHub",
      officialLink: "Teenage Engineering EP-133",
    },
  },
};
