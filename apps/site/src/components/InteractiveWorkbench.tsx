"use client";

import { PlayIcon, RepeatIcon, SquareIcon } from "lucide-react";
import { Button } from "@ep133/ui/button";
import { Card } from "@ep133/ui/surface";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ep133/ui/tabs";
import { Toggle } from "@ep133/ui/toggle";
import { BeatWorkbenchPanel } from "@/components/workbench/BeatWorkbenchPanel";
import { GuideAtlasPanel } from "@/components/workbench/GuideAtlasPanel";
import { SongWorkbenchPanel } from "@/components/workbench/SongWorkbenchPanel";
import { SoundsWorkbenchPanel } from "@/components/workbench/SoundsWorkbenchPanel";
import type { Locale } from "@/lib/content";
import type { DemoTrack } from "@/lib/demo-studio";

export type WorkbenchTabId = "beat" | "song" | "sounds" | "guide";

export interface InteractiveWorkbenchProps {
  locale: Locale;
  activeTab: WorkbenchTabId;
  onChangeTab: (tab: WorkbenchTabId) => void;
  isGuide: boolean;
  onToggleGuide: () => void;
  playing: boolean;
  loop: boolean;
  bpm: number;
  swing: number;
  currentStep: number;
  presetId: string;
  patternName: string;
  tracks: DemoTrack[];
  highlightedPad: string | null;
  onHighlightPad: (pad: string | null) => void;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onSelectPreset: (id: string, autoPlay?: boolean) => void;
  onChangeBpm: (next: number) => void;
  onChangeSwing: (next: number) => void;
  onUpdateStep: (trackIdx: number, stepIdx: number, nextSym: string) => void;
}

export function InteractiveWorkbench({
  locale,
  activeTab,
  onChangeTab,
  isGuide,
  onToggleGuide,
  playing,
  loop,
  bpm,
  swing,
  currentStep,
  presetId,
  patternName,
  tracks,
  highlightedPad,
  onHighlightPad,
  onTogglePlay,
  onToggleLoop,
  onSelectPreset,
  onChangeBpm,
  onChangeSwing,
  onUpdateStep,
}: InteractiveWorkbenchProps) {
  const tabs: ReadonlyArray<{ id: WorkbenchTabId; labelZh: string; labelEn: string }> = [
    { id: "beat", labelZh: "节拍 Beat", labelEn: "Beat" },
    { id: "song", labelZh: "编曲 Song", labelEn: "Song" },
    { id: "sounds", labelZh: "音色 Sounds", labelEn: "Sounds" },
    { id: "guide", labelZh: "图鉴 Atlas", labelEn: "Guide Atlas" },
  ];

  const totalSteps = Math.max(16, tracks[0]?.symbols.length ?? 16);
  const bar = Math.floor(currentStep / 16) + 1;
  const beat = Math.floor((currentStep % 16) / 4) + 1;
  const barBeat = `${bar}.${beat}`;
  const progressPct = playing ? Math.round(((currentStep + 1) / totalSteps) * 100) : 0;

  return (
    <Card className="overflow-hidden bg-ground">
      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          if (next) onChangeTab(next as WorkbenchTabId);
        }}
      >
        {/* Single-Row KOII Studio Topbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-te-ink/15 bg-te-chassis/90 px-3 py-2">
          {/* Left: EP Keycap + Workspace View Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 select-none">
              <span className="inline-flex size-6 items-center justify-center rounded-[5px] border border-te-ink/25 bg-te-orange font-mono text-[10px] font-black text-te-ink shadow-[var(--shadow-te-key)]">
                EP
              </span>
              <div className="hidden sm:block leading-none">
                <div className="font-mono text-[10.5px] font-bold uppercase tracking-[0.06em] text-te-ink">
                  K.O. II
                </div>
                <div className="font-mono text-[8px] uppercase tracking-[0.1em] text-te-muted">
                  koko.133studio
                </div>
              </div>
            </div>

            <TabsList variant="pill">
              {tabs.map((t) => (
                <TabsTab key={t.id} value={t.id} variant="pill">
                  {locale === "zh-CN" ? t.labelZh : t.labelEn}
                </TabsTab>
              ))}
            </TabsList>
          </div>

          {/* Center: Transport + Now Playing Progress Bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" variant={playing ? "dark" : "primary"} size="sm" onClick={onTogglePlay}>
              {playing ? <SquareIcon className="size-3 fill-current" /> : <PlayIcon className="size-3 fill-current" />}
              {playing ? (locale === "zh-CN" ? "停止" : "Stop") : locale === "zh-CN" ? "播放 Pattern" : "Pattern"}
            </Button>

            <Toggle pressed={loop} onPressedChange={onToggleLoop} variant="dark" size="sm" className="py-1">
              <RepeatIcon className="size-3" />
              {locale === "zh-CN" ? "循环" : "Loop"}
            </Toggle>

            {/* Now Playing Stripe Bar */}
            <div className="hidden md:flex items-center gap-2 rounded-[5px] border border-te-ink/15 bg-paper px-2.5 py-1 min-w-[165px]">
              <div className="h-2 w-16 overflow-hidden rounded-[2px] border border-te-ink/20 bg-paper-2">
                <div
                  className={playing ? "h-full np-fill-active transition-[width] duration-75" : "h-full bg-paper-3"}
                  style={{ width: `${playing ? progressPct : 0}%` }}
                />
              </div>
              <span className="font-mono text-[10px] font-bold text-te-ink">
                {playing ? `BAR ${barBeat} · ${Math.round(bpm)}` : `IDLE · ${Math.round(bpm)} BPM`}
              </span>
            </div>
          </div>

          {/* Right: Guide / Pro Toggle */}
          <div className="flex items-center gap-1.5">
            <span className="hidden xl:inline-block rounded-[4px] border border-te-ink/15 bg-paper px-2 py-0.5 font-mono text-[9.5px] font-bold text-te-ink-2">
              SIM · WEBAUDIO
            </span>
            <Toggle
              pressed={isGuide}
              onPressedChange={onToggleGuide}
              variant="accent-soft"
              size="sm"
              className={isGuide ? "" : "bg-te-ink text-paper"}
            >
              {locale === "zh-CN" ? (isGuide ? "新手模式" : "专业模式") : isGuide ? "Guide Mode" : "Pro Mode"}
            </Toggle>
          </div>
        </div>

        {/* Interactive Content Canvas */}
        <div className="p-3 sm:p-4">
          <TabsPanel value="beat">
            <BeatWorkbenchPanel
              locale={locale}
              isGuide={isGuide}
              presetId={presetId}
              patternName={patternName}
              bpm={bpm}
              swing={swing}
              playing={playing}
              tracks={tracks}
              highlightedPad={highlightedPad}
              onHighlightPad={onHighlightPad}
              onSelectPreset={onSelectPreset}
              onChangeBpm={onChangeBpm}
              onChangeSwing={onChangeSwing}
              onUpdateStep={onUpdateStep}
            />
          </TabsPanel>

          <TabsPanel value="song">
            <SongWorkbenchPanel locale={locale} bpm={bpm} isGuide={isGuide} />
          </TabsPanel>

          <TabsPanel value="sounds">
            <SoundsWorkbenchPanel locale={locale} isGuide={isGuide} />
          </TabsPanel>

          <TabsPanel value="guide">
            <GuideAtlasPanel locale={locale} />
          </TabsPanel>
        </div>
      </Tabs>
    </Card>
  );
}
