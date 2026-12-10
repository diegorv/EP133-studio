import { Card } from "@ep133/ui";
import type { Meta, StoryObj } from "@storybook/react-vite";

interface Swatch {
  token: string;
  cssVar: string;
  hex: string;
  swatchClass: string;
  usage: string;
}

const TOKEN_GROUPS: { title: string; subtitle: string; items: Swatch[] }[] = [
  {
    title: "Workbench Ground & Paper",
    subtitle: "Multi-layered warm archival surfaces behind panels and cards.",
    items: [
      {
        token: "ground",
        cssVar: "--color-ground",
        hex: "#E6E3DC",
        swatchClass: "bg-ground",
        usage: "Workbench canvas",
      },
      {
        token: "paper",
        cssVar: "--color-paper",
        hex: "#F8F7F3",
        swatchClass: "bg-paper",
        usage: "Primary card surface",
      },
      {
        token: "paper-2",
        cssVar: "--color-paper-2",
        hex: "#ECEBE5",
        swatchClass: "bg-paper-2",
        usage: "Subtle inset & wells",
      },
      {
        token: "paper-3",
        cssVar: "--color-paper-3",
        hex: "#D9D7CF",
        swatchClass: "bg-paper-3",
        usage: "Borders & scrollbar thumb",
      },
    ],
  },
  {
    title: "Hardware Chassis & Ink",
    subtitle: "Industrial greys, matte keycaps, and high-contrast ink tokens.",
    items: [
      {
        token: "te-chassis",
        cssVar: "--color-te-chassis",
        hex: "#E4E3DF",
        swatchClass: "bg-te-chassis",
        usage: "Toolbar & strip chassis",
      },
      {
        token: "te-deck",
        cssVar: "--color-te-deck",
        hex: "#A8AAA9",
        swatchClass: "bg-te-deck",
        usage: "Hardware lower deck",
      },
      {
        token: "te-plate",
        cssVar: "--color-te-plate",
        hex: "#F1F2F2",
        swatchClass: "bg-te-plate",
        usage: "Upper anodized plate",
      },
      {
        token: "te-line-soft",
        cssVar: "--color-te-line-soft",
        hex: "#D1D3D4",
        swatchClass: "bg-te-line-soft",
        usage: "Panel hairline rules",
      },
      {
        token: "te-grey",
        cssVar: "--color-te-grey",
        hex: "#989FA5",
        swatchClass: "bg-te-grey",
        usage: "Secondary keycap",
      },
      {
        token: "te-grey-dark",
        cssVar: "--color-te-grey-dark",
        hex: "#818E95",
        swatchClass: "bg-te-grey-dark",
        usage: "Recessed metal accent",
      },
      {
        token: "te-ink",
        cssVar: "--color-te-ink",
        hex: "#231F20",
        swatchClass: "bg-te-ink",
        usage: "Primary ink & borders",
      },
      {
        token: "te-ink-2",
        cssVar: "--color-te-ink-2",
        hex: "#4A4950",
        swatchClass: "bg-te-ink-2",
        usage: "Secondary labels",
      },
      {
        token: "te-muted",
        cssVar: "--color-te-muted",
        hex: "#75737B",
        swatchClass: "bg-te-muted",
        usage: "Captions & units",
      },
      {
        token: "te-pad",
        cssVar: "--color-te-pad",
        hex: "#221F1F",
        swatchClass: "bg-te-pad",
        usage: "Dark rubber pad",
      },
      {
        token: "te-pad-text",
        cssVar: "--color-te-pad-text",
        hex: "#EBE8DE",
        swatchClass: "bg-te-pad-text",
        usage: "Silkscreen on dark",
      },
    ],
  },
  {
    title: "Signal & Semantic Accents",
    subtitle: "Teenage Engineering safety orange, active telemetry, and status states.",
    items: [
      {
        token: "te-orange",
        cssVar: "--color-te-orange",
        hex: "#F05A24",
        swatchClass: "bg-te-orange",
        usage: "Primary signal / Record",
      },
      {
        token: "te-orange-hot",
        cssVar: "--color-te-orange-hot",
        hex: "#F15A22",
        swatchClass: "bg-te-orange-hot",
        usage: "High-emphasis indicator",
      },
      {
        token: "te-orange-soft",
        cssVar: "--color-te-orange-soft",
        hex: "#FFD8C7",
        swatchClass: "bg-te-orange-soft",
        usage: "Soft active wash",
      },
      {
        token: "te-blue",
        cssVar: "--color-te-blue",
        hex: "#5394B5",
        swatchClass: "bg-te-blue",
        usage: "Secondary meter / link",
      },
      {
        token: "te-red",
        cssVar: "--color-te-red",
        hex: "#E52817",
        swatchClass: "bg-te-red",
        usage: "Alert & clip peak",
      },
      {
        token: "good",
        cssVar: "--color-good",
        hex: "#3FA96B",
        swatchClass: "bg-good",
        usage: "Connected / ready",
      },
      {
        token: "warn",
        cssVar: "--color-warn",
        hex: "#EFB02E",
        swatchClass: "bg-warn",
        usage: "Warning / pending",
      },
    ],
  },
  {
    title: "Segment LCD Palette",
    subtitle: "High-contrast luminous icons inside the EP-133 display glass.",
    items: [
      {
        token: "te-screen",
        cssVar: "--color-te-screen",
        hex: "#050506",
        swatchClass: "bg-te-screen",
        usage: "OLED/LCD glass black",
      },
      {
        token: "te-screen-orange",
        cssVar: "--color-te-screen-orange",
        hex: "#F05424",
        swatchClass: "bg-te-screen-orange",
        usage: "Main / active icon",
      },
      {
        token: "te-screen-blue",
        cssVar: "--color-te-screen-blue",
        hex: "#5394B5",
        swatchClass: "bg-te-screen-blue",
        usage: "Sync / MIDI segment",
      },
      {
        token: "te-screen-magenta",
        cssVar: "--color-te-screen-magenta",
        hex: "#BC487D",
        swatchClass: "bg-te-screen-magenta",
        usage: "FX / Group segment",
      },
      {
        token: "te-screen-sand",
        cssVar: "--color-te-screen-sand",
        hex: "#DDA574",
        swatchClass: "bg-te-screen-sand",
        usage: "Warm bar indicator",
      },
    ],
  },
];

function DesignTokensShowcase() {
  return (
    <div className="mx-auto flex w-full max-w-[940px] flex-col gap-10">
      <div className="flex flex-col gap-8">
        {TOKEN_GROUPS.map((group) => (
          <section key={group.title} className="flex flex-col gap-3">
            <div>
              <h3 className="text-sm font-bold tracking-tight text-te-ink">{group.title}</h3>
              <p className="text-xs text-te-muted">{group.subtitle}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
              {group.items.map((item) => (
                <Card key={item.token} className="overflow-hidden p-0 shadow-none">
                  <div className={`h-14 w-full border-b border-te-ink/10 ${item.swatchClass}`} />
                  <div className="flex flex-col gap-0.5 p-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-te-ink">{item.token}</span>
                      <span className="font-mono text-[10px] text-te-muted">{item.hex}</span>
                    </div>
                    <span className="font-mono text-[10px] text-te-ink-2">{item.cssVar}</span>
                    <span className="text-[11px] text-te-muted">{item.usage}</span>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="flex flex-col gap-3">
        <div>
          <h3 className="text-sm font-bold tracking-tight text-te-ink">Typography</h3>
          <p className="text-xs text-te-muted">
            Sans for prose, Monospace for labels, and Tabular Numerals for live hardware values.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Card className="flex flex-col gap-2 p-4 shadow-none">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-muted">
              font-sans
            </span>
            <p className="font-sans text-lg font-semibold text-te-ink">Sampler Composer</p>
            <p className="font-sans text-xs text-te-ink-2">
              Body text, dialog copy, and multi-language labels.
            </p>
          </Card>
          <Card className="flex flex-col gap-2 p-4 shadow-none">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-muted">
              font-mono
            </span>
            <p className="font-mono text-base font-bold text-te-ink">SYNC · MIDI · 48kHz</p>
            <p className="font-mono text-[11px] text-te-ink-2">
              Controls, badges, silkscreen tags, and shortcuts.
            </p>
          </Card>
          <Card className="flex flex-col gap-2 p-4 shadow-none">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-muted">
              font-num (tabular)
            </span>
            <p className="font-num text-2xl font-bold tracking-tight text-te-ink">120.5 BPM · -3.2 dB</p>
            <p className="font-mono text-[11px] text-te-ink-2">
              Zero jitter while scrubbing BPM, faders, or bars.
            </p>
          </Card>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h3 className="text-sm font-bold tracking-tight text-te-ink">Elevation &amp; Tactile Shadows</h3>
          <p className="text-xs text-te-muted">
            Restrained industrial shadows calibrated for warm paper surfaces.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-[8px] border border-te-ink/12 bg-paper p-4 shadow-[var(--shadow-te)]">
            <div className="font-mono text-xs font-bold text-te-ink">--shadow-te</div>
            <div className="mt-1 text-xs text-te-muted">Primary cards &amp; instrument housings</div>
          </div>
          <div className="rounded-[8px] border border-te-ink/12 bg-paper p-4 shadow-[var(--shadow-te-sm)]">
            <div className="font-mono text-xs font-bold text-te-ink">--shadow-te-sm</div>
            <div className="mt-1 text-xs text-te-muted">Panels, drawers &amp; secondary containers</div>
          </div>
          <div className="rounded-[5px] border border-te-ink/25 bg-te-plate p-4 shadow-[var(--shadow-te-key)]">
            <div className="font-mono text-xs font-bold text-te-ink">--shadow-te-key</div>
            <div className="mt-1 text-xs text-te-muted">Tactile switches &amp; hardware keycaps</div>
          </div>
        </div>
      </section>
    </div>
  );
}

const meta = {
  title: "Overview/Design Tokens",
  component: DesignTokensShowcase,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Canonical Tailwind CSS v4 `@theme` design tokens defined in `packages/ui/src/tokens.css`, shared across `@ep133/ui`, `@ep133/hardware`, and `@ep133/studio`.",
      },
    },
  },
} satisfies Meta<typeof DesignTokensShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Tokens: Story = {};
