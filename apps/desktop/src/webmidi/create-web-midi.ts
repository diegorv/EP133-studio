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

export interface PortSource {
  /** Called by every requestMIDIAccess. Resolves once `apply` has seen a current list. */
  sync(apply: (list: PortList) => void): Promise<void>;
}

export interface WebMidiDeps {
  invoke: Invoke;
  createChannel(): { onmessage: (bytes: number[]) => void };
  clock: { now(): number; timeOrigin: number };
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
  const native = createNativeConnections({
    invoke: deps.invoke,
    createChannel: deps.createChannel,
  });
  const queue = createSendQueue({
    invoke: deps.invoke,
    clock: deps.clock,
    log: deps.log,
    pendingOpen: (id) => native.pendingOpen("output", id),
  });
  const registry = createPortRegistry({
    invoke: deps.invoke,
    createChannel: deps.createChannel,
    log: deps.log,
    queue,
    native,
  });

  return {
    async requestMIDIAccess(options = {}) {
      const access = new MidiAccess(Boolean(options.sysex));
      registry.registerAccess(access);
      try {
        await deps.ports.sync(registry.applyPortList);
      } catch (error) {
        throw new DOMException(describeError(error), "InvalidStateError");
      }
      return access;
    },
  };
}
