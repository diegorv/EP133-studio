import { DEFAULT_GRID, GRID_STEPS_PER_BEAT, patternLength, setBars, stepsPerBar } from "@ep133/core/model";
import { Button, PlainButton } from "@ep133/ui/button";
import { Input } from "@ep133/ui/input";
import { LcdReadout } from "@ep133/ui/lcd-readout";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ep133/ui/menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ep133/ui/select";
import { Slider } from "@ep133/ui/slider";
import { StatusPill } from "@ep133/ui/status-pill";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ep133/ui/tabs";
import {
  ChevronDownIcon,
  DownloadIcon,
  FilePlus2Icon,
  PlayIcon,
  Redo2Icon,
  SaveIcon,
  SquareIcon,
  Undo2Icon,
} from "lucide-react";
import { useRef } from "react";
import { exportScore } from "@/api/client";
import { PatternText } from "@/components/beat/PatternText";
import { ScoreView } from "@/components/beat/ScoreView";
import { StepGrid } from "@/components/beat/StepGrid";
import { SCORE_SAVE_OPTIONS, saveAsset } from "@/components/ui/download";
import { type EditorTab, useEditorStore } from "@/stores/editor-store";
import { useI18n } from "@/stores/i18n-store";
import { useStudioStore } from "@/stores/studio-store";

const GRID_OPTIONS = Object.keys(GRID_STEPS_PER_BEAT);

export function PatternEditor() {
  const { messages, locale } = useI18n();
  const name = useEditorStore((s) => s.name);
  const setName = useEditorStore((s) => s.setName);
  const text = useEditorStore((s) => s.text);
  const model = useEditorStore((s) => s.model);
  const issues = useEditorStore((s) => s.issues);
  const warnings = useEditorStore((s) => s.warnings);
  const stale = useEditorStore((s) => s.stale);
  const tab = useEditorStore((s) => s.tab);
  const setTab = useEditorStore((s) => s.setTab);
  const historyLen = useEditorStore((s) => s.history.length);
  const futureLen = useEditorStore((s) => s.future.length);
  const editModel = useEditorStore((s) => s.editModel);
  const savePattern = useEditorStore((s) => s.savePattern);
  const newPattern = useEditorStore((s) => s.newPattern);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  const playingPattern = useStudioStore((s) => s.playingMark === "pattern");
  const playWhat = useStudioStore((s) => s.playWhat);
  const stopPlayback = useStudioStore((s) => s.stopPlayback);

  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const rawBars = model ? patternLength(model) / stepsPerBar(model) : 1;
  const barLabel = Number.isInteger(rawBars) ? String(rawBars) : rawBars.toFixed(2);
  const swing = model?.swing ?? 50;

  const focusIssueLine = (line: number, column: number | null) => {
    setTab("text");
    window.requestAnimationFrame(() => {
      const area = textAreaRef.current;
      if (!area) return;
      const lines = area.value.split("\n");
      const start =
        lines.slice(0, Math.max(0, line - 1)).reduce((sum, l) => sum + l.length + 1, 0) +
        Math.max(0, (column ?? 1) - 1);
      const end = column ? start + 1 : start + (lines[line - 1]?.length ?? 0);
      area.focus();
      area.setSelectionRange(start, end);
    });
  };

  return (
    <Tabs
      value={tab}
      onValueChange={(next) => {
        if (next) setTab(next as EditorTab);
      }}
      className={
        stale ? "flex min-h-0 flex-1 flex-col gap-2.5 opacity-85" : "flex min-h-0 flex-1 flex-col gap-2.5"
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="text"
          value={name}
          onChange={(ev) => setName(ev.currentTarget.value)}
          placeholder={messages.beat.patternNamePlaceholder}
          aria-label={messages.beat.patternNameAria}
          className="min-w-[132px] max-w-[200px] flex-1 rounded-sm border border-line bg-te-white px-2.5 py-1 font-mono text-xs text-te-ink focus:outline-2 focus:outline-te-orange"
        />

        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="primary" onClick={() => void savePattern()}>
            <SaveIcon className="size-3.5" aria-hidden="true" />
            {messages.beat.save}
          </Button>
          <Button size="sm" variant="default" onClick={newPattern}>
            <FilePlus2Icon className="size-3.5" aria-hidden="true" />
            {messages.beat.new}
          </Button>
          <Button
            size="sm"
            variant="default"
            disabled={historyLen === 0}
            onClick={undo}
            aria-label={messages.beat.undoAria}
          >
            <Undo2Icon className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="default"
            disabled={futureLen === 0}
            onClick={redo}
            aria-label={messages.beat.redoAria}
          >
            <Redo2Icon className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant={playingPattern ? "dark" : "outline"}
            onClick={() => (playingPattern ? void stopPlayback() : void playWhat("pattern"))}
          >
            {playingPattern ? (
              <SquareIcon className="size-3 fill-current" aria-hidden="true" />
            ) : (
              <PlayIcon className="size-3" aria-hidden="true" />
            )}
            {playingPattern ? messages.beat.stop : messages.beat.play}
          </Button>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Menu>
            <MenuTrigger aria-label={messages.beat.exportMenuLabel}>
              <DownloadIcon className="size-3" aria-hidden="true" />
              <span>{messages.beat.exportMenuLabel}</span>
              <ChevronDownIcon className="size-3 text-te-muted" aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end" className="min-w-40">
              <MenuItem
                onSelect={() => void saveAsset(SCORE_SAVE_OPTIONS.midi, () => exportScore("midi", text))}
              >
                <span>{messages.beat.midi} (.mid)</span>
              </MenuItem>
              <MenuItem
                onSelect={() =>
                  void saveAsset(SCORE_SAVE_OPTIONS.musicxml, () => exportScore("musicxml", text))
                }
              >
                <span>{messages.beat.xml} (.musicxml)</span>
              </MenuItem>
            </MenuContent>
          </Menu>

          <TabsList aria-label="Pattern editor mode">
            <TabsTab value="grid">{messages.beat.tabGrid}</TabsTab>
            <TabsTab value="score">{messages.beat.tabScore}</TabsTab>
            <TabsTab value="text">{messages.beat.tabText}</TabsTab>
            <TabsIndicator />
          </TabsList>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-sm border border-line bg-te-plate px-2.5 py-1.5 text-xs">
        <div className="inline-flex items-center gap-1.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-te-ink-2">
            {messages.beat.bpm}
          </span>
          <LcdReadout
            value={Math.round(model?.bpm ?? 120)}
            min={40}
            max={240}
            step={1}
            defaultValue={96}
            tone="orange"
            size="sm"
            aria-label={messages.beat.bpm}
            onValueChange={(next) => {
              editModel((draft) => {
                draft.bpm = Math.max(40, Math.min(240, Math.round(next)));
              });
            }}
          />
        </div>

        <div className="inline-flex items-center gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-te-ink-2">
            {messages.beat.swing}
          </span>
          <Slider
            min={50}
            max={75}
            value={swing}
            aria-label={messages.beat.swing}
            onValueChange={(val) => {
              editModel((draft) => {
                draft.swing = val;
              });
            }}
            className="w-24"
          />
          <span className="w-8 font-num text-xs tabular-nums text-te-ink">
            {swing === 50 ? messages.beat.swingOff : `${swing}%`}
          </span>
        </div>

        <div className="inline-flex items-center gap-1.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-te-ink-2">
            {messages.beat.grid}
          </span>
          <Select
            value={model?.grid ?? DEFAULT_GRID}
            onValueChange={(val) => {
              if (!val) return;
              editModel((draft) => {
                draft.grid = val;
              });
            }}
          >
            <SelectTrigger aria-label="Step grid subdivision">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GRID_OPTIONS.map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="inline-flex items-center gap-1.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-te-ink-2">
            {messages.beat.bars}
          </span>
          <Button
            size="sm"
            variant="default"
            aria-label={messages.beat.decreaseBarsAria}
            onClick={() =>
              editModel((draft) => {
                setBars(draft, Math.max(1, Math.round(rawBars) - 1));
              })
            }
          >
            −
          </Button>
          <span className="min-w-6 text-center font-num text-xs font-semibold tabular-nums text-te-ink">
            {barLabel}
          </span>
          <Button
            size="sm"
            variant="default"
            aria-label={messages.beat.increaseBarsAria}
            onClick={() =>
              editModel((draft) => {
                setBars(draft, Math.min(16, Math.round(rawBars) + 1));
              })
            }
          >
            +
          </Button>
        </div>
      </div>

      <TabsPanel value="grid" className="flex min-h-0 flex-1 flex-col">
        <StepGrid />
      </TabsPanel>
      <TabsPanel value="score" className="flex min-h-0 flex-1 flex-col overflow-auto">
        <ScoreView />
      </TabsPanel>
      <TabsPanel value="text" className="flex min-h-0 flex-1 flex-col">
        <PatternText textAreaRef={textAreaRef} />
      </TabsPanel>

      {issues.length > 0 || warnings.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {issues.map((issue) => {
            const key = `${issue.line}-${issue.column ?? 0}-${issue.message}`;
            const prefix = issue.line
              ? `line ${issue.line}${issue.column ? `, col ${issue.column}` : ""}: `
              : "";
            return (
              <PlainButton
                key={key}
                type="button"
                onClick={() => {
                  if (issue.line) focusIssueLine(issue.line, issue.column);
                }}
                className="block w-full rounded-sm border border-te-red/25 border-l-4 border-l-te-red bg-paper-2 px-2.5 py-1.5 text-left font-mono text-xs text-te-ink hover:bg-te-white"
              >
                {prefix}
                {issue.message}
              </PlainButton>
            );
          })}
          {warnings.length > 0 ? (
            <div className="flex items-center gap-2 pt-0.5">
              <StatusPill
                tone="warn"
                count={warnings.length}
                label={locale === "zh-CN" ? "MIDI 键位冲突 · 点击核验" : "MIDI mapping notes · inspect"}
                title={locale === "zh-CN" ? "音轨 MIDI 通道与打击垫重叠" : "Track MIDI note details"}
                details={
                  <ul className="m-0 list-disc space-y-1.5 pl-4 font-mono text-[11px] leading-snug text-te-ink-2">
                    {warnings.map((w) => {
                      const clean = w
                        .replace(/\s*\(see DEVICE\.md\)\s*/gi, "")
                        .replace(/\s*see DEVICE\.md\s*/gi, "");
                      return <li key={w}>{clean}</li>;
                    })}
                  </ul>
                }
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </Tabs>
  );
}
