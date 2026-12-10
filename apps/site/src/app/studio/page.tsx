import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Web Studio — Pure Browser EP-133 Workbench",
  description:
    "Launch the unified zero-install koko.133studio web workbench: 1:1 hardware simulator, Beat/Song/Sounds/Device workspace, WebAssembly synthesis, and Chrome Web MIDI SysEx sync.",
  alternates: {
    canonical: "/studio",
  },
  openGraph: {
    url: "/studio",
    title: "koko.133studio — Pure Browser Web Workbench",
    description:
      "Unified zero-install EP-133 web workbench: 1:1 hardware simulator, Beat/Song/Sounds/Device workspace, and Chrome Web MIDI SysEx hardware sync.",
  },
};

export default function StudioPage() {
  const studioUrl = process.env.NEXT_PUBLIC_STUDIO_URL?.trim();
  if (studioUrl) {
    redirect(studioUrl);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-ground px-6 py-16 text-te-ink">
      <div className="w-full max-w-lg space-y-5 rounded-[6px] border-2 border-te-ink bg-paper p-6 shadow-[4px_4px_0_0_var(--te-ink)]">
        <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-te-orange">
          <span className="inline-flex size-5 items-center justify-center rounded-[3px] border border-te-ink bg-te-orange text-[10px] font-black text-te-ink">
            EP
          </span>
          <span>koko.133studio · WEB WORKBENCH</span>
        </div>

        <h1 className="text-xl font-extrabold tracking-tight text-te-ink">
          Pure-browser koko.133studio bundle is not synced into <code>apps/site/public/studio/</code> yet
        </h1>

        <p className="text-sm leading-relaxed text-te-ink-2">
          In standalone website dev mode, launch the pure-browser workbench directly via Vite, or run the unified web
          build so <code>/studio</code> serves the compiled WebAssembly + Web MIDI app at the top level.
        </p>

        <pre className="overflow-x-auto rounded-[4px] border border-te-ink/25 bg-[#121214] p-3 font-mono text-[11px] text-[#f4f1ea]">
          <code>{`pnpm dev:browser   # http://127.0.0.1:5175\npnpm build:web     # sync + build unified site`}</code>
        </pre>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <a
            href="http://127.0.0.1:5175/"
            className="inline-flex h-8 items-center rounded-[4px] border-[1.5px] border-te-ink bg-te-orange px-3 font-mono text-xs font-bold text-te-ink shadow-[0_2px_0_0_var(--te-ink)] transition-colors hover:brightness-105"
          >
            Open Dev Workbench (5175)
          </a>
          <Link
            href="/"
            className="inline-flex h-8 items-center rounded-[4px] border-[1.5px] border-te-ink bg-paper-2 px-3 font-mono text-xs font-semibold text-te-ink transition-colors hover:bg-paper"
          >
            ← Back to Overview
          </Link>
        </div>
      </div>
    </main>
  );
}
