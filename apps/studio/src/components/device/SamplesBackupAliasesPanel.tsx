import { GROUP_BASE, GROUPS, PAD_KEYS } from "@ep133/core/device";
import { Button, PlainButton } from "@ep133/ui/button";
import { Checkbox } from "@ep133/ui/checkbox";
import { Input } from "@ep133/ui/input";
import { MemoryDial } from "@ep133/ui/memory-dial";
import { SelectField } from "@ep133/ui/select";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DeviceSound } from "@/api/types";
import { drawWave } from "@/components/sounds/design-draw";
import { downloadSamples } from "@/components/sounds/sample-library-audio";
import { useConfirmAction } from "@/components/sounds/use-confirm-action";
import { useDesignerStore } from "@/stores/designer-store";
import { useDeviceStore } from "@/stores/device-store";
import { useI18n } from "@/stores/i18n-store";
import { useStudioStore } from "@/stores/studio-store";

const EMPTY_CUSTOM: Record<string, string> = {};
const EMPTY_ALIASES: Record<string, string> = {};
const OfficialArchiveReviewCard =
  import.meta.env.MODE === "browser" ? lazy(() => import("./OfficialArchiveReviewCard")) : null;

export function SamplesBackupAliasesPanel() {
  const { locale, messages } = useI18n();
  const isDeviceView = useStudioStore((s) => s.view === "device");
  const setView = useStudioStore((s) => s.setView);
  const customAliases = useStudioStore((s) => s.server?.kit.custom) ?? EMPTY_CUSTOM;
  const allAliases = useStudioStore((s) => s.server?.kit.aliases) ?? EMPTY_ALIASES;

  const listing = useDeviceStore((s) => s.listing);
  const loadingSamples = useDeviceStore((s) => s.loadingSamples);
  const samplesError = useDeviceStore((s) => s.samplesError);
  const query = useDeviceStore((s) => s.query);
  const onlyOurs = useDeviceStore((s) => s.onlyOurs);
  const selectedSlot = useDeviceStore((s) => s.selectedSlot);
  const waveBuffer = useDeviceStore((s) => s.waveBuffer);
  const waveMessage = useDeviceStore((s) => s.waveMessage);
  const slotDesign = useDeviceStore((s) => s.slotDesign);
  const backup = useDeviceStore((s) => s.backup);
  const backupBusy = useDeviceStore((s) => s.backupBusy);
  const backupChecked = useDeviceStore((s) => s.backupChecked);

  const checkBackupStatus = useDeviceStore((s) => s.checkBackupStatus);
  const loadSamples = useDeviceStore((s) => s.loadSamples);
  const setQuery = useDeviceStore((s) => s.setQuery);
  const setOnlyOurs = useDeviceStore((s) => s.setOnlyOurs);
  const selectSample = useDeviceStore((s) => s.selectSample);
  const playSample = useDeviceStore((s) => s.playSample);
  const deleteUploadedSample = useDeviceStore((s) => s.deleteUploadedSample);
  const startBackup = useDeviceStore((s) => s.startBackup);
  const cancelBackup = useDeviceStore((s) => s.cancelBackup);
  const setAlias = useDeviceStore((s) => s.setAlias);
  const removeAlias = useDeviceStore((s) => s.removeAlias);

  const [aliasName, setAliasName] = useState("");
  const [aliasTarget, setAliasTarget] = useState("A.");
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const { isConfirming, confirmOrRun } = useConfirmAction();

  useEffect(() => {
    if (isDeviceView && !backupChecked) {
      void checkBackupStatus();
    }
  }, [isDeviceView, backupChecked, checkBackupStatus]);

  const drawSampleWave = useCallback(() => {
    drawWave(waveCanvasRef.current, waveBuffer);
  }, [waveBuffer]);

  useEffect(() => {
    if (isDeviceView) {
      drawSampleWave();
    }
  }, [isDeviceView, drawSampleWave]);

  useEffect(() => {
    const el = waveCanvasRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(() => drawSampleWave());
    obs.observe(el);
    return () => obs.disconnect();
  }, [drawSampleWave]);

  const filteredSounds = useMemo(() => {
    if (!listing) return [];
    const q = query.trim().toLowerCase();
    return listing.sounds.filter((s) => {
      if (onlyOurs && !s.ours) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || String(s.slot).padStart(3, "0").includes(q);
    });
  }, [listing, query, onlyOurs]);

  const selectedSound: DeviceSound | null = useMemo(() => {
    if (!listing || selectedSlot === null) return null;
    return listing.sounds.find((s) => s.slot === selectedSlot) ?? null;
  }, [listing, selectedSlot]);

  const customEntries = useMemo(
    () => Object.entries(customAliases).sort(([a], [b]) => a.localeCompare(b)),
    [customAliases],
  );

  const builtInEntries = useMemo(
    () => Object.entries(allAliases).sort(([a], [b]) => a.localeCompare(b)),
    [allAliases],
  );

  const backupTotal = backup?.total ?? 0;
  const backupDone = backup?.done ?? 0;
  const backupPct = backupTotal > 0 ? Math.round((backupDone / backupTotal) * 100) : 0;
  const backupMsg = typeof backup?.message === "string" ? backup.message : "";
  const backupReused = typeof backup?.reused === "number" ? backup.reused : 0;
  const showBackupProgress = Boolean(backup && (backupBusy || backup.stage));
  const backupFailed =
    backup?.stage === "failed" || backup?.stage === "not-saved" || backup?.stage === "unverified";
  const localizedWaveMessage =
    waveMessage === "Choose a sample to inspect" && locale === "zh-CN" ? "选择左侧采样查看波形" : waveMessage;

  return (
    <div className="grid grid-cols-1 gap-4 text-xs xl:grid-cols-12">
      {/* Left: Sample library & Backup */}
      <div className="min-w-0 space-y-3 xl:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loadingSamples}
              onClick={() => void loadSamples(Boolean(listing))}
            >
              {loadingSamples
                ? messages.device.reading
                : listing
                  ? messages.device.refresh
                  : messages.device.readLibrary}
            </Button>

            <Input
              type="search"
              aria-label="Filter device samples"
              placeholder={messages.device.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-7 w-44 rounded-sm border border-line bg-te-white px-2 text-xs text-te-ink"
            />

            <label
              htmlFor="uploaded-only-checkbox"
              className="inline-flex items-center gap-1.5 font-mono text-[10px] text-te-ink-2 cursor-pointer"
            >
              <Checkbox
                id="uploaded-only-checkbox"
                checked={onlyOurs}
                onCheckedChange={(checked) => setOnlyOurs(Boolean(checked))}
              />
              {messages.device.uploadedOnly}
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="dark"
              disabled={backupBusy}
              onClick={() => void startBackup()}
            >
              {backupBusy ? messages.device.backingUp : messages.device.backupDevice}
            </Button>
            {backupBusy && (
              <Button type="button" size="sm" variant="ghost" onClick={() => void cancelBackup()}>
                {messages.device.cancel}
              </Button>
            )}
          </div>
        </div>

        {/* Memory meter */}
        {listing && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-line bg-te-plate p-2.5">
            <span className="font-mono text-[10px] font-semibold text-te-ink">
              {listing.occupied} {messages.device.soundsWord} · {listing.empty}{" "}
              {messages.device.emptySlotsWord}
            </span>
            <MemoryDial usedMb={listing.bytes / 1e6} totalMb={128} label="MEM" size="sm" />
          </div>
        )}

        {/* Backup live progress */}
        {showBackupProgress && backup && (
          <div className="space-y-1 rounded-sm border border-line bg-te-plate p-2">
            <div className="h-2 w-full overflow-hidden rounded-xs bg-paper-3">
              <div
                className={`h-full transition-all duration-150 ${
                  backupFailed ? "bg-te-red" : "bg-te-orange"
                }`}
                style={{ width: `${backup.stage === "done" ? 100 : backupPct}%` }}
              />
            </div>
            <p className={`font-mono text-[11px] ${backupFailed ? "text-te-red" : "text-te-ink"}`}>
              {backup.stage ?? "working"}
              {backupTotal > 0 ? ` ${backupDone}/${backupTotal}` : ""}
              {backupMsg ? ` · ${backupMsg}` : ""}
              {backupReused > 0 ? ` · ${backupReused} unchanged` : ""}
              {backup.error ? ` — ${backup.error}` : ""}
            </p>
          </div>
        )}

        {samplesError && <p className="font-mono text-xs text-te-red">{samplesError}</p>}

        {/* Sample list + inspector */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-6 max-h-72 space-y-1 overflow-y-auto thin-scroll rounded-sm border border-line bg-paper p-1.5">
            {!listing ? (
              <p className="py-10 text-center font-mono text-[11px] text-te-muted">
                {messages.device.scanHint}
              </p>
            ) : filteredSounds.length === 0 ? (
              <p className="py-8 text-center font-mono text-[11px] text-te-muted">
                {messages.device.noSamplesMatch}
              </p>
            ) : (
              filteredSounds.map((sound) => {
                const active = sound.slot === selectedSlot;
                return (
                  <PlainButton
                    key={sound.slot}
                    type="button"
                    onClick={() => void selectSample(sound)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xs border px-2 py-1 text-left cursor-pointer transition-colors ${
                      active
                        ? "border-te-ink bg-te-ink text-te-white"
                        : "border-transparent bg-te-plate text-te-ink hover:border-line-strong"
                    }`}
                  >
                    <span className="font-num shrink-0 font-mono text-[11px] font-bold">
                      {String(sound.slot).padStart(3, "0")}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">{sound.name}</span>
                    <span className="font-num shrink-0 text-[10px] opacity-75">
                      {sound.seconds.toFixed(2)}s{sound.channels === 2 ? " · st" : ""}
                    </span>
                  </PlainButton>
                );
              })
            )}
          </div>

          <div className="md:col-span-6 space-y-2 rounded-sm border border-line bg-te-plate p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-mono text-[11px] font-bold text-te-ink">
                {selectedSound
                  ? `${String(selectedSound.slot).padStart(3, "0")} ${selectedSound.name}`
                  : messages.device.sampleInspector}
              </span>
              {selectedSound && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="dark"
                    onClick={() => void playSample(selectedSound.slot)}
                  >
                    {messages.device.play}
                  </Button>
                  <PlainButton
                    type="button"
                    onClick={() => void downloadSamples([selectedSound])}
                    className="inline-flex h-6 items-center rounded-sm border border-line bg-te-white px-2 font-mono text-[10px] font-semibold text-te-ink hover:border-te-ink"
                  >
                    {messages.device.wav}
                  </PlainButton>
                </div>
              )}
            </div>

            <div className="relative overflow-hidden rounded-sm border border-te-ink bg-te-screen">
              <canvas ref={waveCanvasRef} className="block h-22 w-full" />
              {!waveBuffer && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[11px] text-te-screen-text/55">
                  {localizedWaveMessage}
                </div>
              )}
            </div>

            {selectedSound && (
              <>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[10px]">
                  <div className="flex justify-between border-b border-te-line-soft pb-0.5">
                    <dt className="text-te-muted uppercase">{messages.device.length}</dt>
                    <dd className="font-num text-te-ink">{selectedSound.seconds.toFixed(3)} s</dd>
                  </div>
                  <div className="flex justify-between border-b border-te-line-soft pb-0.5">
                    <dt className="text-te-muted uppercase">{messages.device.channels}</dt>
                    <dd className="text-te-ink">
                      {selectedSound.channels === 2 ? messages.sounds.stereo : messages.sounds.mono}
                    </dd>
                  </div>
                  <div className="flex justify-between border-b border-te-line-soft pb-0.5">
                    <dt className="text-te-muted uppercase">{messages.device.rate}</dt>
                    <dd className="font-num text-te-ink">{selectedSound.samplerate} Hz</dd>
                  </div>
                  <div className="flex justify-between border-b border-te-line-soft pb-0.5">
                    <dt className="text-te-muted uppercase">{messages.device.size}</dt>
                    <dd className="font-num text-te-ink">{(selectedSound.bytes / 1024).toFixed(1)} KB</dd>
                  </div>
                  <div className="flex justify-between border-b border-te-line-soft pb-0.5">
                    <dt className="text-te-muted uppercase">{messages.device.root}</dt>
                    <dd className="text-te-ink">{selectedSound.root || "—"}</dd>
                  </div>
                  <div className="flex justify-between border-b border-te-line-soft pb-0.5">
                    <dt className="text-te-muted uppercase">{messages.device.mode}</dt>
                    <dd className="text-te-ink">{selectedSound.playmode || "—"}</dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                  {slotDesign ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void useDesignerStore.getState().openDesign(slotDesign, { switchTab: true });
                        setView("sounds");
                      }}
                    >
                      {messages.device.editInDesigner}
                    </Button>
                  ) : (
                    <span />
                  )}

                  {selectedSound.ours && (
                    <Button
                      type="button"
                      size="sm"
                      variant={isConfirming(`del-slot:${selectedSound.slot}`) ? "primary" : "ghost"}
                      onClick={() =>
                        confirmOrRun(`del-slot:${selectedSound.slot}`, () =>
                          deleteUploadedSample(selectedSound.slot),
                        )
                      }
                    >
                      {isConfirming(`del-slot:${selectedSound.slot}`)
                        ? `Delete slot ${selectedSound.slot}?`
                        : messages.device.deleteUpload}
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {OfficialArchiveReviewCard && (
          <Suspense fallback={null}>
            <OfficialArchiveReviewCard deviceSounds={listing?.sounds ?? []} />
          </Suspense>
        )}
      </div>

      {/* Right: Sound aliases */}
      <div className="min-w-0 space-y-2.5 border-t border-te-line-soft pt-3 xl:col-span-4 xl:border-l xl:border-t-0 xl:pl-4 xl:pt-0">
        <div className="flex items-center justify-between">
          <h4 className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-ink-2">
            {messages.device.soundAliases}
          </h4>
          <span className="font-mono text-[10px] text-te-muted">
            {customEntries.length} {messages.device.customCount}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void setAlias(aliasName, aliasTarget).then((ok) => {
              if (ok) setAliasName("");
            });
          }}
          className="flex flex-wrap items-center gap-1.5"
        >
          <Input
            type="text"
            aria-label="Alias name"
            placeholder={messages.device.aliasPlaceholder}
            value={aliasName}
            onChange={(e) => setAliasName(e.target.value)}
            className="h-7 min-w-28 flex-1 rounded-sm border border-line bg-te-white px-2 text-xs text-te-ink"
          />
          <SelectField
            aria-label="Alias target"
            value={aliasTarget}
            onValueChange={setAliasTarget}
            className="h-7 rounded-sm border border-line bg-te-white px-1.5 font-mono text-xs text-te-ink"
            items={[
              ...GROUPS.map((group) => ({
                type: "group" as const,
                label: `Group ${group} (MIDI ${GROUP_BASE[group]}+)`,
                items: PAD_KEYS.map((key) => ({ value: `${group}${key}`, label: `${group}${key}` })),
              })),
              {
                type: "group",
                label: "MIDI Channels",
                items: Array.from({ length: 16 }, (_, i) => ({ value: `ch${i + 1}`, label: `ch${i + 1}` })),
              },
            ]}
          />
          <Button type="submit" size="sm" variant="primary">
            {messages.device.add}
          </Button>
        </form>

        <div className="space-y-1 max-h-40 overflow-y-auto thin-scroll">
          {customEntries.length === 0 ? (
            <p className="rounded-xs bg-te-plate p-2 font-mono text-[10px] text-te-muted">
              {messages.device.noCustomAliases}
            </p>
          ) : (
            customEntries.map(([name, target]) => (
              <div
                key={name}
                className="flex items-center justify-between gap-2 rounded-xs border border-line bg-te-white px-2 py-1 font-mono text-[11px]"
              >
                <span className="truncate font-semibold text-te-ink">
                  {name} <span className="text-te-muted">→</span> {target}
                </span>
                <PlainButton
                  type="button"
                  onClick={() => void removeAlias(name)}
                  className="text-[10px] text-te-muted hover:text-te-red cursor-pointer"
                >
                  {messages.device.remove}
                </PlainButton>
              </div>
            ))
          )}
        </div>

        <details className="rounded-xs border border-line bg-te-plate p-2">
          <summary className="cursor-pointer font-mono text-[10px] font-semibold uppercase text-te-ink-2 hover:text-te-ink">
            {messages.device.allKitNames} ({builtInEntries.length})
          </summary>
          <div className="mt-1.5 grid max-h-36 grid-cols-2 gap-1 overflow-y-auto thin-scroll font-mono text-[10px]">
            {builtInEntries.map(([name, target]) => (
              <div key={name} className="flex justify-between gap-1 truncate px-1">
                <span className="truncate text-te-ink">{name}</span>
                <span className="shrink-0 text-te-muted">{target}</span>
              </div>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}
