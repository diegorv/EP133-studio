import { noteName } from "@ep133/core/device";
import { PlainButton } from "@ep133/ui/button";
import { Checkbox } from "@ep133/ui/checkbox";
import { Fader } from "@ep133/ui/fader";
import { Input } from "@ep133/ui/input";
import { Knob } from "@ep133/ui/knob";
import { SelectField } from "@ep133/ui/select";
import { Slider } from "@ep133/ui/slider";
import { useEffect, useRef, useState } from "react";
import type { DesignSchema, ParamSpec, SoundDesign, SourceInfo } from "@/api/types";
import { type DesignMutateOptions, defaultsOf } from "@/stores/designer-store";
import { useI18n } from "@/stores/i18n-store";

const CARD_CLS = "overflow-hidden rounded-sm border border-line bg-paper";
const CARD_HEAD_CLS =
  "flex items-center justify-between gap-2 border-b border-te-line-soft bg-te-plate px-2.5 py-1.5";
const CARD_TOGGLE_CLS =
  "inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-te-ink hover:text-te-orange cursor-pointer";
const MINI_BTN_CLS =
  "inline-flex items-center justify-center rounded-xs border border-line bg-te-white px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-te-ink hover:border-te-ink disabled:opacity-35 cursor-pointer";
const ADDER_SELECT_CLS = "h-6 rounded-xs border border-line bg-te-white px-1.5 text-[10px]";
const PARAM_ROW_CLS = "grid grid-cols-[minmax(104px,auto)_1fr_76px] items-center gap-2 py-0.5";
const PARAM_NAME_CLS = "font-mono text-[10px] tracking-[0.02em] text-te-ink-2";
const PARAM_SELECT_CLS = "h-6 min-w-0 rounded-xs border border-line bg-te-white px-1.5 text-[11px]";
const PARAM_VALUE_CLS =
  "truncate font-num font-mono text-[10px] tabular-nums text-te-muted hover:text-te-ink cursor-pointer";

function hzToNote(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) return "C0";
  return noteName(Math.round(69 + 12 * Math.log2(hz / 440)));
}

function toPosition(spec: ParamSpec, value: number): number {
  const low = spec.low ?? 0;
  const high = spec.high ?? 1;
  if (high <= low) return 0;
  if (spec.scale === "log" && low > 0) {
    return Math.log(Math.max(low, value) / low) / Math.log(high / low);
  }
  if (spec.scale === "log") {
    return Math.log1p(Math.max(0, value)) / Math.log1p(high);
  }
  return (value - low) / (high - low);
}

function fromPosition(spec: ParamSpec, position: number): number {
  const low = spec.low ?? 0;
  const high = spec.high ?? 1;
  const decimals = spec.decimals ?? 2;
  let value: number;
  if (spec.scale === "log" && low > 0) {
    value = low * (high / low) ** position;
  } else if (spec.scale === "log") {
    value = Math.expm1(position * Math.log1p(high));
  } else {
    value = low + position * (high - low);
  }
  return Number(Math.min(high, Math.max(low, value)).toFixed(decimals));
}

function formatSpecValue(spec: ParamSpec, value: number): string {
  const decimals = spec.decimals ?? 2;
  const text = Number(value).toFixed(decimals);
  const unit = spec.unit ? ` ${spec.unit}` : "";
  return spec.name === "pitch" && spec.unit === "Hz"
    ? `${text}${unit} · ${hzToNote(value)}`
    : `${text}${unit}`;
}

interface ParamRowProps {
  spec: ParamSpec;
  value: number | string | undefined;
  onChange: (next: number | string) => void;
}

function ParamRow({ spec, value, onChange }: ParamRowProps) {
  const { messages } = useI18n();
  const [editingExact, setEditingExact] = useState(false);
  const [exactText, setExactText] = useState("");
  const exactInputRef = useRef<HTMLInputElement | null>(null);
  const displayLabel = messages.sounds.controlLabels[spec.name] ?? spec.label;

  useEffect(() => {
    if (editingExact) {
      exactInputRef.current?.focus();
      exactInputRef.current?.select();
    }
  }, [editingExact]);

  if (spec.scale === "choice") {
    const choices = spec.choices ?? [];
    const current = value !== undefined ? String(value) : String(spec.default);
    return (
      <div className={PARAM_ROW_CLS} title={spec.help}>
        <span className={PARAM_NAME_CLS}>{displayLabel}</span>
        <SelectField
          aria-label={displayLabel}
          value={current}
          onValueChange={onChange}
          className={PARAM_SELECT_CLS}
          items={choices.map((itemValue) => ({ value: itemValue, label: itemValue }))}
        />
        <span className="text-right font-mono text-[10px] text-te-muted" />
      </div>
    );
  }

  const numValue = typeof value === "number" ? value : Number(spec.default) || 0;
  const low = spec.low ?? 0;
  const high = spec.high ?? 1;
  const pos = Math.round(Math.min(1, Math.max(0, toPosition(spec, numValue))) * 1000);

  const commitExact = (keep: boolean) => {
    setEditingExact(false);
    if (!keep) return;
    const parsed = Number(exactText);
    if (exactText.trim() !== "" && Number.isFinite(parsed)) {
      onChange(Math.min(high, Math.max(low, parsed)));
    }
  };

  return (
    <div className={PARAM_ROW_CLS} title={spec.help}>
      <span className={PARAM_NAME_CLS}>{displayLabel}</span>
      <Slider
        min={0}
        max={1000}
        value={pos}
        aria-label={displayLabel}
        onValueChange={(nextPos) => onChange(fromPosition(spec, nextPos / 1000))}
      />
      {editingExact ? (
        <Input
          ref={exactInputRef}
          variant="compact"
          type="number"
          step="any"
          aria-label={`${displayLabel} exact value`}
          value={exactText}
          onChange={(e) => setExactText(e.target.value)}
          onBlur={() => commitExact(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitExact(true);
            if (e.key === "Escape") commitExact(false);
          }}
          className="h-5 w-full rounded-xs border-te-orange bg-te-white px-1 text-right text-[10px]"
        />
      ) : (
        <PlainButton
          type="button"
          onDoubleClick={(e) => {
            e.preventDefault();
            setExactText(String(numValue));
            setEditingExact(true);
          }}
          title={`Double-click to type exact value (${low}–${high}${spec.unit ? ` ${spec.unit}` : ""})`}
          className={`${PARAM_VALUE_CLS} text-right`}
        >
          {formatSpecValue(spec, numValue)}
        </PlainButton>
      )}
    </div>
  );
}

interface ParamGroupProps {
  title: string;
  termId?: string;
  specs: ParamSpec[];
  target: Record<string, unknown>;
  onFieldChange: (name: string, val: number | string) => void;
  defaultFolded?: boolean;
  skip?: string[];
  headerExtra?: React.ReactNode;
}

function AdsrEnvelopeSvg({ target }: { target: Record<string, unknown> }) {
  const atk = Math.min(1, Math.max(0.02, Number(target.attack ?? 0.01) / 0.5));
  const hold = Math.min(1, Math.max(0, Number(target.hold ?? 0.02) / 0.5));
  const dec = Math.min(1, Math.max(0.05, Number(target.decay ?? 0.2) / 1.0));
  const sus = Math.min(1, Math.max(0, Number(target.sustain ?? 0)));
  const rel = Math.min(1, Math.max(0.05, Number(target.release ?? 0.05) / 1.0));

  const w = 220;
  const h = 44;
  const padX = 6;
  const topY = 6;
  const botY = h - 6;
  const span = w - padX * 2;
  const x0 = padX;
  const xA = x0 + atk * span * 0.22;
  const xH = xA + hold * span * 0.16;
  const xD = xH + dec * span * 0.28;
  const yS = botY - sus * (botY - topY);
  const xS = Math.max(xD + span * 0.14, w - padX - rel * span * 0.25);
  const xR = w - padX;

  const pts = [
    { x: x0, y: botY },
    { x: xA, y: topY },
    { x: xH, y: topY },
    { x: xD, y: yS },
    { x: xS, y: yS },
    { x: xR, y: botY },
  ];
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  return (
    <svg
      width="100%"
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="block rounded-xs border border-line bg-te-plate"
    >
      <path d={d} fill="none" stroke="var(--color-te-ink)" strokeWidth={1.25} />
      {pts.slice(1, 5).map((p, idx) => (
        <circle
          // biome-ignore lint/suspicious/noArrayIndexKey: the four envelope handles are a fixed list in a fixed order
          key={idx}
          cx={p.x}
          cy={p.y}
          r={2.5}
          fill="var(--color-te-white)"
          stroke={idx === 0 || idx === 3 ? "var(--color-te-orange)" : "var(--color-te-ink)"}
          strokeWidth={1.25}
        />
      ))}
    </svg>
  );
}

function ParamGroup({
  title,
  specs,
  target,
  onFieldChange,
  defaultFolded = false,
  skip = [],
  headerExtra,
}: ParamGroupProps) {
  const { messages } = useI18n();
  const [folded, setFolded] = useState(defaultFolded);
  const visibleSpecs = specs.filter((spec) => !skip.includes(spec.name));
  const displayTitle = messages.sounds.controlGroups[title] ?? title;
  const choiceSpecs = visibleSpecs.filter((spec) => spec.scale === "choice");
  const numericSpecs = visibleSpecs.filter((spec) => spec.scale !== "choice");
  const isFaderBank = title === "amp envelope" && numericSpecs.length >= 3;
  const useKnobBank = !isFaderBank && numericSpecs.length >= 2;
  const knobCap: "white" | "orange" | "ink" = title.includes("filter")
    ? "orange"
    : title.includes("lfo") || title.includes("effect")
      ? "ink"
      : "white";
  const knobAccent = knobCap === "ink" ? "ink" : "orange";

  return (
    <div className="border-t border-te-line-soft pt-2">
      <div className="flex w-full items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] text-te-ink-2">
        <PlainButton
          type="button"
          onClick={() => setFolded((f) => !f)}
          aria-expanded={!folded}
          className="inline-flex items-center gap-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] text-te-ink-2 hover:text-te-ink cursor-pointer"
        >
          <span>{folded ? "▸" : "▾"}</span>
          <span>{displayTitle}</span>
        </PlainButton>
        {headerExtra}
      </div>
      {!folded && (
        <div className="space-y-2 pt-1.5">
          {choiceSpecs.map((spec) => (
            <ParamRow
              key={spec.name}
              spec={spec}
              value={target[spec.name] as number | string | undefined}
              onChange={(next) => onFieldChange(spec.name, next)}
            />
          ))}

          {isFaderBank ? (
            <div className="space-y-2">
              <AdsrEnvelopeSvg target={target} />
              <div className="grid grid-cols-3 gap-2 pt-0.5 sm:grid-cols-6">
                {numericSpecs.map((spec) => {
                  const raw = target[spec.name];
                  const numValue = typeof raw === "number" ? raw : Number(spec.default) || 0;
                  const pos = Math.round(Math.min(1, Math.max(0, toPosition(spec, numValue))) * 1000);
                  const displayLabel = messages.sounds.controlLabels[spec.name] ?? spec.label;
                  return (
                    <Fader
                      key={spec.name}
                      min={0}
                      max={1000}
                      step={5}
                      value={pos}
                      trackHeight="sm"
                      labelPlacement="top"
                      label={displayLabel}
                      displayValue={formatSpecValue(spec, numValue)}
                      aria-label={displayLabel}
                      onValueChange={(nextPos) =>
                        onFieldChange(spec.name, fromPosition(spec, nextPos / 1000))
                      }
                    />
                  );
                })}
              </div>
            </div>
          ) : useKnobBank ? (
            <div className="grid grid-cols-2 gap-x-2 gap-y-2.5 pt-1 sm:grid-cols-3">
              {numericSpecs.map((spec) => {
                const raw = target[spec.name];
                const numValue = typeof raw === "number" ? raw : Number(spec.default) || 0;
                const pos = Math.round(Math.min(1, Math.max(0, toPosition(spec, numValue))) * 1000);
                const defaultNum = Number(spec.default) || 0;
                const defaultPos = Math.round(Math.min(1, Math.max(0, toPosition(spec, defaultNum))) * 1000);
                const displayLabel = messages.sounds.controlLabels[spec.name] ?? spec.label;
                return (
                  <Knob
                    key={spec.name}
                    size="sm"
                    cap={knobCap}
                    accent={knobAccent}
                    labelPlacement="top"
                    min={0}
                    max={1000}
                    step={5}
                    value={pos}
                    defaultValue={defaultPos}
                    label={displayLabel}
                    displayValue={formatSpecValue(spec, numValue)}
                    aria-label={displayLabel}
                    onValueChange={(nextPos) => onFieldChange(spec.name, fromPosition(spec, nextPos / 1000))}
                  />
                );
              })}
            </div>
          ) : (
            numericSpecs.map((spec) => (
              <ParamRow
                key={spec.name}
                spec={spec}
                value={target[spec.name] as number | string | undefined}
                onChange={(next) => onFieldChange(spec.name, next)}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

export interface DesignControlsProps {
  schema: DesignSchema;
  design: SoundDesign;
  sources: SourceInfo[];
  layerKeys: string[];
  effectKeys: string[];
  lfoKeys: Record<string, string[]>;
  onUpdate: (updater: (draft: SoundDesign) => void, options?: DesignMutateOptions) => void;
  onSoloLayer: (layerIndex: number) => void;
}

export function DesignControls({
  schema,
  design,
  sources,
  layerKeys,
  effectKeys,
  lfoKeys,
  onUpdate,
  onSoloLayer,
}: DesignControlsProps) {
  const { messages } = useI18n();
  const [collapsedCards, setCollapsedCards] = useState<Record<string, boolean>>({});
  const toggleCard = (key: string) => {
    setCollapsedCards((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const engineEntries = Object.entries(schema.engines);
  const effectEntries = Object.entries(schema.effects);

  const addLayer = (engine: string) => {
    const engSpec = schema.engines[engine];
    if (!engSpec || design.layers.length >= schema.max_layers) return;
    const base = defaultsOf(schema.layer);
    const params = defaultsOf(engSpec.params);
    onUpdate(
      (draft) => {
        draft.layers.push({
          engine,
          level: Number(base.level ?? 1),
          pan: Number(base.pan ?? 0),
          pitch: Number(base.pitch ?? 0),
          delay: Number(base.delay ?? 0),
          params,
          amp: defaultsOf(schema.amp) as SoundDesign["layers"][number]["amp"],
          pitch_env: defaultsOf(schema.pitch_env) as SoundDesign["layers"][number]["pitch_env"],
          filter: defaultsOf(schema.filter) as SoundDesign["layers"][number]["filter"],
          lfos: [],
        });
      },
      { structural: true, immediate: true },
    );
  };

  const moveItem = <T,>(arr: T[], keys: string[], index: number, delta: -1 | 1): string[] | null => {
    const other = index + delta;
    if (other < 0 || other >= arr.length) return null;
    const a = arr[index];
    const b = arr[other];
    const ka = keys[index];
    const kb = keys[other];
    if (a === undefined || b === undefined || !ka || !kb) return null;
    arr[index] = b;
    arr[other] = a;
    const nextKeys = [...keys];
    nextKeys[index] = kb;
    nextKeys[other] = ka;
    return nextKeys;
  };

  return (
    <div className="space-y-3">
      {/* Layers */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <h4 className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-muted">
            {messages.sounds.layersHeader} ({design.layers.length}/{schema.max_layers})
          </h4>
          {design.layers.length < schema.max_layers && (
            <SelectField
              aria-label="Add layer"
              value=""
              onValueChange={(value) => {
                if (value) addLayer(value);
              }}
              className={ADDER_SELECT_CLS}
              items={[
                { value: "", label: messages.sounds.addLayer },
                ...engineEntries.map(([value, spec]) => ({
                  value,
                  label: messages.sounds.engineLabels[value] ?? spec.label,
                })),
              ]}
            />
          )}
        </div>

        <div className="space-y-2">
          {design.layers.map((layer, index) => {
            const cardKey = layerKeys[index] ?? `layer-fallback-${layer.engine}-${layer.level}`;
            const engSpec = schema.engines[layer.engine] ?? { label: layer.engine, help: "", params: [] };
            const isCollapsed = Boolean(collapsedCards[cardKey]);
            const thisLayerLfoKeys = lfoKeys[cardKey] ?? [];
            const currentSource = typeof layer.params.source === "string" ? layer.params.source : "";
            const knownSource = sources.some((s) => s.id === currentSource);

            return (
              <section key={cardKey} className={CARD_CLS}>
                <div className={CARD_HEAD_CLS}>
                  <PlainButton type="button" onClick={() => toggleCard(cardKey)} className={CARD_TOGGLE_CLS}>
                    <span>{isCollapsed ? "▸" : "▾"}</span>
                    <span>
                      {index + 1} · {messages.sounds.engineLabels[layer.engine] ?? engSpec.label}
                    </span>
                  </PlainButton>
                  <div className="flex items-center gap-1">
                    <PlainButton
                      type="button"
                      title="Hear this layer on its own"
                      onClick={() => onSoloLayer(index)}
                      className={MINI_BTN_CLS}
                    >
                      {messages.sounds.solo}
                    </PlainButton>
                    <PlainButton
                      type="button"
                      title="Move up"
                      disabled={index === 0}
                      onClick={() => {
                        let nextKeys: string[] | null = null;
                        onUpdate(
                          (draft) => {
                            nextKeys = moveItem(draft.layers, layerKeys, index, -1);
                          },
                          {
                            structural: true,
                            immediate: true,
                            layerKeys: moveItem([...design.layers], layerKeys, index, -1) ?? layerKeys,
                          },
                        );
                        void nextKeys;
                      }}
                      className={MINI_BTN_CLS}
                    >
                      ↑
                    </PlainButton>
                    <PlainButton
                      type="button"
                      title="Move down"
                      disabled={index >= design.layers.length - 1}
                      onClick={() => {
                        onUpdate(
                          (draft) => {
                            moveItem(draft.layers, layerKeys, index, 1);
                          },
                          {
                            structural: true,
                            immediate: true,
                            layerKeys: moveItem([...design.layers], layerKeys, index, 1) ?? layerKeys,
                          },
                        );
                      }}
                      className={MINI_BTN_CLS}
                    >
                      ↓
                    </PlainButton>
                    <PlainButton
                      type="button"
                      title="Duplicate layer"
                      disabled={design.layers.length >= schema.max_layers}
                      onClick={() => {
                        onUpdate(
                          (draft) => {
                            if (draft.layers.length < schema.max_layers) {
                              draft.layers.splice(index + 1, 0, structuredClone(layer));
                            }
                          },
                          {
                            structural: true,
                            immediate: true,
                            layerKeys: [
                              ...layerKeys.slice(0, index + 1),
                              `layer-dup-${Date.now()}`,
                              ...layerKeys.slice(index + 1),
                            ],
                          },
                        );
                      }}
                      className={MINI_BTN_CLS}
                    >
                      ⧉
                    </PlainButton>
                    <PlainButton
                      type="button"
                      title="Remove layer"
                      disabled={design.layers.length <= 1}
                      onClick={() => {
                        onUpdate(
                          (draft) => {
                            if (draft.layers.length > 1) draft.layers.splice(index, 1);
                          },
                          {
                            structural: true,
                            immediate: true,
                            layerKeys: layerKeys.filter((_, i) => i !== index),
                          },
                        );
                      }}
                      className={MINI_BTN_CLS}
                    >
                      ✕
                    </PlainButton>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="space-y-2 px-2.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase text-te-muted">
                        {messages.sounds.engine}
                      </span>
                      <SelectField
                        aria-label={messages.sounds.engine}
                        title={engSpec.help}
                        value={layer.engine}
                        onValueChange={(nextEngine) => {
                          const nextSpec = schema.engines[nextEngine];
                          if (!nextSpec) return;
                          onUpdate(
                            (draft) => {
                              const target = draft.layers[index];
                              if (target) {
                                target.engine = nextEngine;
                                target.params = defaultsOf(nextSpec.params);
                              }
                            },
                            { structural: true, immediate: true },
                          );
                        }}
                        className={`${PARAM_SELECT_CLS} flex-1`}
                        items={engineEntries.map(([value, spec]) => ({
                          value,
                          label: messages.sounds.engineLabels[value] ?? spec.label,
                        }))}
                      />
                    </div>

                    {layer.engine === "sample" && (
                      <div className="flex items-center gap-1.5">
                        <span className="w-[74px] shrink-0 font-mono text-[10px] uppercase text-te-muted">
                          {messages.sounds.source}
                        </span>
                        <SelectField
                          aria-label={messages.sounds.source}
                          value={currentSource}
                          onValueChange={(val) => {
                            onUpdate(
                              (draft) => {
                                const target = draft.layers[index];
                                if (target) target.params.source = val;
                              },
                              { immediate: true },
                            );
                          }}
                          className={`${PARAM_SELECT_CLS} min-w-0 flex-1`}
                          items={[
                            ...(sources.length === 0 && !currentSource
                              ? [{ value: "", label: "No sources yet" }]
                              : []),
                            ...sources.map((src) => ({
                              value: src.id,
                              label: `${src.name} · ${src.seconds.toFixed(2)}s`,
                            })),
                            ...(currentSource && !knownSource
                              ? [{ value: currentSource, label: currentSource }]
                              : []),
                          ]}
                        />
                        <Input
                          variant="compact"
                          type="number"
                          min={1}
                          max={999}
                          aria-label="Source slot"
                          placeholder="slot"
                          title="Sample a device sound by slot (from latest backup)"
                          value={currentSource.startsWith("slot:") ? currentSource.slice(5) : ""}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (num >= 1 && num <= 999) {
                              onUpdate(
                                (draft) => {
                                  const target = draft.layers[index];
                                  if (target) target.params.source = `slot:${num}`;
                                },
                                { immediate: true },
                              );
                            }
                          }}
                          className="h-6 w-14 rounded-xs border border-line bg-te-white px-1 text-center text-[11px]"
                        />
                      </div>
                    )}

                    <ParamGroup
                      title="sound"
                      specs={engSpec.params}
                      target={layer.params}
                      skip={["source"]}
                      onFieldChange={(name, val) => {
                        onUpdate((draft) => {
                          const target = draft.layers[index];
                          if (target) target.params[name] = val;
                        });
                      }}
                    />

                    <ParamGroup
                      title="level · pitch"
                      specs={schema.layer}
                      target={layer as unknown as Record<string, unknown>}
                      onFieldChange={(name, val) => {
                        onUpdate((draft) => {
                          const target = draft.layers[index] as unknown as
                            | Record<string, unknown>
                            | undefined;
                          if (target) target[name] = val;
                        });
                      }}
                    />

                    <ParamGroup
                      title="amp envelope"
                      termId="adsr"
                      specs={schema.amp}
                      target={layer.amp as unknown as Record<string, unknown>}
                      onFieldChange={(name, val) => {
                        onUpdate((draft) => {
                          const target = draft.layers[index]?.amp as unknown as
                            | Record<string, unknown>
                            | undefined;
                          if (target) target[name] = val;
                        });
                      }}
                    />

                    <ParamGroup
                      title="pitch envelope"
                      specs={schema.pitch_env}
                      target={layer.pitch_env as unknown as Record<string, unknown>}
                      defaultFolded={layer.pitch_env.amount === 0}
                      onFieldChange={(name, val) => {
                        onUpdate((draft) => {
                          const target = draft.layers[index]?.pitch_env as unknown as
                            | Record<string, unknown>
                            | undefined;
                          if (target) target[name] = val;
                        });
                      }}
                    />

                    <ParamGroup
                      title="filter"
                      termId="filter"
                      specs={schema.filter}
                      target={layer.filter as unknown as Record<string, unknown>}
                      defaultFolded={layer.filter.type === "off"}
                      onFieldChange={(name, val) => {
                        onUpdate((draft) => {
                          const target = draft.layers[index]?.filter as unknown as
                            | Record<string, unknown>
                            | undefined;
                          if (target) target[name] = val;
                        });
                      }}
                    />

                    {layer.lfos.map((lfo, lfoIndex) => {
                      const lfoKey =
                        thisLayerLfoKeys[lfoIndex] ?? `${cardKey}-lfo-${lfo.target}-${lfo.shape}`;
                      return (
                        <ParamGroup
                          key={lfoKey}
                          title={`lfo ${lfoIndex + 1}`}
                          termId="lfo"
                          specs={schema.lfo}
                          target={lfo as unknown as Record<string, unknown>}
                          headerExtra={
                            <PlainButton
                              type="button"
                              title="Remove LFO"
                              onClick={() => {
                                const nextLayerLfoKeys = thisLayerLfoKeys.filter((_, li) => li !== lfoIndex);
                                onUpdate(
                                  (draft) => {
                                    draft.layers[index]?.lfos.splice(lfoIndex, 1);
                                  },
                                  {
                                    structural: true,
                                    immediate: true,
                                    lfoKeys: { ...lfoKeys, [cardKey]: nextLayerLfoKeys },
                                  },
                                );
                              }}
                              className={`${MINI_BTN_CLS} ml-auto`}
                            >
                              ✕
                            </PlainButton>
                          }
                          onFieldChange={(name, val) => {
                            onUpdate((draft) => {
                              const target = draft.layers[index]?.lfos[lfoIndex] as unknown as
                                | Record<string, unknown>
                                | undefined;
                              if (target) target[name] = val;
                            });
                          }}
                        />
                      );
                    })}

                    {layer.lfos.length < 3 && (
                      <PlainButton
                        type="button"
                        onClick={() => {
                          const nextLayerLfoKeys = [
                            ...thisLayerLfoKeys,
                            `lfo-${Date.now()}-${Math.random()}`,
                          ];
                          onUpdate(
                            (draft) => {
                              draft.layers[index]?.lfos.push(
                                defaultsOf(schema.lfo) as SoundDesign["layers"][number]["lfos"][number],
                              );
                            },
                            {
                              structural: true,
                              immediate: true,
                              lfoKeys: { ...lfoKeys, [cardKey]: nextLayerLfoKeys },
                            },
                          );
                        }}
                        className={MINI_BTN_CLS}
                      >
                        + lfo
                      </PlainButton>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {/* Effects */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <h4 className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-muted">
            {messages.sounds.effectsHeader} ({design.effects.length})
          </h4>
          <SelectField
            aria-label="Add effect"
            value=""
            onValueChange={(kind) => {
              const fxSpec = schema.effects[kind];
              if (!fxSpec) return;
              onUpdate(
                (draft) => {
                  draft.effects.push({ type: kind, ...defaultsOf(fxSpec.params) });
                },
                { structural: true, immediate: true },
              );
            }}
            className={ADDER_SELECT_CLS}
            items={[
              { value: "", label: messages.sounds.addEffect },
              ...effectEntries.map(([value, spec]) => ({
                value,
                label: messages.sounds.effectLabels[value] ?? spec.label,
              })),
            ]}
          />
        </div>

        <div className="space-y-2">
          {design.effects.map((effect, index) => {
            const cardKey = effectKeys[index] ?? `fx-fallback-${effect.type}`;
            const fxSpec = schema.effects[effect.type] ?? { label: effect.type, params: [] };
            const isCollapsed = Boolean(collapsedCards[cardKey]);

            return (
              <section key={cardKey} className={CARD_CLS}>
                <div className={CARD_HEAD_CLS}>
                  <PlainButton type="button" onClick={() => toggleCard(cardKey)} className={CARD_TOGGLE_CLS}>
                    <span>{isCollapsed ? "▸" : "▾"}</span>
                    <span>
                      {index + 1} · {messages.sounds.effectLabels[effect.type] ?? fxSpec.label}
                    </span>
                  </PlainButton>
                  <div className="flex items-center gap-1">
                    <PlainButton
                      type="button"
                      title="Earlier in chain"
                      disabled={index === 0}
                      onClick={() => {
                        onUpdate(
                          (draft) => {
                            moveItem(draft.effects, effectKeys, index, -1);
                          },
                          {
                            structural: true,
                            immediate: true,
                            effectKeys: moveItem([...design.effects], effectKeys, index, -1) ?? effectKeys,
                          },
                        );
                      }}
                      className={MINI_BTN_CLS}
                    >
                      ↑
                    </PlainButton>
                    <PlainButton
                      type="button"
                      title="Later in chain"
                      disabled={index >= design.effects.length - 1}
                      onClick={() => {
                        onUpdate(
                          (draft) => {
                            moveItem(draft.effects, effectKeys, index, 1);
                          },
                          {
                            structural: true,
                            immediate: true,
                            effectKeys: moveItem([...design.effects], effectKeys, index, 1) ?? effectKeys,
                          },
                        );
                      }}
                      className={MINI_BTN_CLS}
                    >
                      ↓
                    </PlainButton>
                    <PlainButton
                      type="button"
                      title="Remove effect"
                      onClick={() => {
                        onUpdate(
                          (draft) => {
                            draft.effects.splice(index, 1);
                          },
                          {
                            structural: true,
                            immediate: true,
                            effectKeys: effectKeys.filter((_, i) => i !== index),
                          },
                        );
                      }}
                      className={MINI_BTN_CLS}
                    >
                      ✕
                    </PlainButton>
                  </div>
                </div>
                {!isCollapsed && (
                  <div className="space-y-1 px-2.5 py-2">
                    {fxSpec.params.map((spec) => (
                      <ParamRow
                        key={spec.name}
                        spec={spec}
                        value={effect[spec.name]}
                        onChange={(val) => {
                          onUpdate((draft) => {
                            const target = draft.effects[index];
                            if (target) target[spec.name] = val;
                          });
                        }}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {/* Sample & Device Settings */}
      <div className="space-y-2">
        <h4 className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-te-muted">
          {messages.sounds.sampleDeviceHeader}
        </h4>

        <section className={CARD_CLS}>
          <div className={CARD_HEAD_CLS}>
            <PlainButton type="button" onClick={() => toggleCard("sample-card")} className={CARD_TOGGLE_CLS}>
              <span>{collapsedCards["sample-card"] ? "▸" : "▾"}</span>
              <span>{messages.sounds.sampleCard}</span>
            </PlainButton>
          </div>
          {!collapsedCards["sample-card"] && (
            <div className="space-y-1 px-2.5 py-2">
              {schema.design.map((spec) =>
                spec.name === "stereo" ? (
                  <div key={spec.name} className={PARAM_ROW_CLS} title={spec.help}>
                    <span className={PARAM_NAME_CLS}>{messages.sounds.controlLabels.stereo ?? "stereo"}</span>
                    <Checkbox
                      aria-label={messages.sounds.controlLabels.stereo ?? "stereo"}
                      checked={Boolean(design.stereo)}
                      onCheckedChange={(checked) => {
                        onUpdate((draft) => {
                          draft.stereo = Boolean(checked);
                        });
                      }}
                    />
                    <span className={`${PARAM_VALUE_CLS} text-right`}>{messages.sounds.stereoNote}</span>
                  </div>
                ) : (
                  <ParamRow
                    key={spec.name}
                    spec={spec}
                    value={(design as unknown as Record<string, number | string>)[spec.name]}
                    onChange={(val) => {
                      onUpdate((draft) => {
                        (draft as unknown as Record<string, number | string>)[spec.name] = val;
                      });
                    }}
                  />
                ),
              )}
            </div>
          )}
        </section>

        <section className={CARD_CLS}>
          <div className={CARD_HEAD_CLS}>
            <PlainButton
              type="button"
              onClick={() => toggleCard("instrument-card")}
              className={CARD_TOGGLE_CLS}
            >
              <span>{collapsedCards["instrument-card"] ? "▸" : "▾"}</span>
              <span>{messages.sounds.onDeviceCard}</span>
            </PlainButton>
          </div>
          {!collapsedCards["instrument-card"] && (
            <div className="space-y-1 px-2.5 py-2">
              {schema.instrument.map((spec) => {
                if ((spec.name === "bpm" || spec.name === "bars") && design.instrument.tempo !== "bpm") {
                  return null;
                }
                if (spec.name === "root") {
                  return (
                    <div
                      key={spec.name}
                      className={PARAM_ROW_CLS}
                      title="What the device treats as the sound's own note. 'auto' detects it."
                    >
                      <span className={`${PARAM_NAME_CLS} flex items-center gap-1`}>
                        <span>{messages.sounds.rootNote}</span>
                      </span>
                      <SelectField
                        aria-label={messages.sounds.rootNote}
                        value={String(design.instrument.root)}
                        onValueChange={(raw) => {
                          const nextRoot = /^\d+$/.test(raw) ? Number(raw) : (raw as "auto" | "none");
                          onUpdate((draft) => {
                            draft.instrument.root = nextRoot;
                          });
                        }}
                        className={PARAM_SELECT_CLS}
                        items={[
                          { value: "auto", label: messages.sounds.rootAuto },
                          { value: "none", label: messages.sounds.rootNone },
                          ...Array.from({ length: 73 }, (_, i) => ({
                            value: String(i + 24),
                            label: noteName(i + 24),
                          })),
                        ]}
                      />
                      <span className="text-right font-mono text-[10px] text-te-muted" />
                    </div>
                  );
                }
                return (
                  <ParamRow
                    key={spec.name}
                    spec={spec}
                    value={(design.instrument as unknown as Record<string, number | string>)[spec.name]}
                    onChange={(val) => {
                      onUpdate(
                        (draft) => {
                          (draft.instrument as unknown as Record<string, number | string>)[spec.name] = val;
                        },
                        { immediate: spec.name === "tempo" },
                      );
                    }}
                  />
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
