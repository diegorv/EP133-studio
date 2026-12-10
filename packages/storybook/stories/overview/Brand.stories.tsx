import { BrandLockup, BrandMark, BrandWordmark, Card } from "@ep133/ui";
import type { Meta, StoryObj } from "@storybook/react-vite";

function BrandShowcase() {
  return (
    <div className="flex w-full max-w-[780px] flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="flex flex-col justify-between gap-6 p-6 shadow-none">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-muted">
            BrandMark · App Icon
          </span>
          <div className="flex items-end gap-5">
            <BrandMark size={24} title="koko.133studio small mark" />
            <BrandMark size={36} title="koko.133studio medium mark" />
            <BrandMark size={52} title="koko.133studio large mark" />
          </div>
          <span className="font-mono text-[11px] text-te-ink-2">Sizes: 24px / 36px / 52px</span>
        </Card>

        <Card className="flex flex-col justify-between gap-6 p-6 shadow-none">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-muted">
            BrandWordmark · Vector Lettering
          </span>
          <div className="flex flex-col gap-4">
            <BrandWordmark height={18} />
            <BrandWordmark height={26} />
          </div>
          <span className="font-mono text-[11px] text-te-ink-2">Heights: 18px / 26px</span>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="flex flex-col gap-3 p-6 shadow-none">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-muted">
            BrandLockup · Paper Surface
          </span>
          <div className="flex items-center gap-3 pt-1">
            <BrandMark size={34} />
            <BrandLockup subtitle="128 MB SAMPLER WORKBENCH" />
          </div>
        </Card>

        <div className="flex flex-col gap-3 rounded-[8px] border border-white/10 bg-te-ink p-6 text-paper">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-white/55">
            Dark Chassis Surface
          </span>
          <div className="flex items-center gap-3 pt-1">
            <BrandMark size={34} />
            <BrandWordmark height={20} className="text-paper" />
          </div>
        </div>
      </div>
    </div>
  );
}

const meta = {
  title: "Overview/Brand",
  component: BrandShowcase,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Pure SVG geometric brand identity primitives (`BrandMark`, `BrandWordmark`, `BrandLockup`) exported from `@ep133/ui`.",
      },
    },
  },
} satisfies Meta<typeof BrandShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Identity: Story = {};
