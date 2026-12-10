import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserStudioTransport, type WasmStudioModule } from "@/api/browser-studio-transport";
import { BrowserTransport } from "@/api/browser-transport";
import { StudioToastRegion, studioToaster } from "@/components/ui/toast";
import { enMessages } from "@/i18n/locales/en";
import type { NotificationKey } from "@/i18n/locales/notifications";
import { zhCNMessages } from "@/i18n/locales/zh-CN";
import { useI18nStore } from "@/stores/i18n-store";

type ToastTitle = Parameters<typeof studioToaster.error>[0];

class MockPort extends EventTarget {
  readonly open = vi.fn(async () => this);
  readonly close = vi.fn(async () => this);
  readonly send = vi.fn();

  constructor(
    readonly name = "EP-133",
    public state: MIDIPortDeviceState = "connected",
  ) {
    super();
  }
}

interface BrowserStubs {
  secure?: boolean;
  inputs?: MockPort[];
  outputs?: MockPort[];
  lockAvailable?: boolean;
}

function stubBrowser({
  secure = true,
  inputs = [new MockPort()],
  outputs = [new MockPort()],
  lockAvailable = true,
}: BrowserStubs = {}) {
  const access = Object.assign(new EventTarget(), {
    inputs: new Map(inputs.map((port, index): [string, MockPort] => [`input-${index}`, port])),
    outputs: new Map(outputs.map((port, index): [string, MockPort] => [`output-${index}`, port])),
  });
  const requestMIDIAccess = vi.fn(async () => access);

  vi.stubGlobal("isSecureContext", secure);
  vi.stubGlobal("navigator", {
    requestMIDIAccess,
    locks: {
      request: async (name: string, _options: object, job: (lock: object | null) => Promise<void>) =>
        job(lockAvailable ? { name } : null),
    },
  });
  vi.stubGlobal(
    "Worker",
    class {
      onmessage?: (message: { data: unknown }) => void;
      readonly postMessage = vi.fn();
      readonly terminate = vi.fn();
    },
  );

  return { access, requestMIDIAccess };
}

async function rejected(promise: Promise<unknown>): Promise<Error> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(Error);
  return error as Error;
}

function dismissToasts(): void {
  for (const button of document.querySelectorAll<HTMLElement>('[data-slot="toast-close"]')) {
    fireEvent.click(button);
  }
}

function showError(title: ToastTitle, reason?: unknown): HTMLElement {
  dismissToasts();
  act(() => {
    studioToaster.error(title, reason);
  });
  const toast = document.querySelector<HTMLElement>('[data-slot="toast"]');
  expect(toast).not.toBeNull();
  return toast as HTMLElement;
}

function expectMapped(toast: HTMLElement, key: NotificationKey): void {
  const description = toast.querySelector<HTMLElement>('[data-slot="toast-description"]');
  expect(description).not.toBeNull();
  expect(description).toHaveTextContent(enMessages.notifications[key]);
  expect(toast.querySelector("details")).toBeNull();
}

function expectUnmapped(toast: HTMLElement, raw: string): void {
  expect(toast.querySelector('[data-slot="toast-description"]')).toBeNull();
  const details = toast.querySelector<HTMLElement>("details");
  expect(details).not.toBeNull();
  expect(details?.querySelector("summary")).toHaveTextContent(enMessages.notifications.details);
  expect(details?.querySelector("p")).toHaveTextContent(raw);
}

beforeEach(() => {
  if (!Element.prototype.getAnimations) {
    Element.prototype.getAnimations = () => [];
  }
  useI18nStore.getState().setLocale("en");
  render(<StudioToastRegion />);
});

afterEach(() => {
  dismissToasts();
  cleanup();
  useI18nStore.getState().setLocale("en");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("toast error detail mapping", () => {
  describe("disconnected", () => {
    const reasons = [
      "connect the ep-133 first",
      "not connected to a midi device",
      "not connected to the ep-133",
      "Not connected.",
    ];

    it("maps a playback failure that reports no MIDI connection to the playback hint", () => {
      for (const reason of reasons) {
        expectMapped(showError("playbackFailed", reason), "midiPlaybackDisconnected");
      }
    });

    it("maps any other failure that reports no MIDI connection to the connect hint", () => {
      for (const reason of reasons) {
        expectMapped(showError("connectFailed", reason), "midiDisconnected");
      }
    });

    it("does not map a not-connected phrase that has more words than the anchored form", () => {
      expectUnmapped(showError("connectFailed", "Not connected yet"), "Not connected yet");
    });
  });

  it("maps each missing MIDI port message", () => {
    const reasons = [
      "No MIDI outputs found",
      "No MIDI output matching EP-133",
      "No EP-133 MIDI port pair found. Check USB and power, then retry.",
    ];
    for (const reason of reasons) {
      expectMapped(showError("connectFailed", reason), "midiPortMissing");
    }
  });

  it("maps each lost MIDI port message", () => {
    const reasons = [
      "The EP-133 disconnected while opening its MIDI ports.",
      "The MIDI session ended.",
      "Could not send MIDI to the EP-133. Reconnect and try again.",
    ];
    for (const reason of reasons) {
      expectMapped(showError("connectFailed", reason), "midiPortLost");
    }
  });

  it("maps a message about another Studio tab holding the device", () => {
    expectMapped(showError("connectFailed", "Another Studio tab is using the EP-133."), "midiLocked");
  });

  it("maps the MIDI SysEx permission message", () => {
    const reason = "MIDI SysEx permission is required. Allow it in Chrome’s site settings and retry.";
    expectMapped(showError("connectFailed", reason), "midiPermission");
  });

  it("maps the secure-context guard message", () => {
    const reason = "Open Studio in Chrome on localhost or HTTPS to connect over Web MIDI.";
    expectMapped(showError("connectFailed", reason), "midiBrowser");
  });

  it("maps a message about connecting more than one EP-133", () => {
    expectMapped(showError("connectFailed", "Connect one EP-133 at a time."), "midiMultiple");
  });

  it("maps each busy MIDI session message", () => {
    const reasons = [
      "Wait for the previous MIDI session to finish closing.",
      "A device operation is already running.",
    ];
    for (const reason of reasons) {
      expectMapped(showError("connectFailed", reason), "midiBusy");
    }
  });

  it("maps the anchored network failure messages", () => {
    const reasons = [
      "Failed to fetch",
      "Load failed",
      "NetworkError when attempting to fetch resource.",
      "NetworkError when attempting to fetch resource",
    ];
    for (const reason of reasons) {
      expectMapped(showError("connectFailed", reason), "networkUnavailable");
    }
  });

  it("does not map the anchored network text inside a longer sentence", () => {
    const reasons = [
      "Could not load the sample library: Failed to fetch",
      "The request failed: Load failed",
      "Wrapper: NetworkError when attempting to fetch resource.",
    ];
    for (const reason of reasons) {
      expectUnmapped(showError("connectFailed", reason), reason);
    }
  });

  it("maps a string reason the same way as an Error", () => {
    expectMapped(showError("connectFailed", "not connected to a midi device"), "midiDisconnected");
  });

  it("trims surrounding whitespace before matching", () => {
    expectMapped(showError("connectFailed", "  Not connected.  "), "midiDisconnected");
  });

  it("shows neither a description nor technical details without a reason", () => {
    for (const reason of [undefined, ""]) {
      const toast = showError("connectFailed", reason);
      expect(toast.querySelector('[data-slot="toast-description"]')).toBeNull();
      expect(toast.querySelector("details")).toBeNull();
    }
  });

  it("maps the permission rejection from the browser studio transport's MIDI port path", async () => {
    vi.stubGlobal("navigator", {
      requestMIDIAccess: vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")),
    });
    const transport = createBrowserStudioTransport({
      loadWasm: async () => ({ WasmStudio: class {} }) as unknown as WasmStudioModule,
    });

    const error = await rejected(transport.command("connect", { port: "Arturia KeyStep", channel: 1 }));

    expectMapped(showError("connectFailed", error), "midiPermission");
  });
});

describe("toast mapping against the real BrowserTransport errors", () => {
  it("maps the secure-context guard", async () => {
    stubBrowser({ secure: false });
    const transport = new BrowserTransport(vi.fn());

    expectMapped(showError("connectFailed", await rejected(transport.connect())), "midiBrowser");
  });

  it("maps a NotAllowedError from MIDI access", async () => {
    const { requestMIDIAccess } = stubBrowser();
    requestMIDIAccess.mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));
    const transport = new BrowserTransport(vi.fn());

    expectMapped(showError("connectFailed", await rejected(transport.connect())), "midiPermission");
  });

  it("maps two connected EP-133 inputs", async () => {
    stubBrowser({ inputs: [new MockPort(), new MockPort()] });
    const transport = new BrowserTransport(vi.fn());

    expectMapped(showError("connectFailed", await rejected(transport.connect())), "midiMultiple");
  });

  it("maps an access response without EP-133 ports", async () => {
    stubBrowser({ inputs: [new MockPort("Arturia KeyStep")], outputs: [new MockPort("Arturia KeyStep")] });
    const transport = new BrowserTransport(vi.fn());

    expectMapped(showError("connectFailed", await rejected(transport.connect())), "midiPortMissing");
  });

  it("maps a lock callback that receives no lock", async () => {
    stubBrowser({ lockAvailable: false });
    const transport = new BrowserTransport(vi.fn());

    expectMapped(showError("connectFailed", await rejected(transport.connect())), "midiLocked");
  });

  it("maps an input port that disconnected while opening", async () => {
    const input = new MockPort();
    input.open.mockImplementation(async () => {
      input.state = "disconnected";
      return input;
    });
    stubBrowser({ inputs: [input] });
    const transport = new BrowserTransport(vi.fn());

    expectMapped(showError("connectFailed", await rejected(transport.connect())), "midiPortLost");
  });

  it("maps a second connect while a session is open", async () => {
    stubBrowser();
    const transport = new BrowserTransport(vi.fn());
    await transport.connect();

    expectMapped(showError("connectFailed", await rejected(transport.connect())), "midiBusy");
    transport.disconnect();
  });

  it("maps readSamples without a session", async () => {
    const transport = new BrowserTransport(vi.fn());

    expectMapped(
      showError("connectFailed", await rejected(transport.readSamples(() => {}))),
      "midiDisconnected",
    );
  });

  it("maps readSamples while an upload is pending", async () => {
    stubBrowser();
    const transport = new BrowserTransport(vi.fn());
    await transport.connect();
    const upload = transport.uploadSample(999, "test", new Uint8Array([1, 2]), vi.fn());
    const uploaded = upload.catch(() => undefined);

    expectMapped(showError("connectFailed", await rejected(transport.readSamples(() => {}))), "midiBusy");
    transport.disconnect();
    await uploaded;
  });
});

describe("toast mapping in zh-CN", () => {
  it("renders the mapped description and the details summary in zh-CN", () => {
    useI18nStore.getState().setLocale("zh-CN");

    const mapped = showError("connectFailed", "not connected to the ep-133");
    expect(mapped).toHaveTextContent(zhCNMessages.notifications.midiDisconnected);
    expect(mapped.querySelector("details")).toBeNull();

    const unmapped = showError("connectFailed", "The EP-133 disconnected.");
    expect(unmapped.querySelector('[data-slot="toast-description"]')).toBeNull();
    expect(unmapped.querySelector("details summary")).toHaveTextContent(zhCNMessages.notifications.details);
  });
});
