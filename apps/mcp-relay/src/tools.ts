export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const MCP_INSTRUCTIONS = `Control koko.133studio running live in the user's browser (koii-wasm + Web Audio Sample Bank + Chrome Web MIDI) over Remote MCP.
Changes made by tools update the open Studio UI in real time and drive the connected EP-133 hardware (or the built-in browser simulator when no hardware is attached).

Pattern notation:
  @bpm 96            optional tempo (default 120), @swing 50-75, @grid 1/16 (default), @map name = target
  kick:  x...x...x...x...      one character = one step (16th note); spaces and | are ignored
  snare: ....x.......x...      x hit (100), X accent (127), o ghost (50), 1-9 level, . rest, - hold previous
  hat:   x.x.                  a shorter track repeats if it divides the pattern length
  bass:  x..x..x.x-..x...      pitched track: needs a channel target (e.g. ch2) and a notes line
  bass notes: C1 C1 Eb1 G0     each hit takes the next note (cycles); chords: C3+Eb3+G3; C4 = 60

Sounds: kit aliases (kick, snare, hat, oh, clap, rim, ride, perc ... see show_kit), pads (A., A0, AEnter, A1-A9, B.., C.., D..), MIDI notes (36), or chN for pitched notes on MIDI channel N.
Songs/arrangements: "intro x2, verse x4, verse+bassline x4, outro" (a+b layers patterns).

Browser Sample Bank: use list_sample_bank to see built-in CC0/MIT kits and 222 samples, select_kit to switch kits, and assign_pad_sample to audition/map samples onto pads immediately without hardware.

Workflow: check_pattern to validate without sound, play to listen (loop=true keeps looping and a new play switches seamlessly at the end of the current pass), save_pattern / save_song to persist in the browser workspace and refresh the live grid UI.

Sound design: designs are JSON (layers -> filters/envelopes -> effects -> instrument settings). Start from sound_presets / design_sound(preset=...), tweak values, explore with vary_sound / morph_sounds, and use upload_design or make_kit when USB EP-133 is connected.`;

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  // Workspace / MIDI
  {
    name: "status",
    description:
      "Return the live browser Studio connection state, active MIDI port, current playback status, library count, and sample bank kit.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_midi_ports",
    description: "List Web MIDI output ports discovered by the user's browser.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "connect",
    description:
      "Connect the browser Studio to the EP-133 (auto-detected if port omitted), a named Web MIDI port, or \"simulator\" for pure browser audio.",
    inputSchema: {
      type: "object",
      properties: {
        port: { type: ["string", "null"], description: "MIDI port name, \"simulator\", or null to auto-detect." },
        channel: { type: "integer", minimum: 1, maximum: 16, default: 1 },
      },
    },
  },
  {
    name: "disconnect",
    description: "Stop playback and close the active Web MIDI / simulator connection in the browser.",
    inputSchema: { type: "object", properties: {} },
  },

  // Composition / Playback
  {
    name: "check_pattern",
    description:
      "Validate pattern notation without playing it. Returns normalized tracks, pads, MIDI notes, beat grouping, or line/column errors.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "Pattern notation text." },
      },
      required: ["text"],
    },
  },
  {
    name: "play",
    description:
      "Play a pattern text, saved pattern/song name, layered pattern (\"drums+bass\"), or arrangement string on the live browser Studio.",
    inputSchema: {
      type: "object",
      properties: {
        what: { type: "string", description: "Pattern text, saved name, layer expression, or arrangement." },
        repeat: { type: "integer", minimum: 1, default: 1 },
        loop: { type: "boolean", default: false },
        bpm: { type: ["integer", "null"] },
        now: { type: "boolean", default: false, description: "Switch immediately instead of queueing for next pass." },
      },
      required: ["what"],
    },
  },
  {
    name: "stop",
    description: "Stop playback immediately in the browser Studio.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "audition",
    description:
      "Trigger a single hit on a sound name, pad (e.g. \"kick\", \"A7\", \"36\"), or pitched channel target with optional note.",
    inputSchema: {
      type: "object",
      properties: {
        sound: { type: "string" },
        velocity: { type: "integer", minimum: 1, maximum: 127, default: 100 },
        note: { type: ["string", "null"] },
      },
      required: ["sound"],
    },
  },
  {
    name: "save_pattern",
    description:
      "Validate and save a pattern into the browser Studio library and immediately load it into the live Step Grid UI.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        text: { type: "string" },
      },
      required: ["name", "text"],
    },
  },
  {
    name: "save_song",
    description: "Save an arrangement of saved patterns as a song in the browser Studio library.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        arrangement: { type: "string" },
        bpm: { type: ["integer", "null"] },
      },
      required: ["name", "arrangement"],
    },
  },
  {
    name: "show",
    description: "Inspect a saved pattern's text and parsed structure, or a saved song's arrangement.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
      },
      required: ["name"],
    },
  },
  {
    name: "list_library",
    description: "List all saved patterns and songs in the browser Studio library.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "delete",
    description: "Delete a saved pattern or song from the browser Studio library.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
      },
      required: ["name"],
    },
  },
  {
    name: "set_alias",
    description: "Bind a sound alias (e.g. \"cowbell\" -> \"A7\" or \"bass\" -> \"ch2\") in the browser Studio kit.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        target: { type: "string" },
      },
      required: ["name", "target"],
    },
  },
  {
    name: "remove_alias",
    description: "Remove a custom sound alias in the browser Studio kit.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
      },
      required: ["name"],
    },
  },
  {
    name: "show_kit",
    description: "Show every pad's MIDI note, default Project 1 sound name, and active aliases.",
    inputSchema: { type: "object", properties: {} },
  },

  // Device Hardware / Pads
  {
    name: "list_device_sounds",
    description: "List samples stored on the connected EP-133 hardware (slots 1–999) over Web MIDI SysEx.",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: ["string", "null"] },
        refresh: { type: "boolean", default: false },
      },
    },
  },
  {
    name: "get_pads",
    description: "Read pads from the open EP-133 project over Web MIDI SysEx (optionally filtered by group A–D or single pad).",
    inputSchema: {
      type: "object",
      properties: {
        group: { type: ["string", "null"] },
        pad: { type: ["string", "null"] },
      },
    },
  },
  {
    name: "set_pad",
    description:
      "Update a pad on the connected EP-133 hardware. Note: browser Web MIDI currently supports assigning sample slot (`sound` 1–999).",
    inputSchema: {
      type: "object",
      properties: {
        pad: { type: "string" },
        sound: { type: ["integer", "null"] },
        channel: { type: ["string", "null"] },
        mode: { type: ["string", "null"] },
        level: { type: ["integer", "null"] },
        attack: { type: ["integer", "null"] },
        release: { type: ["integer", "null"] },
        pan: { type: ["integer", "null"] },
        project: { type: ["integer", "null"] },
      },
      required: ["pad"],
    },
  },
  {
    name: "undo_pad_change",
    description: "Undo the most recent set_pad change on hardware (requires local desktop backend support if unavailable in browser).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "open_project",
    description: "Switch the active EP-133 project (1–9) over USB (if supported by the active browser/desktop transport).",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "integer", minimum: 1, maximum: 9 },
      },
      required: ["project"],
    },
  },
  {
    name: "play_sample",
    description: "Audition a raw sample slot on the EP-133 hardware (if supported by the active transport).",
    inputSchema: {
      type: "object",
      properties: {
        slot: { type: "integer", minimum: 1, maximum: 999 },
      },
      required: ["slot"],
    },
  },

  // Sound Designer
  {
    name: "sound_presets",
    description: "List built-in synth preset names by category and available kit styles.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "sound_design_schema",
    description: "Return all synth engines, effects, parameters, ranges, and defaults.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "design_sound",
    description: "Create/render a sound design from a preset or partial design JSON and return audio analysis & device summary.",
    inputSchema: {
      type: "object",
      properties: {
        design: { type: ["object", "string", "null"] },
        preset: { type: ["string", "null"] },
      },
    },
  },
  {
    name: "vary_sound",
    description: "Generate parameter variations of an existing sound design JSON.",
    inputSchema: {
      type: "object",
      properties: {
        design: { type: ["object", "string"] },
        amount: { type: "number", default: 0.3 },
        locks: { type: ["array", "null"], items: { type: "string" } },
        count: { type: "integer", default: 4 },
        seed: { type: ["integer", "null"] },
      },
      required: ["design"],
    },
  },
  {
    name: "morph_sounds",
    description: "Interpolate between two sound designs (`a` and `b`) at blend factor `t` (0..1).",
    inputSchema: {
      type: "object",
      properties: {
        a: { type: ["object", "string"] },
        b: { type: ["object", "string"] },
        t: { type: "number", default: 0.5 },
      },
      required: ["a", "b"],
    },
  },
  {
    name: "save_design",
    description: "Save a sound design into the browser Studio design library.",
    inputSchema: {
      type: "object",
      properties: {
        design: { type: "object" },
        name: { type: ["string", "null"] },
      },
      required: ["design"],
    },
  },
  {
    name: "list_designs",
    description: "List saved sound designs and recorded/loaded audio sources in the browser Studio.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "upload_design",
    description: "Render a sound design to 46,875 Hz 16-bit WAV and upload it to an EP-133 slot over Web MIDI SysEx.",
    inputSchema: {
      type: "object",
      properties: {
        design: { type: ["object", "string"] },
        slot: { type: ["integer", "null"] },
      },
      required: ["design"],
    },
  },
  {
    name: "make_kit",
    description:
      "Generate a 12-pad drum kit in a style (808, 909, lofi, acoustic, industrial, glitch), optionally uploading to the EP-133 over Web MIDI.",
    inputSchema: {
      type: "object",
      properties: {
        style: { type: "string", default: "808" },
        upload: { type: "boolean", default: false },
        first_slot: { type: ["integer", "null"] },
      },
    },
  },
  {
    name: "kit_status",
    description: "Check progress of a kit/slice batch upload started by make_kit.",
    inputSchema: { type: "object", properties: {} },
  },

  // Browser Sample Bank
  {
    name: "list_sample_bank",
    description:
      "List built-in browser kits, current active kit, pad sample overrides, and available CC0/MIT samples (optionally filtered by category or search).",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: ["string", "null"], description: "kick | snare | hat | clap | perc | bass | chord | fx" },
        search: { type: ["string", "null"] },
      },
    },
  },
  {
    name: "select_kit",
    description: "Switch the active browser 48-pad CC0/MIT sample kit in the Studio audio engine.",
    inputSchema: {
      type: "object",
      properties: {
        kit_id: { type: "string" },
      },
      required: ["kit_id"],
    },
  },
  {
    name: "assign_pad_sample",
    description: "Assign a built-in browser sample ID to a pad (e.g. \"A.\") or pass null sample_id to clear the override.",
    inputSchema: {
      type: "object",
      properties: {
        pad: { type: "string" },
        sample_id: { type: ["string", "null"] },
      },
      required: ["pad"],
    },
  },
];

const TOOL_MAP = new Map<string, McpToolDefinition>(MCP_TOOLS.map((t) => [t.name, t]));

export function getMcpTool(name: string): McpToolDefinition | undefined {
  return TOOL_MAP.get(name);
}
