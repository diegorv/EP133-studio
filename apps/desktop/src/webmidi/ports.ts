import type { Invoke, PortFailure, PortList } from "./create-web-midi";
import type { SendQueue } from "./send-queue";

export type PortType = "input" | "output";
export type PortState = "connected" | "disconnected";
export type PortConnection = "open" | "closed" | "pending";

/** How long a send failure keeps an output disconnected while a list still shows it: two polls. */
export const SEND_FAILURE_HOLD_MS = 2000;

/** The text of an invoke or port-source failure, for a DOMException message. */
export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface PortRegistryDeps {
  invoke: Invoke;
  createChannel(): { onmessage: (bytes: number[]) => void };
  /** The page's monotonic clock in milliseconds, for the send-failure hold. */
  clock: { now(): number };
  log(message: string): void;
  queue: SendQueue;
  native: NativeConnections;
}

interface PortDescriptor {
  type: PortType;
  id: string;
  name: string;
  state: PortState;
  /** Bumped on every state change so a deferred reopen can tell it was overtaken. */
  generation: number;
}

interface PortStateChangeEvent extends Event {
  port?: MidiPort;
}

interface InputSink {
  readonly id: string;
  readonly connection: PortConnection;
  deliver(bytes: number[]): void;
}

interface NativeConnection {
  type: PortType;
  id: string;
  open: boolean;
  /** Port objects that hold this connection: one file handle for Rust, many objects. */
  holders: number;
  opening?: Promise<void>;
  closing?: Promise<void>;
  /** A release emptied the holders while an open was in flight; close once it settles. */
  closeDeferred: boolean;
  channel?: { onmessage: (bytes: number[]) => void };
  subscribers: Set<InputSink>;
}

export interface NativeConnections {
  acquire(type: PortType, id: string): Promise<void>;
  release(type: PortType, id: string): Promise<void>;
  /** The acquisition in flight for an id (close wait and open), so the send pump can wait for it. */
  pendingOpen(type: PortType, id: string): Promise<void> | undefined;
  /** Re-invokes the native open for a port that came back, even if the record still looks open. */
  reopen(type: PortType, id: string): Promise<void>;
  holders(type: PortType, id: string): number;
  /** Closes the native connection if no object holds it any more. */
  closeIfUnheld(type: PortType, id: string): Promise<void>;
  addInputSink(sink: InputSink): void;
  removeInputSink(sink: InputSink): void;
}

// Rust keeps one connection per port id (`midi_open_input`/`midi_open_output` insert
// into a map keyed by id, so a second open replaces the first), while every access
// needs its own port objects. This record is the single native connection for a
// type and id, reference counted by the port objects that have it open. It is kept
// separate from the per-access objects because 49 reopens through it and 50 marks
// every access's object for an id disconnected.
export function createNativeConnections(
  deps: Pick<PortRegistryDeps, "invoke" | "createChannel">,
): NativeConnections {
  const records = new Map<string, NativeConnection>();

  const recordFor = (type: PortType, id: string): NativeConnection => {
    const key = `${type}:${id}`;
    let record = records.get(key);
    if (!record) {
      record = {
        type,
        id,
        open: false,
        holders: 0,
        closeDeferred: false,
        subscribers: new Set(),
      };
      records.set(key, record);
    }
    return record;
  };

  const fanOut = (record: NativeConnection, bytes: number[]): void => {
    for (const sink of record.subscribers) sink.deliver(bytes);
  };

  // `opening` covers the wait for a native close in flight as well as the open command,
  // so the send pump holds messages for the whole acquisition: Rust rejects a message
  // for an id that is not open yet.
  const trackOpening = (record: NativeConnection, opening: Promise<void>): void => {
    record.opening = opening;
    // The next acquire must see the failure, not a settled promise.
    void opening.then(
      () => {
        if (record.opening === opening) record.opening = undefined;
      },
      () => {
        if (record.opening === opening) record.opening = undefined;
      },
    );
  };

  const startOpen = (record: NativeConnection): Promise<void> => {
    const opening = (async () => {
      // A failed close must not wedge every later open on this id.
      while (record.closing) await record.closing.catch(() => {});
      const channel = record.type === "input" ? deps.createChannel() : undefined;
      if (channel) channel.onmessage = (bytes) => fanOut(record, bytes);
      await deps.invoke(
        record.type === "input" ? "midi_open_input" : "midi_open_output",
        record.type === "input" ? { id: record.id, onMessage: channel } : { id: record.id },
      );
      record.open = true;
      record.channel = channel;
    })();
    trackOpening(record, opening);
    return opening;
  };

  // A returning port reopens even when the record still says `open`: Rust lost the
  // connection before the unplug (39), so reusing the record would leave the object
  // pointing at a dead handle. Rust replaces an existing entry for the id.
  const startReopen = (record: NativeConnection): Promise<void> => {
    const opening = (async () => {
      while (record.closing) await record.closing.catch(() => {});
      // Mark the record closed while the fresh open runs so an object that opens
      // during the reopen waits for it instead of reusing the pre-unplug connection.
      record.open = false;
      const previous = record.channel;
      if (previous) previous.onmessage = () => {};
      record.channel = undefined;
      const channel = record.type === "input" ? deps.createChannel() : undefined;
      if (channel) channel.onmessage = (bytes) => fanOut(record, bytes);
      await deps.invoke(
        record.type === "input" ? "midi_open_input" : "midi_open_output",
        record.type === "input" ? { id: record.id, onMessage: channel } : { id: record.id },
      );
      record.open = true;
      record.channel = channel;
    })();
    trackOpening(record, opening);
    return opening;
  };

  const closeRecord = async (record: NativeConnection): Promise<void> => {
    record.open = false;
    record.subscribers.clear();
    const channel = record.channel;
    record.channel = undefined;
    // A payload already in flight from the old channel must not reach a new one.
    if (channel) channel.onmessage = () => {};
    const closing = deps
      .invoke(record.type === "input" ? "midi_close_input" : "midi_close_output", {
        id: record.id,
      })
      .then(() => undefined);
    record.closing = closing;
    try {
      await closing;
    } finally {
      if (record.closing === closing) record.closing = undefined;
    }
  };

  return {
    async acquire(type, id) {
      const record = recordFor(type, id);
      for (;;) {
        if (record.open) {
          record.holders += 1;
          return;
        }
        if (record.opening) {
          await record.opening;
          continue;
        }
        break;
      }
      await startOpen(record);
      record.holders += 1;
    },

    async release(type, id) {
      const record = recordFor(type, id);
      if (record.holders <= 0) return;
      record.holders -= 1;
      if (record.holders > 0) return;
      if (record.opening) {
        // Closing now would race the open: Rust could end up with a fresh
        // connection that no object holds. closeIfUnheld decides after it settles.
        record.closeDeferred = true;
        return;
      }
      record.closeDeferred = false;
      await closeRecord(record);
    },

    reopen(type, id) {
      const record = recordFor(type, id);
      // Several accesses can return in one pass, and a port can leave and come back
      // while an earlier reopen is still in flight: one open command per id.
      return record.opening ?? startReopen(record);
    },

    holders(type, id) {
      return records.get(`${type}:${id}`)?.holders ?? 0;
    },

    async closeIfUnheld(type, id) {
      const record = records.get(`${type}:${id}`);
      if (!record) return;
      if (record.opening) await record.opening.catch(() => {});
      if (record.holders > 0) {
        record.closeDeferred = false;
        return;
      }
      if (!record.open && !record.closeDeferred) return;
      record.closeDeferred = false;
      await closeRecord(record);
    },

    addInputSink(sink) {
      recordFor("input", sink.id).subscribers.add(sink);
    },

    removeInputSink(sink) {
      records.get(`input:${sink.id}`)?.subscribers.delete(sink);
    },

    pendingOpen(type, id) {
      return records.get(`${type}:${id}`)?.opening;
    },
  };
}

/** One access's pending port object while the factory reopens its id. */
export interface PendingReturn {
  readonly promise: Promise<MidiPort>;
  settle(opened: boolean, error?: unknown): Promise<void>;
  /** The port went away again: stay pending and let a waiting open() resolve. */
  drop(): void;
}

export abstract class MidiPort extends EventTarget {
  readonly type: PortType;
  readonly id: string;
  name: string;
  readonly manufacturer = "";
  readonly version = "";
  state: PortState = "connected";
  connection: PortConnection = "closed";
  protected readonly sysexEnabled: boolean;
  protected readonly deps: PortRegistryDeps;
  #wanted = false;
  #holding = false;
  #opening: Promise<this> | undefined;
  /** The first throw after a disconnect is logged, so a dead port cannot fill the log. */
  #throwLogged = false;
  #returning?: {
    promise: Promise<MidiPort>;
    resolve: (port: MidiPort) => void;
    reject: (error: unknown) => void;
  };

  constructor(
    type: PortType,
    id: string,
    name: string,
    sysexEnabled: boolean,
    deps: PortRegistryDeps,
  ) {
    super();
    this.type = type;
    this.id = id;
    this.name = name;
    this.sysexEnabled = sysexEnabled;
    this.deps = deps;
  }

  open(): Promise<this> {
    if (this.connection === "open") return Promise.resolve(this);
    if (this.connection === "pending") {
      // The UA reopens a pending port before it fires statechange; open() waits for
      // that reopen. Without one in flight (35's disconnected open), it is already done.
      return (this.#returning?.promise as Promise<this> | undefined) ?? Promise.resolve(this);
    }
    this.#wanted = true;
    if (this.#opening) return this.#opening;
    if (this.state === "disconnected") {
      // The spec resolves open() on a disconnected port into "pending" without asking
      // the system, so the Studio's post-open state check can report the unplug.
      this.connection = "pending";
      return Promise.resolve(this);
    }
    const opening = this.#runOpen();
    this.#opening = opening;
    // Clear only this run's marker: a later open() may have started a fresh run while
    // this one was releasing a cancelled open.
    void opening.then(
      () => {
        if (this.#opening === opening) this.#opening = undefined;
      },
      () => {
        if (this.#opening === opening) this.#opening = undefined;
      },
    );
    return opening;
  }

  async #runOpen(): Promise<this> {
    if (!this.#holding) {
      this.#holding = true;
      try {
        await this.deps.native.acquire(this.type, this.id);
      } catch (error) {
        this.#holding = false;
        throw new DOMException(describeError(error), "NotAllowedError");
      }
    }
    if (!this.#wanted) {
      // close() ran while the native open was in flight; never expose this object
      // as open, and drop the reference so the native connection is not leaked.
      // A fresh open() must not reuse this run while it waits for the close command.
      this.#opening = undefined;
      await this.#releaseHeld();
      return this;
    }
    // The port list may have dropped this id while the native open was in flight; the
    // object then takes the pending path, so a returning port reopens it.
    this.connection = this.state === "disconnected" ? "pending" : "open";
    this.onOpen();
    return this;
  }

  async close(): Promise<this> {
    this.#wanted = false;
    if (this.connection === "closed") return this;
    this.connection = "closed";
    await this.#releaseHeld();
    return this;
  }

  /** The port list dropped this id: an open object becomes pending, keeping its reference. */
  prepareForDisconnect(): void {
    if (this.connection === "open") this.connection = "pending";
    // A send that throws on the new disconnect is evidence for the log, once.
    this.#throwLogged = false;
  }

  /** True for the first throw of a disconnect, false for the ones that follow it. */
  protected firstThrowAfterDisconnect(): boolean {
    if (this.#throwLogged) return false;
    this.#throwLogged = true;
    return true;
  }

  /**
   * The port list shows this id again: a pending object waits for the shared reopen.
   * The returned handle settles after that open, or drops when the port goes again.
   */
  beginReopen(): PendingReturn | undefined {
    if (this.connection !== "pending") return undefined;
    let resolve!: (port: MidiPort) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<MidiPort>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const deferred = { promise, resolve, reject };
    this.#returning = deferred;
    // Nothing may call open() while the port waits; an unobserved rejection is not an error.
    void promise.catch(() => {});
    return {
      promise,
      settle: (opened, error) => this.#settleReturn(deferred, opened, error),
      drop: () => {
        if (this.#returning === deferred) this.#returning = undefined;
        deferred.resolve(this);
      },
    };
  }

  async #settleReturn(
    deferred: {
      promise: Promise<MidiPort>;
      resolve: (port: MidiPort) => void;
      reject: (error: unknown) => void;
    },
    opened: boolean,
    error?: unknown,
  ): Promise<void> {
    if (this.connection === "pending" && this.state === "connected") {
      if (opened && !this.#holding) {
        // 35's disconnected open left this object pending without a native reference.
        // The open it needs can fail too (a newer return joined a reopen that an earlier
        // departure dropped): that is a failed reopen for this object.
        this.#holding = true;
        try {
          await this.deps.native.acquire(this.type, this.id);
        } catch (acquireError) {
          this.#holding = false;
          opened = false;
          error = acquireError;
        }
      }
      if (opened) {
        this.connection = "open";
        this.onOpen();
      } else {
        this.connection = "closed";
        await this.#releaseHeld();
      }
    }
    if (this.#returning?.promise === deferred.promise) this.#returning = undefined;
    if (opened) deferred.resolve(this);
    else deferred.reject(new DOMException(describeError(error), "NotAllowedError"));
  }

  async #releaseHeld(): Promise<void> {
    if (!this.#holding) return;
    this.#holding = false;
    this.onRelease();
    await this.deps.native.release(this.type, this.id);
  }

  protected onOpen(): void {}
  protected onRelease(): void {}
}

export class MidiInputPort extends MidiPort implements InputSink {
  #handler: ((event: Event) => void) | null = null;

  constructor(id: string, name: string, sysexEnabled: boolean, deps: PortRegistryDeps) {
    super("input", id, name, sysexEnabled, deps);
  }

  deliver(bytes: number[]): void {
    if (this.connection !== "open") return;
    // The spec masks SysEx silently for an access that did not ask for it.
    if (bytes[0] === 0xf0 && !this.sysexEnabled) return;
    const event = new Event("midimessage") as Event & { data: Uint8Array };
    event.data = new Uint8Array(bytes);
    this.dispatchEvent(event);
  }

  protected onOpen(): void {
    this.deps.native.addInputSink(this);
  }

  protected onRelease(): void {
    this.deps.native.removeInputSink(this);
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
  constructor(id: string, name: string, sysexEnabled: boolean, deps: PortRegistryDeps) {
    super("output", id, name, sysexEnabled, deps);
  }

  send(data: ArrayLike<number>, timestamp?: number): void {
    const bytes = Array.from(data);
    // The spec checks SysEx permission before the port's state, so a disconnected
    // output of a sysex:false access reports NotAllowedError, not InvalidStateError.
    if (!this.sysexEnabled && bytes.includes(0xf0)) {
      throw new DOMException("SysEx is not enabled for this MIDI access", "NotAllowedError");
    }
    if (this.state !== "connected") {
      // The Studio swallows this throw, so its first occurrence is the only evidence a port
      // died mid-stream. Later throws on the same disconnect stay silent.
      if (this.firstThrowAfterDisconnect()) {
        this.deps.log(`output send rejected id=${this.id}: port disconnected`);
      }
      throw new DOMException("MIDI port is disconnected", "InvalidStateError");
    }
    if (this.connection === "closed") void this.open().catch(() => {});
    this.deps.queue.send(this.id, bytes, timestamp);
  }

  clear(): void {
    this.deps.queue.clear(this.id);
  }
}

export class MidiAccess extends EventTarget {
  sysexEnabled: boolean;
  readonly inputs = new Map<string, MidiInputPort>();
  readonly outputs = new Map<string, MidiOutputPort>();
  // Every object this access has seen, including disconnected ones: within an
  // access an id always maps to the same object across an unplug and replug.
  readonly #objects = new Map<string, MidiPort>();

  constructor(sysexEnabled: boolean) {
    super();
    this.sysexEnabled = sysexEnabled;
  }

  portFor(type: PortType, id: string): MidiPort | undefined {
    return this.#objects.get(`${type}:${id}`);
  }

  refresh(descriptors: Iterable<PortDescriptor>, deps: PortRegistryDeps): void {
    const all = [...descriptors];
    for (const descriptor of all) {
      const key = `${descriptor.type}:${descriptor.id}`;
      let port = this.#objects.get(key);
      if (!port) {
        port =
          descriptor.type === "input"
            ? new MidiInputPort(descriptor.id, descriptor.name, this.sysexEnabled, deps)
            : new MidiOutputPort(descriptor.id, descriptor.name, this.sysexEnabled, deps);
        this.#objects.set(key, port);
      }
      port.name = descriptor.name;
      port.state = descriptor.state;
    }

    this.inputs.clear();
    this.outputs.clear();
    for (const descriptor of all) {
      if (descriptor.state !== "connected") continue;
      const port = this.#objects.get(`${descriptor.type}:${descriptor.id}`)!;
      if (port instanceof MidiInputPort) this.inputs.set(descriptor.id, port);
      else if (port instanceof MidiOutputPort) this.outputs.set(descriptor.id, port);
    }
  }
}

export interface PortRegistry {
  /** The native record, for the tickets that reopen or fail ports across accesses. */
  native: NativeConnections;
  registerAccess(access: MidiAccess): void;
  applyPortList(list: PortList): void;
  /** Applies one `midi_send` failure record: a `send` kind disconnects a connected output. */
  applySendFailure(failure: PortFailure): void;
}

export function createPortRegistry(deps: PortRegistryDeps): PortRegistry {
  const { native } = deps;
  const ports = new Map<string, PortDescriptor>();
  // Weak refs: an access the caller dropped must be collectable, and a dead ref is
  // pruned on the next list.
  const accesses = new Set<WeakRef<MidiAccess>>();
  // A send failure's hold, as an expiry on the page's clock. While it runs, a list that
  // still shows the id changes nothing for it, so one failed send cannot flap the port
  // back on the next poll.
  const holdUntil = new Map<string, number>();

  const liveAccesses = (): MidiAccess[] => {
    const live: MidiAccess[] = [];
    for (const ref of accesses) {
      const access = ref.deref();
      if (access) live.push(access);
      else accesses.delete(ref);
    }
    return live;
  };

  const dispatch = (port: MidiPort, target: EventTarget): void => {
    const event = new Event("statechange") as PortStateChangeEvent;
    event.port = port;
    target.dispatchEvent(event);
  };

  // The same transition a list's disappearance makes, for one output id: maps first, then
  // open objects to pending, then each object's event on the object and on its access.
  const markOutputFailed = (descriptor: PortDescriptor): void => {
    const { id, type } = descriptor;
    descriptor.state = "disconnected";
    descriptor.generation += 1;
    holdUntil.set(`${type}:${id}`, deps.clock.now() + SEND_FAILURE_HOLD_MS);
    deps.log(`port ${type} failed id=${id} name="${descriptor.name}"`);
    const live = liveAccesses();
    for (const access of live) access.refresh(ports.values(), deps);
    for (const access of live) access.portFor(type, id)?.prepareForDisconnect();
    for (const access of live) {
      const port = access.portFor(type, id);
      if (!port) continue;
      dispatch(port, port);
      dispatch(port, access);
    }
  };

  interface ReturnEntry {
    access: MidiAccess;
    port: MidiPort;
    pending: PendingReturn;
  }

  interface Reopen {
    descriptor: PortDescriptor;
    generation: number;
    entries: ReturnEntry[];
  }

  const settleReturn = async (
    descriptor: PortDescriptor,
    generation: number,
    entries: ReturnEntry[],
    outcome: { opened: boolean; error?: unknown },
  ): Promise<void> => {
    const { type, id } = descriptor;
    // The id can disappear (or disappear and return again) while the open is held:
    // generation moves on, so this return leaves its objects pending and fires nothing.
    // A reopen nobody holds any more (its holders closed meanwhile) must still be closed,
    // or the next open of this id would reuse a connection made before the unplug.
    if (descriptor.state !== "connected" || descriptor.generation !== generation) {
      for (const { pending } of entries) pending.drop();
      await native.closeIfUnheld(type, id);
      return;
    }
    if (outcome.opened) {
      for (const { pending } of entries) await pending.settle(true);
      deps.log(`port ${type} reopened id=${id}`);
    } else {
      for (const { pending } of entries) await pending.settle(false, outcome.error);
      deps.log(`port ${type} reopen failed id=${id}: ${describeError(outcome.error)}`);
    }
    await native.closeIfUnheld(type, id);
    // Each object was settled before its own event, which names its own object.
    for (const { port, access } of entries) {
      dispatch(port, port);
      dispatch(port, access);
    }
  };

  const applyPortList = (list: PortList): void => {
    const changed: PortDescriptor[] = [];
    const seen = new Set<string>();

    const applyType = (type: PortType, items: { id: string; name: string }[]): void => {
      for (const { id, name } of items) {
        const key = `${type}:${id}`;
        seen.add(key);
        const descriptor = ports.get(key);
        if (!descriptor) {
          const created: PortDescriptor = { type, id, name, state: "connected", generation: 0 };
          ports.set(key, created);
          changed.push(created);
          deps.log(`port ${type} appeared id=${id} name="${name}"`);
          continue;
        }
        // A send failure's hold overrides a list that still shows the id: no event, no log,
        // no state change. A list without the id ends the hold instead, below.
        const held = holdUntil.get(key);
        if (held !== undefined) {
          if (descriptor.state !== "connected" && deps.clock.now() < held) continue;
          holdUntil.delete(key);
        }
        if (descriptor.name !== name) {
          deps.log(`port ${type} renamed id=${id} name="${descriptor.name}" -> "${name}"`);
          descriptor.name = name;
        }
        if (descriptor.state !== "connected") {
          descriptor.state = "connected";
          descriptor.generation += 1;
          changed.push(descriptor);
          deps.log(`port ${type} appeared id=${id} name="${descriptor.name}"`);
        }
      }
    };

    applyType("input", list.inputs);
    applyType("output", list.outputs);

    for (const [key, descriptor] of ports) {
      if (seen.has(key)) continue;
      // The port is gone from the list: an ordinary vanished port, no longer held.
      holdUntil.delete(key);
      if (descriptor.state !== "connected") continue;
      descriptor.state = "disconnected";
      descriptor.generation += 1;
      changed.push(descriptor);
      deps.log(`port ${descriptor.type} disappeared id=${descriptor.id} name="${descriptor.name}"`);
    }

    const live = liveAccesses();

    for (const access of live) access.refresh(ports.values(), deps);

    // The connection change is set on every object before any statechange, so one
    // event per object already shows both fields.
    for (const descriptor of changed) {
      if (descriptor.state !== "disconnected") continue;
      for (const access of live) {
        access.portFor(descriptor.type, descriptor.id)?.prepareForDisconnect();
      }
    }

    // A returning id reopens once, whatever the number of pending objects across
    // accesses; their events wait for it. A record can still hold a reference after
    // every access was dropped, so the holders check also reopens in that case.
    const returns: Reopen[] = [];
    for (const descriptor of changed) {
      if (descriptor.state !== "connected") continue;
      const entries: ReturnEntry[] = [];
      for (const access of live) {
        const port = access.portFor(descriptor.type, descriptor.id);
        if (!port) continue;
        const pending = port.beginReopen();
        if (pending) entries.push({ access, port, pending });
      }
      if (entries.length === 0 && native.holders(descriptor.type, descriptor.id) === 0) continue;
      returns.push({ descriptor, generation: descriptor.generation, entries });
    }

    // Each access hears about the change on its own port object first, then on the
    // access; the maps are already current when either handler runs. A pending object
    // waits for its reopen, so it is skipped here and dispatched from settleReturn.
    for (const { descriptor, generation, entries } of returns) {
      const { type, id } = descriptor;
      const reopening = native.reopen(type, id);
      void reopening.then(
        () => void settleReturn(descriptor, generation, entries, { opened: true }),
        (error: unknown) =>
          void settleReturn(descriptor, generation, entries, { opened: false, error }),
      );
    }

    for (const descriptor of changed) {
      for (const access of live) {
        const port = access.portFor(descriptor.type, descriptor.id);
        if (!port) continue;
        if (descriptor.state === "connected" && port.connection === "pending") continue;
        dispatch(port, port);
        dispatch(port, access);
      }
    }
  };

  return {
    native,
    registerAccess(access) {
      accesses.add(new WeakRef(access));
    },
    applyPortList,
    applySendFailure(failure) {
      // A notOpen record comes from a close racing an in-flight batch or an id that was never
      // opened, not from the device: it is evidence, not a disconnect.
      if (failure.kind !== "send") return;
      const key = `output:${failure.id}`;
      const descriptor = ports.get(key);
      if (!descriptor) return;
      if (descriptor.state !== "connected") {
        // A held port stays disconnected and its hold restarts; one the list already dropped
        // is an ordinary vanished port and stays gone until a list returns it.
        if (holdUntil.has(key)) holdUntil.set(key, deps.clock.now() + SEND_FAILURE_HOLD_MS);
        return;
      }
      markOutputFailed(descriptor);
    },
  };
}
