// Type-only proof that the Tauri IPC primitives fit WebMidiDeps without an adapter.
// Nothing here runs: the package's Channel constructor needs the Tauri global, which
// Vitest does not provide, so keep the runtime import out of this package.
import type { Channel, invoke as tauriInvoke } from "@tauri-apps/api/core";
import type { Invoke, WebMidiDeps } from "./webmidi/create-web-midi";

declare const tauriChannel: typeof Channel;
declare const tauriInvokeCommand: typeof tauriInvoke;

const invokeCheck: Invoke = tauriInvokeCommand;
const createChannelCheck: WebMidiDeps["createChannel"] = () => new tauriChannel();

void invokeCheck;
void createChannelCheck;
