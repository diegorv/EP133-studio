// Web MIDI for WKWebView, backed by the midir commands in src/main.rs. Implements only what
// apps/studio uses: requestMIDIAccess, inputs/outputs maps, statechange on MIDIAccess,
// midimessage (listener and onmidimessage), open/close, send(bytes, timestamp) and clear().
(() => {
  if (window.top !== window) return;

  const POLL_MS = 1000;
  const STATS_MS = 5000;

  const log = (message) =>
    window.__TAURI__.core.invoke("log_lines", { lines: [`[tauri-poc] ${message}`] }).catch(() => {});

  addEventListener("DOMContentLoaded", () => {
    const message =
      `webview probe: isSecureContext=${window.isSecureContext} locks=${Boolean(navigator.locks)} ` +
      `Worker=${typeof Worker} WebAssembly=${typeof WebAssembly} ` +
      `nativeWebMidi=${nativeWebMidi} ua=${navigator.userAgent}`;
    log(message);
  });

  const nativeWebMidi = Boolean(navigator.requestMIDIAccess);
  if (nativeWebMidi) return;

  const invoke = (command, args) => window.__TAURI__.core.invoke(command, args);

  const ports = new Map();
  const accesses = new Set();
  let pollTimer;

  class PortShim extends EventTarget {
    constructor(type, id, name) {
      super();
      this.type = type;
      this.id = id;
      this.name = name;
      this.manufacturer = "";
      this.version = "";
      this.state = "connected";
      this.connection = "closed";
      this.opening = undefined;
    }

    open() {
      if (this.connection === "open") return Promise.resolve(this);
      this.opening ??= this.openPort()
        .then(() => {
          this.connection = "open";
          return this;
        })
        .finally(() => {
          this.opening = undefined;
        });
      return this.opening;
    }

    async close() {
      if (this.connection !== "open") return this;
      this.connection = "closed";
      await invoke(this.type === "input" ? "midi_close_input" : "midi_close_output", { id: this.id });
      return this;
    }
  }

  class InputShim extends PortShim {
    #handler = null;

    constructor(id, name) {
      super("input", id, name);
    }

    openPort() {
      const channel = new window.__TAURI__.core.Channel();
      channel.onmessage = (bytes) => {
        const event = new Event("midimessage");
        event.data = new Uint8Array(bytes);
        this.dispatchEvent(event);
      };
      return invoke("midi_open_input", { id: this.id, onMessage: channel });
    }

    get onmidimessage() {
      return this.#handler;
    }

    set onmidimessage(handler) {
      if (this.#handler) this.removeEventListener("midimessage", this.#handler);
      this.#handler = typeof handler === "function" ? handler : null;
      if (this.#handler) {
        this.addEventListener("midimessage", this.#handler);
        this.open().catch(() => {});
      }
    }
  }

  // One queue for all outputs: each batch is one invoke, so messages reach Rust in send() order.
  let queue = [];
  let pumping = false;
  const stats = { batches: 0, messages: 0, bytes: 0, rttTotal: 0, rttMax: 0 };

  async function pump() {
    pumping = true;
    while (queue.length > 0) {
      const batch = queue;
      queue = [];
      const now = performance.now();
      const messages = batch.map((m) =>
        m.clear
          ? { id: m.id, clear: true }
          : { id: m.id, bytes: m.bytes, atMs: m.timestamp ? performance.timeOrigin + m.timestamp : null },
      );
      try {
        await invoke("midi_send", { messages, sentMs: performance.timeOrigin + now });
      } catch (error) {
        console.error("[midi bridge] send failed", error);
      }
      const rtt = performance.now() - now;
      stats.batches += 1;
      stats.messages += messages.length;
      stats.bytes += batch.reduce((sum, m) => sum + (m.bytes?.length ?? 0), 0);
      stats.rttTotal += rtt;
      stats.rttMax = Math.max(stats.rttMax, rtt);
    }
    pumping = false;
  }

  function enqueue(message) {
    queue.push(message);
    if (!pumping) pump();
  }

  setInterval(async () => {
    if (stats.batches === 0) return;
    const { batches, messages, bytes, rttTotal, rttMax } = stats;
    Object.assign(stats, { batches: 0, messages: 0, bytes: 0, rttTotal: 0, rttMax: 0 });
    const timing = await invoke("midi_stats").catch(() => null);
    const describe = (label, t) =>
      t?.count
        ? ` ${label}=${t.count} ${label}Avg=${(t.totalUs / t.count / 1000).toFixed(2)}ms ${label}Max=${(t.maxUs / 1000).toFixed(2)}ms`
        : "";
    const lateText = describe("late", timing?.scheduled) + describe("ipc", timing?.ipc);
    log(
      `bridge ${STATS_MS / 1000}s: batches=${batches} messages=${messages} bytes=${bytes} ` +
        `invokeAvg=${(rttTotal / batches).toFixed(2)}ms invokeMax=${rttMax.toFixed(2)}ms${lateText}`,
    );
  }, STATS_MS);

  class OutputShim extends PortShim {
    constructor(id, name) {
      super("output", id, name);
    }

    openPort() {
      return invoke("midi_open_output", { id: this.id });
    }

    send(data, timestamp) {
      if (this.state !== "connected") throw new DOMException("MIDI port is disconnected", "InvalidStateError");
      enqueue({ id: this.id, bytes: Array.from(data), timestamp });
    }

    clear() {
      queue = queue.filter((m) => m.id !== this.id || !m.timestamp);
      enqueue({ id: this.id, clear: true });
    }
  }

  class AccessShim extends EventTarget {
    constructor(sysex) {
      super();
      this.sysexEnabled = sysex;
      this.inputs = new Map();
      this.outputs = new Map();
      this.fill();
    }

    fill() {
      this.inputs.clear();
      this.outputs.clear();
      for (const port of ports.values()) {
        if (port.state === "connected") (port.type === "input" ? this.inputs : this.outputs).set(port.id, port);
      }
    }
  }

  async function refresh() {
    const list = await invoke("midi_ports");
    const changed = [];
    const seen = new Set();
    for (const [type, items, Shim] of [
      ["input", list.inputs, InputShim],
      ["output", list.outputs, OutputShim],
    ]) {
      for (const { id, name } of items) {
        const key = `${type}:${id}`;
        seen.add(key);
        const port = ports.get(key);
        if (!port) {
          const created = new Shim(id, name);
          ports.set(key, created);
          changed.push(created);
          log(`port ${type} appeared id=${id} name="${name}"`);
        } else {
          if (port.name !== name) {
            log(`port ${type} renamed id=${id} name="${port.name}" -> "${name}"`);
            port.name = name;
          }
          if (port.state !== "connected") {
            port.state = "connected";
            changed.push(port);
            log(`port ${type} appeared id=${id} name="${port.name}"`);
          }
        }
      }
    }
    for (const [key, port] of ports) {
      if (!seen.has(key) && port.state === "connected") {
        port.state = "disconnected";
        changed.push(port);
        log(`port ${port.type} disappeared id=${port.id} name="${port.name}"`);
      }
    }
    for (const access of accesses) {
      access.fill();
      for (const port of changed) {
        const event = new Event("statechange");
        event.port = port;
        access.dispatchEvent(event);
      }
    }
  }

  navigator.requestMIDIAccess = async (options = {}) => {
    await refresh();
    const access = new AccessShim(Boolean(options.sysex));
    accesses.add(access);
    pollTimer ??= setInterval(() => refresh().catch(() => {}), POLL_MS);
    return access;
  };
})();
