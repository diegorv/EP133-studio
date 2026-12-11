// The only module with side effects: it reads the page globals and installs the bootstrap.
import { Channel, invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { bootstrap } from "./bootstrap";
import { installSaveFilePicker } from "./shims/save-file-picker";
import { createWebMidi } from "./webmidi/create-web-midi";
import { createPollPortSource } from "./webmidi/poll-port-source";

// One `log_lines` entry per call; a failed log call never breaks MIDI.
const log = (message: string) => {
  invoke("log_lines", { lines: [`[desktop] ${message}`] }).catch(() => {});
};

bootstrap(window, {
  log,
  createWebMidi: () =>
    createWebMidi({
      invoke,
      // Channels are created at open time, inside the factory.
      createChannel: () => new Channel(),
      clock: performance,
      log,
      ports: createPollPortSource({
        invoke,
        timers: { setInterval: (handler, ms) => window.setInterval(handler, ms) },
      }),
    }),
  shims: [
    {
      name: "showSaveFilePicker",
      install: () => installSaveFilePicker(window, { save, writeFile }),
    },
  ],
});
