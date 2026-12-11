// Installs the Web MIDI bridge and any API shims into the page. Called once when the
// initialization script runs; every dependency arrives as an argument, so the tests pass plain
// objects and this module has no side effects at import.
import type { BootstrapTarget } from "./bootstrap-target";
import { describeError } from "./webmidi/ports";

/** The access fields the first-call line needs; the factory's `MidiAccess` satisfies it. */
export interface WebMidiAccess {
  inputs: { size: number };
  outputs: { size: number };
}

export interface WebMidiFactory {
  requestMIDIAccess(options?: { sysex?: boolean }): Promise<WebMidiAccess>;
}

/** The hook for code that must run even where Web MIDI already exists. */
export interface BootstrapShim {
  name: string;
  install(): void;
}

export interface BootstrapOptions {
  log(message: string): void;
  createWebMidi(): WebMidiFactory;
  shims: BootstrapShim[];
}

export type { BootstrapTarget };

export function bootstrap(win: BootstrapTarget, options: BootstrapOptions): void {
  if (win.top !== win) return;

  for (const shim of options.shims) {
    try {
      shim.install();
    } catch (error) {
      options.log(`shim ${shim.name} failed: ${describeError(error)}`);
    }
  }

  let webmidi: "installed" | "native" = "native";
  if (!win.navigator.requestMIDIAccess) {
    webmidi = "installed";
    const factory = options.createWebMidi();
    const request = factory.requestMIDIAccess.bind(factory);
    let firstSettled = false;
    win.navigator.requestMIDIAccess = (settings?: { sysex?: boolean }) => {
      const pending = request(settings);
      if (!firstSettled) {
        firstSettled = true;
        pending.then(
          (access) =>
            options.log(
              `first requestMIDIAccess: inputs=${access.inputs.size} outputs=${access.outputs.size}`,
            ),
          (error) => options.log(`first requestMIDIAccess failed: ${describeError(error)}`),
        );
      }
      return pending;
    };
  }

  options.log(
    `bootstrap webmidi=${webmidi} isSecureContext=${win.isSecureContext} ` +
      `locks=${Boolean(win.navigator.locks)} ua=${win.navigator.userAgent}`,
  );
}
