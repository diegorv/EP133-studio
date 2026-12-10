import type { Invoke, PortList } from "./create-web-midi";
import type { SendQueue } from "./send-queue";

export type PortType = "input" | "output";
export type PortState = "connected" | "disconnected";
export type PortConnection = "open" | "closed";

export interface PortRegistryDeps {
  invoke: Invoke;
  createChannel(): { onmessage: (bytes: number[]) => void };
  log(message: string): void;
  queue: SendQueue;
}

interface PortStateChangeEvent extends Event {
  port?: MidiPort;
}

export abstract class MidiPort extends EventTarget {
  readonly type: PortType;
  readonly id: string;
  name: string;
  readonly manufacturer = "";
  readonly version = "";
  state: PortState = "connected";
  connection: PortConnection = "closed";
  private opening: Promise<this> | undefined;
  protected readonly deps: PortRegistryDeps;

  constructor(type: PortType, id: string, name: string, deps: PortRegistryDeps) {
    super();
    this.type = type;
    this.id = id;
    this.name = name;
    this.deps = deps;
  }

  open(): Promise<this> {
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

  async close(): Promise<this> {
    if (this.connection !== "open") return this;
    this.connection = "closed";
    await this.deps.invoke(
      this.type === "input" ? "midi_close_input" : "midi_close_output",
      { id: this.id },
    );
    return this;
  }

  protected abstract openPort(): Promise<unknown>;
}

export class MidiInputPort extends MidiPort {
  #handler: ((event: Event) => void) | null = null;

  constructor(id: string, name: string, deps: PortRegistryDeps) {
    super("input", id, name, deps);
  }

  protected openPort(): Promise<unknown> {
    const channel = this.deps.createChannel();
    channel.onmessage = (bytes) => {
      const event = new Event("midimessage") as Event & { data: Uint8Array };
      event.data = new Uint8Array(bytes);
      this.dispatchEvent(event);
    };
    return this.deps.invoke("midi_open_input", { id: this.id, onMessage: channel });
  }

  get onmidimessage(): ((event: Event) => void) | null {
    return this.#handler;
  }

  set onmidimessage(handler: ((event: Event) => void) | null) {
    if (this.#handler) this.removeEventListener("midimessage", this.#handler);
    this.#handler = typeof handler === "function" ? handler : null;
    if (this.#handler) {
      this.addEventListener("midimessage", this.#handler);
      void this.open().catch(() => {});
    }
  }
}

export class MidiOutputPort extends MidiPort {
  constructor(id: string, name: string, deps: PortRegistryDeps) {
    super("output", id, name, deps);
  }

  protected openPort(): Promise<unknown> {
    return this.deps.invoke("midi_open_output", { id: this.id });
  }

  send(data: ArrayLike<number>, timestamp?: number): void {
    if (this.state !== "connected") {
      throw new DOMException("MIDI port is disconnected", "InvalidStateError");
    }
    this.deps.queue.send(this.id, Array.from(data), timestamp);
  }

  clear(): void {
    this.deps.queue.clear(this.id);
  }
}

export class MidiAccess extends EventTarget {
  sysexEnabled: boolean;
  readonly inputs = new Map<string, MidiInputPort>();
  readonly outputs = new Map<string, MidiOutputPort>();

  constructor(sysexEnabled: boolean) {
    super();
    this.sysexEnabled = sysexEnabled;
  }

  fill(ports: Iterable<MidiPort>): void {
    this.inputs.clear();
    this.outputs.clear();
    for (const port of ports) {
      if (port.state !== "connected") continue;
      if (port instanceof MidiInputPort) this.inputs.set(port.id, port);
      else if (port instanceof MidiOutputPort) this.outputs.set(port.id, port);
    }
  }
}

export interface PortRegistry {
  registerAccess(access: MidiAccess): void;
  applyPortList(list: PortList): void;
}

export function createPortRegistry(deps: PortRegistryDeps): PortRegistry {
  const ports = new Map<string, MidiPort>();
  // Weak refs: an access the caller dropped must be collectable, and a dead ref is
  // pruned on the next list.
  const accesses = new Set<WeakRef<MidiAccess>>();

  const dispatch = (port: MidiPort, target: EventTarget): void => {
    const event = new Event("statechange") as PortStateChangeEvent;
    event.port = port;
    target.dispatchEvent(event);
  };

  const applyPortList = (list: PortList): void => {
    const changed: MidiPort[] = [];
    const seen = new Set<string>();

    const applyType = (type: PortType, items: { id: string; name: string }[]): void => {
      for (const { id, name } of items) {
        const key = `${type}:${id}`;
        seen.add(key);
        const port = ports.get(key);
        if (!port) {
          const created =
            type === "input"
              ? new MidiInputPort(id, name, deps)
              : new MidiOutputPort(id, name, deps);
          ports.set(key, created);
          changed.push(created);
          deps.log(`port ${type} appeared id=${id} name="${name}"`);
          continue;
        }
        if (port.name !== name) {
          deps.log(`port ${type} renamed id=${id} name="${port.name}" -> "${name}"`);
          port.name = name;
        }
        if (port.state !== "connected") {
          port.state = "connected";
          changed.push(port);
          deps.log(`port ${type} appeared id=${id} name="${port.name}"`);
        }
      }
    };

    applyType("input", list.inputs);
    applyType("output", list.outputs);

    for (const [key, port] of ports) {
      if (!seen.has(key) && port.state === "connected") {
        port.state = "disconnected";
        changed.push(port);
        deps.log(`port ${port.type} disappeared id=${port.id} name="${port.name}"`);
      }
    }

    const live: MidiAccess[] = [];
    for (const ref of accesses) {
      const access = ref.deref();
      if (access) live.push(access);
      else accesses.delete(ref);
    }

    for (const access of live) access.fill(ports.values());

    // The port hears about its own change first, then every access; the maps are
    // already current when either handler runs.
    for (const port of changed) {
      dispatch(port, port);
      for (const access of live) dispatch(port, access);
    }
  };

  return {
    registerAccess(access) {
      accesses.add(new WeakRef(access));
    },
    applyPortList,
  };
}
