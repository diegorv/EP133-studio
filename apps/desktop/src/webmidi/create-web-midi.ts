import { createClockOffset } from "./clock-offset";
import {
  createNativeConnections,
  createPortRegistry,
  describeError,
  MidiAccess,
} from "./ports";
import { createSendQueue } from "./send-queue";

export type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

export interface PortInfo {
  id: string;
  name: string;
}

export interface PortList {
  inputs: PortInfo[];
  outputs: PortInfo[];
}

/** One port failure recorded by Rust and returned in `midi_send`'s receipt. */
export interface PortFailure {
  id: string;
  /** `notOpen` is a close race or an id that was never opened; `send` is the connection's error. */
  kind: "send" | "notOpen";
  error: string;
  count: number;
}

export interface PortSource {
  /** Called by every requestMIDIAccess. Resolves once `apply` has seen a current list. */
  sync(apply: (list: PortList) => void): Promise<void>;
}

export interface WebMidiDeps {
  invoke: Invoke;
  createChannel(): { onmessage: (bytes: number[]) => void };
  /** The page's monotonic clock in milliseconds; WebKit floors it to 1 ms. */
  clock: { now(): number };
  log(message: string): void;
  ports: PortSource;
}

export interface RequestMIDIAccessOptions {
  sysex?: boolean;
}

export interface WebMidi {
  requestMIDIAccess(options?: RequestMIDIAccessOptions): Promise<MidiAccess>;
}

// Everything is per factory instance: importing or calling createWebMidi must not
// touch globals, start timers or invoke a command.
export function createWebMidi(deps: WebMidiDeps): WebMidi {
  const offset = createClockOffset({
    invoke: deps.invoke,
    clock: deps.clock,
    log: deps.log,
  });
  const native = createNativeConnections({
    invoke: deps.invoke,
    createChannel: deps.createChannel,
  });
  const queue = createSendQueue({
    invoke: deps.invoke,
    clock: deps.clock,
    offset,
    log: deps.log,
    pendingOpen: (id) => native.pendingOpen("output", id),
    // The registry owns the disconnect: it has the descriptors, the accesses and the hold.
    onSendFailure: (failure) => registry.applySendFailure(failure),
  });
  const registry = createPortRegistry({
    invoke: deps.invoke,
    createChannel: deps.createChannel,
    clock: deps.clock,
    log: deps.log,
    queue,
    native,
  });

  return {
    async requestMIDIAccess(options = {}) {
      const access = new MidiAccess(Boolean(options.sysex));
      registry.registerAccess(access);
      // The first access starts the clock estimate and does not wait for it; a send made
      // meanwhile waits in the queue's pump. A later estimate only starts on a contradiction.
      void offset.ensure();
      try {
        await deps.ports.sync(registry.applyPortList);
      } catch (error) {
        throw new DOMException(describeError(error), "InvalidStateError");
      }
      return access;
    },
  };
}
