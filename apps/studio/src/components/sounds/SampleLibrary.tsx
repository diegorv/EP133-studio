import { type GroupId, PAD_KEYS } from "@ep133/core/device";
import { BinderTabs } from "@ep133/ui/binder-tabs";
import { Button, buttonVariants, PlainButton } from "@ep133/ui/button";
import { FileInput, FileInputTrigger } from "@ep133/ui/file-input";
import { Input } from "@ep133/ui/input";
import { MemoryDial } from "@ep133/ui/memory-dial";
import { Download, Pencil, Play, RefreshCw, Trash2, Upload } from "lucide-react";
import {
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { command } from "@/api/client";
import type { SampleCategory } from "@/audio/sample-catalog";
import { SampleLibraryInspector } from "@/components/sounds/SampleLibraryInspector";
import { downloadSamples, encodeSampleFile, readSampleWave } from "@/components/sounds/sample-library-audio";
import { useConfirmAction } from "@/components/sounds/use-confirm-action";
import { useDeviceStore } from "@/stores/device-store";
import { useI18n } from "@/stores/i18n-store";
import { usePadsStore } from "@/stores/pads-store";
import { realtimeBus } from "@/stores/realtime-bus";
import { useSampleBankStore } from "@/stores/sample-bank-store";
import { useStudioStore } from "@/stores/studio-store";

const BANK_CATEGORIES: readonly SampleCategory[][] = [
  ["kicks"],
  ["snares"],
  ["hats"],
  ["toms", "percussion"],
  ["bass"],
  ["keys", "winds_strings"],
  [],
  [],
  [],
  ["fx"],
];

const BANKS = [
  "Kick",
  "Snare",
  "Cymbal",
  "Percussion",
  "Bass",
  "Melody",
  "Loop",
  "User 1",
  "User 2",
  "FX",
] as const;
const BANKS_ZH = [
  "底鼓",
  "军鼓",
  "镲片",
  "打击乐",
  "贝斯",
  "旋律",
  "循环",
  "用户 1",
  "用户 2",
  "音效",
] as const;
const SAMPLE_DRAG_TYPE = "application/x-ep133-slots";
type DropTarget = { slot?: number; pad?: string; group?: GroupId };
type SelectionMode = "single" | "toggle" | "range";
const slotLabel = (slot: number) => String(slot).padStart(3, "0");
const bankStart = (bank: number) => Math.max(1, bank * 100);

export function SampleLibrary() {
  const { locale, messages } = useI18n();
  const zh = locale === "zh-CN";
  const t = (zhText: string, enText: string) => (zh ? zhText : enText);
  const isSoundsView = useStudioStore((s) => s.view === "sounds");
  const port = useStudioStore((s) =>
    s.server?.connection.connected && !s.server.connection.simulated ? s.server.connection.port : null,
  );
  const listing = useDeviceStore((s) => s.directory);
  const loading = useDeviceStore((s) => s.loadingDirectory);
  const busy = useDeviceStore((s) => s.libraryBusy);
  const error = useDeviceStore((s) => s.directoryError);
  const loadSamples = useDeviceStore((s) => s.loadSampleDirectory);
  const playSample = useDeviceStore((s) => s.playSample);
  const project = usePadsStore((s) => s.project);
  const group = usePadsStore((s) => s.group);
  const pads = usePadsStore((s) => s.pads);
  const pad = usePadsStore((s) => s.selectedPad);
  const loadMap = usePadsStore((s) => s.loadMap);
  const setGroup = usePadsStore((s) => s.setGroup);
  const selectPad = usePadsStore((s) => s.selectPad);
  const deviceSelection = usePadsStore((s) => s.deviceSelection);
  const offlineCatalog = useSampleBankStore((s) => s.catalog);
  const ensureOfflineLoaded = useSampleBankStore((s) => s.ensureLoaded);
  const auditionOffline = useSampleBankStore((s) => s.auditionSample);

  const [bank, setBank] = useState(0);
  const [query, setQuery] = useState("");
  const [occupiedOnly, setOccupiedOnly] = useState(false);
  const [cursor, setCursor] = useState(1);
  const [selection, setSelection] = useState<number[]>([]);
  const [rename, setRename] = useState<{ slot: number; name: string; previous: string } | null>(null);
  const [status, setStatus] = useState("");
  const [failure, setFailure] = useState(false);
  const [notice, setNotice] = useState("");
  const [written, setWritten] = useState<{ done: number; total: number } | null>(null);
  const [dropPad, setDropPad] = useState<string | null>(null);
  const [dropSlot, setDropSlot] = useState<number | null>(null);
  const [recentUploads, setRecentUploads] = useState<number[]>([]);
  const [waveStatus, setWaveStatus] = useState<{ slot: number; loading: boolean; error?: string } | null>(
    null,
  );
  const waveCache = useRef(new Map<number, AudioBuffer>());
  const waveRequest = useRef<AbortController | null>(null);
  const pendingAudition = useRef<number | null>(null);
  const auditioning = useRef(false);
  const rangeStart = useRef<number | null>(null);
  const focusRow = useRef(false);
  const scrollRow = useRef(false);
  const uploads = useRef(Promise.resolve());
  const uploadingSlot = useRef<number | null>(null);
  const activeTransfer = useRef<Promise<void> | null>(null);
  const followedSelection = useRef<typeof deviceSelection>(null);
  const { isConfirming, confirmOrRun } = useConfirmAction();

  useEffect(() => {
    if (isSoundsView && port) void loadSamples();
  }, [isSoundsView, port, loadSamples]);

  useEffect(() => {
    if (isSoundsView && !port && !listing && !offlineCatalog) {
      void ensureOfflineLoaded();
    }
  }, [isSoundsView, port, listing, offlineCatalog, ensureOfflineLoaded]);

  useEffect(() => {
    void port;
    setRecentUploads([]);
  }, [port]);

  useEffect(
    () =>
      realtimeBus.onServerEvent((event) => {
        if (event.type !== "upload" || event.stage !== "writing" || event.slot !== uploadingSlot.current)
          return;
        if (event.done !== undefined && event.total) setWritten({ done: event.done, total: event.total });
      }),
    [],
  );

  useEffect(() => {
    if (
      !isSoundsView ||
      !port ||
      !deviceSelection ||
      deviceSelection.project !== project ||
      deviceSelection === followedSelection.current
    )
      return;
    const { group, pad } = deviceSelection;
    const slot = pad ? pads[pad]?.sound : null;
    if (pad) selectPad(pad);
    else setGroup(group);
    followedSelection.current = deviceSelection;
    if (slot) {
      waveRequest.current?.abort();
      pendingAudition.current = null;
      setWaveStatus(null);
      scrollRow.current = true;
      setQuery("");
      setBank(Math.floor(slot / 100));
      setCursor(slot);
      setSelection([slot]);
      rangeStart.current = slot;
    }
  }, [deviceSelection, isSoundsView, pads, port, project, selectPad, setGroup]);

  const soundBySlot = useMemo(() => new Map(listing?.sounds.map((sound) => [sound.slot, sound])), [listing]);
  const selectedSounds = selection.flatMap((slot) => {
    const sound = soundBySlot.get(slot);
    return sound ? [sound] : [];
  });
  const selectedSet = new Set(selection);
  const targetsBySlot = useMemo(() => {
    const targets = new Map<number, string[]>();
    for (const entry of Object.values(pads)) {
      if (!entry.sound) continue;
      const labels = targets.get(entry.sound) ?? [];
      labels.push(entry.pad);
      targets.set(entry.sound, labels);
    }
    return targets;
  }, [pads]);
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term) {
      return [...soundBySlot.values()]
        .filter(
          (sound) =>
            sound.name.toLowerCase().includes(term) ||
            slotLabel(sound.slot).includes(term) ||
            String(sound.slot) === term,
        )
        .map((sound) => sound.slot);
    }
    const first = bankStart(bank);
    return Array.from({ length: bank * 100 + 100 - first }, (_, offset) => first + offset).filter(
      (slot) => !occupiedOnly || soundBySlot.has(slot),
    );
  }, [bank, occupiedOnly, query, soundBySlot]);
  const activeSound = rows.includes(cursor) ? soundBySlot.get(cursor) : undefined;
  const linkedPads = activeSound ? (targetsBySlot.get(activeSound.slot) ?? []) : [];
  const uploadedSlots = new Set(recentUploads);
  const percent = written ? Math.floor((written.done / written.total) * 100) : 0;
  const selectedOrActive = selectedSounds.length ? selectedSounds : activeSound ? [activeSound] : [];
  const selectedSlots = selectedOrActive.map((sound) => sound.slot);
  const activeWave = activeSound ? waveCache.current.get(activeSound.slot) : undefined;
  const activeWaveStatus = activeSound && waveStatus?.slot === activeSound.slot ? waveStatus : null;

  useEffect(() => {
    void listing;
    void port;
    waveRequest.current?.abort();
    waveCache.current.clear();
    setWaveStatus(null);
  }, [listing, port]);

  useEffect(() => {
    if (!isSoundsView) return;
    return () => {
      waveRequest.current?.abort();
      pendingAudition.current = null;
    };
  }, [isSoundsView]);

  function audition(slot: number) {
    if (!port || busy || !soundBySlot.has(slot)) return;
    pendingAudition.current = slot;
    if (auditioning.current) return;
    auditioning.current = true;
    void (async () => {
      try {
        while (pendingAudition.current !== null) {
          const next = pendingAudition.current;
          pendingAudition.current = null;
          const state = useStudioStore.getState();
          if (
            state.view !== "sounds" ||
            state.server?.connection.port !== port ||
            !state.server.connection.connected
          )
            break;
          await playSample(next, false);
        }
      } finally {
        auditioning.current = false;
      }
    })();
  }

  async function showWave() {
    if (!activeSound || activeWave || busy) return;
    waveRequest.current?.abort();
    const request = new AbortController();
    const { slot } = activeSound;
    waveRequest.current = request;
    setWaveStatus({ slot, loading: true });
    try {
      const wave = await readSampleWave(slot, request.signal);
      if (request.signal.aborted) return;
      const cache = waveCache.current;
      if (cache.size >= 12) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(slot, wave);
      setWaveStatus({ slot, loading: false });
    } catch (error) {
      if (!request.signal.aborted) {
        setWaveStatus({
          slot,
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      if (waveRequest.current === request) waveRequest.current = null;
    }
  }

  useEffect(() => {
    void rows;
    void deviceSelection;
    void listing;
    if (!focusRow.current && !scrollRow.current) return;
    const row = document.getElementById(`sample-library-${cursor}`);
    if (focusRow.current) row?.focus();
    if (scrollRow.current) row?.scrollIntoView?.({ block: "nearest" });
    focusRow.current = false;
    if (row) scrollRow.current = false;
  }, [cursor, rows, deviceSelection, listing]);

  function choose(slot: number, mode: SelectionMode, preview = true) {
    if (slot !== cursor) {
      waveRequest.current?.abort();
      setWaveStatus(null);
      pendingAudition.current = null;
      if (preview) audition(slot);
    }
    setCursor(slot);
    setRename(null);
    if (mode !== "range") rangeStart.current = slot;
    if (mode === "range") {
      const start = rows.indexOf(rangeStart.current ?? cursor);
      const end = rows.indexOf(slot);
      setSelection(
        rows
          .slice(Math.min(start < 0 ? end : start, end), Math.max(start, end) + 1)
          .filter((id) => soundBySlot.has(id)),
      );
    } else if (mode === "toggle" && soundBySlot.has(slot)) {
      setSelection((current) =>
        current.includes(slot) ? current.filter((id) => id !== slot) : [...current, slot],
      );
    } else {
      setSelection(soundBySlot.has(slot) ? [slot] : []);
    }
  }

  function selectBank(next: number, focus = true) {
    const first = bankStart(next);
    const last = next * 100 + 99;
    const firstVisible = occupiedOnly
      ? Array.from({ length: last - first + 1 }, (_, offset) => first + offset).find((slot) =>
          soundBySlot.has(slot),
        )
      : first;
    const nextSlot = firstVisible ?? first;
    if (focus && nextSlot === cursor && next === bank && !query) {
      document.getElementById(`sample-library-${nextSlot}`)?.focus();
    } else {
      focusRow.current = focus;
    }
    setQuery("");
    setBank(next);
    // Browsing categories should not make the EP-133 play; picking a sound still does.
    choose(nextSlot, "single", false);
  }

  function locate(slot: number, preview = true) {
    setQuery("");
    setOccupiedOnly(false);
    setBank(Math.floor(slot / 100));
    focusRow.current = true;
    choose(slot, "single", preview);
  }

  function run(label: string, operation: () => Promise<unknown>, refresh = false) {
    const device = useDeviceStore.getState();
    const connection = useStudioStore.getState().server?.connection;
    if (
      device.libraryBusy ||
      !port ||
      connection?.port !== port ||
      connection.simulated ||
      !connection.connected
    ) {
      return Promise.resolve();
    }
    device.setLibraryBusy(true);
    setFailure(false);
    setNotice("");
    setStatus(label);
    const transfer = (async () => {
      try {
        const result = await operation();
        if (result === "cancelled") setStatus("");
        else setStatus(t("操作完成", "Done"));
      } catch (cause) {
        setFailure(true);
        setStatus(cause instanceof Error ? cause.message : String(cause));
      } finally {
        if (refresh) await loadSamples();
        device.setLibraryBusy(false);
        activeTransfer.current = null;
      }
    })();
    activeTransfer.current = transfer;
    return transfer;
  }

  async function assign(slots: number[], target: DropTarget, expectedProject: number | null) {
    const labels = target.pad
      ? [target.pad]
      : target.group
        ? PAD_KEYS.map((key) => target.group + key)
        : [pad];
    if (expectedProject === null)
      throw new Error(t("请先读取真机工程。", "Read the active device project first."));
    try {
      for (const [index, slot] of slots.slice(0, labels.length).entries()) {
        const label = labels[index];
        if (label)
          await command("pad_set", { pad: label, project: expectedProject, settings: { sound: slot } });
      }
    } finally {
      await loadMap();
    }
  }

  function enqueue(files: File[], target: DropTarget) {
    if (!files.length || !port || !listing) return;
    const initial = target.slot ?? cursor;
    const expectedProject = project;
    uploads.current = uploads.current.then(async () => {
      await activeTransfer.current;
      await run(
        t("正在上传采样…", "Uploading samples…"),
        async () => {
          setRecentUploads([]);
          const occupied = new Set(useDeviceStore.getState().directory?.sounds.map((sound) => sound.slot));
          const free = Array.from({ length: 1000 - initial }, (_, offset) => initial + offset).filter(
            (slot) => !occupied.has(slot),
          );
          if (free.length < files.length)
            throw new Error(
              t("所选槽位之后没有足够的空槽。", "There are not enough free slots after the selected slot."),
            );
          const next = free[0];
          if (occupied.has(initial) && next !== undefined)
            setNotice(
              t(
                `${slotLabel(initial)} 已占用，上传到下一个空槽 ${slotLabel(next)}。`,
                `Slot ${slotLabel(initial)} is occupied; uploading to the next free slot, ${slotLabel(next)}.`,
              ),
            );
          const complete: number[] = [];
          try {
            for (const [index, file] of files.entries()) {
              const slot = free[index];
              if (slot === undefined) continue;
              uploadingSlot.current = slot;
              setWritten(null);
              setStatus(`${index + 1}/${files.length} · ${slotLabel(slot)} · ${file.name}`);
              try {
                await command("upload_sample", { ...(await encodeSampleFile(file)), slot, only_empty: true });
              } catch (cause) {
                throw new Error(
                  `${file.name} · ${complete.length}/${files.length}: ${cause instanceof Error ? cause.message : String(cause)}`,
                );
              }
              complete.push(slot);
              setRecentUploads([...complete]);
            }
          } finally {
            uploadingSlot.current = null;
            setWritten(null);
          }
          if (target.pad || target.group) await assign(complete, target, expectedProject);
          if (complete[0]) locate(complete[0], false);
        },
        true,
      );
    });
  }

  function drop(event: DragEvent, target: DropTarget) {
    event.preventDefault();
    event.stopPropagation();
    setDropPad(null);
    setDropSlot(null);
    const files = Array.from(event.dataTransfer.files);
    if (files.length) {
      enqueue(files, target);
      return;
    }
    if (busy || (!target.pad && !target.group)) return;
    const encoded = event.dataTransfer.getData(SAMPLE_DRAG_TYPE);
    if (!encoded) return;
    const slots = encoded
      .split(",")
      .map(Number)
      .filter((slot) => soundBySlot.has(slot));
    if (slots.length) void run(t("正在分配…", "Assigning…"), () => assign(slots, target, project));
  }

  function startRename(sound = activeSound) {
    if (!sound || busy) return;
    setRename({ slot: sound.slot, name: sound.name, previous: sound.name });
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, slot: number) {
    const direction = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (direction || event.key === "Home" || event.key === "End") {
      const row = event.currentTarget;
      const page = Math.max(1, Math.floor((row.parentElement?.clientHeight ?? 0) / (row.offsetHeight || 1)));
      const end =
        event.key === "Home" || (direction < 0 && (event.metaKey || event.ctrlKey))
          ? 0
          : event.key === "End" || (direction > 0 && (event.metaKey || event.ctrlKey))
            ? rows.length - 1
            : Math.min(
                rows.length - 1,
                Math.max(0, rows.indexOf(slot) + direction * (event.altKey ? page : 1)),
              );
      const next = rows[end];
      if (next && next !== cursor) {
        focusRow.current = true;
        choose(next, event.shiftKey ? "range" : "single");
      }
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      const next = bank + (event.key === "PageUp" ? -1 : 1);
      if (BANKS[next]) selectBank(next, true);
    } else if (event.key === " ") {
      audition(slot);
    } else if (event.key === "Enter" || event.key === "F2") {
      startRename(soundBySlot.get(slot));
    } else if (event.key === "ArrowLeft" && event.shiftKey && activeSound) {
      void run(t("正在分配…", "Assigning…"), () => assign([slot], {}, project));
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  function clickRow(event: MouseEvent<HTMLElement>, slot: number) {
    choose(slot, event.shiftKey ? "range" : event.metaKey || event.ctrlKey ? "toggle" : "single");
  }

  const locked = !port || !listing || loading || busy;
  const deleteKey = `sample-delete:${selectedSlots.join(",")}`;
  const canDelete = selectedOrActive.length > 0;
  const usedMb = (listing?.bytes ?? 0) / 1e6;
  const binderItems = BANKS.map((label, index) => ({
    value: String(index),
    label: zh ? (BANKS_ZH[index] ?? label) : label,
    range: `${bankStart(index)}–${index * 100 + 99}`,
    dark: index === 9,
  }));
  const offlineSamples = useMemo(() => {
    if (!offlineCatalog?.samples.length) return [];
    const term = query.trim().toLowerCase();
    const cats = BANK_CATEGORIES[bank] ?? [];
    return offlineCatalog.samples.filter((s) => {
      if (term) {
        return s.name.toLowerCase().includes(term) || s.category.toLowerCase().includes(term);
      }
      if (cats.length > 0) return cats.includes(s.category);
      return true;
    });
  }, [offlineCatalog, query, bank]);

  return (
    <div className="grid min-w-0 gap-3 text-xs xl:grid-cols-[minmax(0,1.55fr)_minmax(240px,0.85fr)]">
      <section className="min-w-0 space-y-2.5" aria-label={t("真机采样槽位", "Device sample slots")}>
        <div className="flex items-start gap-0">
          <div className="min-w-0 flex-1 overflow-hidden rounded-sm border border-te-ink bg-te-white shadow-te-stack">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-te-ink bg-te-orange px-3 py-1.5 text-te-white">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em]">
                  SAMPLE LIBRARY
                </span>
                {listing ? (
                  <span className="rounded-xs bg-te-ink/20 px-1.5 py-0.5 font-num text-[10px] font-bold tabular-nums">
                    {listing.occupied}/999
                  </span>
                ) : offlineCatalog?.samples.length && !port ? (
                  <span className="rounded-xs bg-te-ink/20 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase">
                    {t("内置 222 CC0 离线库", "222 CC0 OFFLINE")}
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <MemoryDial usedMb={usedMb} totalMb={128} tone="on-orange" size="sm" />
                <Button
                  type="button"
                  size="xs"
                  variant="ghost-dark"
                  aria-label={t("刷新采样库", "Refresh sample library")}
                  disabled={!port || loading || busy}
                  onClick={() => void loadSamples(true)}
                >
                  <RefreshCw size={12} />
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-b border-te-line-soft bg-te-plate px-2.5 py-1.5">
              <Input
                type="search"
                aria-label={t("搜索采样", "Search samples")}
                placeholder={t("搜索名称或槽位 001–999", "Search name or 001–999")}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSelection([]);
                  setRename(null);
                }}
                className="h-7 min-w-28 flex-1"
              />
              <Button
                type="button"
                size="sm"
                variant={occupiedOnly ? "dark" : "outline"}
                aria-pressed={occupiedOnly}
                onClick={() => setOccupiedOnly(!occupiedOnly)}
              >
                {t("隐藏空槽", "Hide empty slots")}
              </Button>
            </div>

            <div className="grid grid-cols-[3.25rem_minmax(8rem,1fr)_3.25rem_4.25rem] gap-2 border-b border-te-line-soft bg-te-plate/70 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-te-ink-2">
              <span>{t("槽位", "Slot")}</span>
              <span>{t("采样", "Sample")}</span>
              <span>{t("Pad", "Pad")}</span>
              <span className="text-right">{t("时长", "Len")}</span>
            </div>

            <section
              aria-label={t("采样列表", "Sample list")}
              className="thin-scroll max-h-[320px] min-h-[150px] overflow-y-auto divide-y divide-te-line-soft/50"
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes("Files") && port) event.preventDefault();
              }}
              onDrop={(event) => drop(event, {})}
            >
              {listing ? (
                rows.length ? (
                  rows.map((slot) => {
                    const sound = soundBySlot.get(slot);
                    const linked = targetsBySlot.get(slot) ?? [];
                    const isSelected = selectedSet.has(slot);
                    const isCurrent = cursor === slot;
                    return (
                      <PlainButton
                        id={`sample-library-${slot}`}
                        key={slot}
                        type="button"
                        tabIndex={cursor === slot || (rows[0] === slot && !rows.includes(cursor)) ? 0 : -1}
                        draggable={Boolean(sound && port)}
                        aria-label={`${slotLabel(slot)} ${sound?.name ?? t("空槽", "Empty slot")}`}
                        aria-pressed={isSelected}
                        title={linked.length ? `${slotLabel(slot)} · ${linked.join(", ")}` : slotLabel(slot)}
                        onClick={(event) => clickRow(event, slot)}
                        onDoubleClick={() => {
                          if (sound) startRename(sound);
                        }}
                        onKeyDown={(event) => onKeyDown(event, slot)}
                        onDragStart={(event) => {
                          if (!sound) return;
                          event.dataTransfer.setData(
                            SAMPLE_DRAG_TYPE,
                            (isSelected ? selectedSlots : [slot]).join(","),
                          );
                          event.dataTransfer.effectAllowed = "copy";
                        }}
                        onDragOver={(event) => {
                          if (!event.dataTransfer.types.includes("Files") || !port) return;
                          event.preventDefault();
                          setDropSlot(slot);
                        }}
                        onDragLeave={() => setDropSlot(null)}
                        onDrop={(event) => drop(event, { slot })}
                        className={`grid min-h-7 w-full grid-cols-[3.25rem_minmax(8rem,1fr)_3.25rem_4.25rem] items-center gap-2 px-2.5 text-left outline-none hover:bg-te-plate focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-te-orange ${
                          isSelected || dropSlot === slot
                            ? "bg-te-orange-soft/50 ring-1 ring-inset ring-te-orange"
                            : isCurrent
                              ? "bg-te-plate"
                              : ""
                        }`}
                      >
                        <span className="flex items-center gap-1.5 font-num text-[11px] font-semibold text-te-ink-2">
                          <span
                            aria-hidden="true"
                            className={`size-1.5 shrink-0 rounded-full ${
                              uploadedSlots.has(slot)
                                ? "bg-good"
                                : isSelected || isCurrent
                                  ? "bg-te-orange"
                                  : sound
                                    ? "bg-te-ink"
                                    : "bg-te-line-soft"
                            }`}
                          />
                          {slotLabel(slot)}
                        </span>
                        <span
                          className={
                            sound
                              ? "truncate font-mono text-[11px] font-medium uppercase text-te-ink"
                              : "truncate font-mono text-[11px] text-te-muted/65"
                          }
                        >
                          {sound?.name ?? t("空槽", "Empty slot")}
                        </span>
                        <span className="truncate font-num text-[10px] font-semibold text-te-ink-2">
                          {linked.join(" ")}
                        </span>
                        <span className="text-right font-num text-[10px] tabular-nums text-te-ink-2">
                          {sound?.seconds !== undefined
                            ? `${sound.seconds.toFixed(2)}s`
                            : sound
                              ? `${(sound.bytes / 1024).toFixed(1)}KB`
                              : "—"}
                        </span>
                      </PlainButton>
                    );
                  })
                ) : (
                  <p className="p-4 text-center font-mono text-xs text-te-muted">
                    {messages.device.noSamplesMatch}
                  </p>
                )
              ) : !loading && !port && offlineSamples.length > 0 ? (
                offlineSamples.map((sample, idx) => (
                  <PlainButton
                    key={sample.id}
                    type="button"
                    onClick={() => auditionOffline(sample.id)}
                    className="grid min-h-7 w-full grid-cols-[3.25rem_minmax(8rem,1fr)_3.25rem_4.25rem] items-center gap-2 px-2.5 text-left outline-none hover:bg-te-plate focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-te-orange cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 font-num text-[11px] font-semibold text-te-ink-2">
                      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-te-ink" />
                      {slotLabel(idx + 1)}
                    </span>
                    <span className="truncate font-mono text-[11px] font-medium uppercase text-te-ink">
                      {sample.name}
                    </span>
                    <span className="truncate font-mono text-[9.5px] uppercase text-te-muted">
                      {sample.category}
                    </span>
                    <span className="text-right font-num text-[10px] tabular-nums text-te-ink-2">
                      {sample.duration.toFixed(2)}s
                    </span>
                  </PlainButton>
                ))
              ) : (
                <p className="p-4 text-center font-mono text-xs text-te-muted">
                  {loading
                    ? messages.device.reading
                    : t("连接 EP‑133 以读取硬件采样槽位。", "Connect an EP-133 to read device sample slots.")}
                </p>
              )}
            </section>
          </div>

          <BinderTabs
            value={String(bank)}
            onValueChange={(val) => selectBank(Number(val))}
            items={binderItems}
            onDropOnTab={port ? (val, event) => drop(event, { slot: bankStart(Number(val)) }) : undefined}
            className="shrink-0 pt-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <FileInput
            value={[]}
            accept="audio/*,.wav,.aif,.aiff,.flac"
            multiple
            disabled={!port || !listing || loading}
            onValueChange={(files) => {
              if (files.length > 0) enqueue(files, {});
            }}
          >
            <FileInputTrigger className={buttonVariants({ variant: "primary" })}>
              <Upload size={13} />
              {t("上传", "Upload")}
            </FileInputTrigger>
          </FileInput>
          <Button
            type="button"
            variant="outline"
            disabled={locked || !activeSound}
            onClick={() => audition(cursor)}
          >
            <Play size={13} />
            {t("试听", "Audition")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={locked || !selectedOrActive.length}
            onClick={() =>
              void run(t("正在下载…", "Downloading…"), async () => {
                const result = await downloadSamples(selectedOrActive);
                if (result === "cancelled") return "cancelled";
                if (result === "failed") throw new Error(t("下载失败", "Download failed"));
              })
            }
          >
            <Download size={13} />
            {t("下载", "Download")}
            {selectedOrActive.length > 1 ? ` (${selectedOrActive.length})` : ""}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={locked || !activeSound}
            onClick={() => startRename()}
          >
            <Pencil size={13} />
            {t("重命名", "Rename")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={locked || !canDelete}
            aria-label={t("删除选中的采样", "Delete selected samples")}
            onClick={() =>
              confirmOrRun(deleteKey, () =>
                run(
                  t("正在删除…", "Deleting…"),
                  async () => {
                    for (const slot of selectedSlots) await command("delete_upload", { slot });
                    setSelection([]);
                  },
                  true,
                ),
              )
            }
          >
            <Trash2 size={13} />
            {isConfirming(deleteKey) ? t("确认删除", "Confirm delete") : t("删除", "Delete")}
          </Button>
          {selection.length > 1 && (
            <span className="font-mono text-[10px] text-te-muted">
              {t(`已选 ${selection.length} 个`, `${selection.length} selected`)}
            </span>
          )}
        </div>
        {rename && (
          <form
            className="flex flex-wrap items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!rename.name.trim()) return;
              void run(
                t("正在重命名…", "Renaming…"),
                async () => {
                  await command("sample_rename", {
                    slot: rename.slot,
                    name: rename.name.trim(),
                    expected_name: rename.previous,
                  });
                  setRename(null);
                },
                true,
              );
            }}
          >
            <Input
              autoFocus
              aria-label={t("采样新名称", "New sample name")}
              value={rename.name}
              onChange={(event) => setRename({ ...rename, name: event.target.value })}
              maxLength={16}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setRename(null);
                }
              }}
            />
            <Button type="submit" variant="dark" disabled={locked || !rename.name.trim()}>
              {t("保存名称", "Save name")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setRename(null)}>
              {messages.device.cancel}
            </Button>
          </form>
        )}
        {(status || error) && (
          <p
            role="status"
            className={`font-mono text-[10px] ${failure || error ? "text-te-red" : "text-te-muted"}`}
          >
            {error || status}
            {!error && written
              ? ` · ${
                  written.done < written.total
                    ? t(`写入 ${percent}%`, `writing ${percent}%`)
                    : t("正在 EP-133 上校验", "checking on the EP-133")
                }`
              : ""}
          </p>
        )}
        {written && (
          <div
            role="progressbar"
            aria-label={t("上传进度", "Upload progress")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1 w-full overflow-hidden rounded-full bg-te-line-soft"
          >
            <div className="h-full bg-te-orange transition-[width]" style={{ width: `${percent}%` }} />
          </div>
        )}
        {notice && <p className="font-mono text-[10px] text-te-muted">{notice}</p>}
      </section>
      <SampleLibraryInspector
        sound={activeSound}
        wave={activeWave}
        waveLoading={Boolean(activeWaveStatus?.loading)}
        waveError={activeWaveStatus?.error}
        onShowWave={() => void showWave()}
        pad={pads[pad]}
        selectedPad={pad}
        group={group}
        project={project}
        pads={pads}
        selection={selectedSlots}
        linkedPads={linkedPads}
        dropPad={dropPad}
        locked={locked}
        onGroup={setGroup}
        onLocatePad={selectPad}
        onPad={(label) => {
          selectPad(label, { read: Boolean(port) });
          const slot = pads[label]?.sound;
          if (slot) locate(slot);
        }}
        onDropTarget={setDropPad}
        onDrop={drop}
        onAssign={() => {
          const slot = activeSound?.slot ?? selectedSlots[0];
          if (slot) void run(t("正在分配…", "Assigning…"), () => assign([slot], {}, project));
        }}
        onAssignGroup={() =>
          void run(t("正在分配…", "Assigning…"), () => assign(selectedSlots, { group }, project))
        }
        onTrim={(start, end) => {
          if (project === null || !activeSound) return;
          void run(t("正在保存裁剪…", "Saving trim…"), async () => {
            await command("pad_trim", { project, pad, slot: activeSound.slot, start, end });
            await loadMap();
          });
        }}
      />
    </div>
  );
}
