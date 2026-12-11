import { describe, expect, it, vi } from "vitest";
import { installSaveFilePicker } from "../save-file-picker";

interface SaveOptions {
  defaultPath?: string;
  filters?: { name: string; extensions: string[] }[];
}

interface Writable {
  write(data: ArrayBuffer | Uint8Array | Blob): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
}

interface Handle {
  createWritable(): Promise<Writable>;
}

type Picker = (options?: {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}) => Promise<Handle>;

function makeDeps(path: string | null = "/tmp/picked/pattern.mid") {
  const save = vi.fn(async (_options: SaveOptions): Promise<string | null> => path);
  const writeFile = vi.fn(async (_path: string, _data: Uint8Array): Promise<void> => {});
  return { save, writeFile };
}

function install(deps: ReturnType<typeof makeDeps>, win: object = {}): Picker {
  installSaveFilePicker(win, deps);
  const picker = (win as { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (!picker) throw new Error("installSaveFilePicker did not install a picker");
  return picker;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

class GatedBlob extends Blob {
  constructor(
    private readonly gate: Promise<void>,
    parts: BlobPart[],
    options?: BlobPropertyBag,
  ) {
    super(parts, options);
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    await this.gate;
    return super.arrayBuffer();
  }
}

describe("installSaveFilePicker", () => {
  it("leaves an existing showSaveFilePicker alone", () => {
    const existing = async () => ({}) as Handle;
    const win = { showSaveFilePicker: existing };
    const deps = makeDeps();

    installSaveFilePicker(win, deps);

    expect(win.showSaveFilePicker).toBe(existing);
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.writeFile).not.toHaveBeenCalled();
  });

  it("installs a writable, configurable showSaveFilePicker when missing", () => {
    const win: object = {};
    const deps = makeDeps();

    installSaveFilePicker(win, deps);

    const descriptor = Object.getOwnPropertyDescriptor(win, "showSaveFilePicker");
    expect(descriptor?.writable).toBe(true);
    expect(descriptor?.configurable).toBe(true);
    expect(typeof descriptor?.value).toBe("function");
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.writeFile).not.toHaveBeenCalled();
  });

  it("maps suggestedName and a dotted accept extension to dialog options", async () => {
    const deps = makeDeps();
    const picker = install(deps);

    await picker({
      suggestedName: "pattern.mid",
      types: [{ accept: { "audio/midi": [".mid"] } }],
    });

    expect(deps.save.mock.calls).toEqual([
      [{ defaultPath: "pattern.mid", filters: [{ name: "mid", extensions: ["mid"] }] }],
    ]);
  });

  it("uses description as the name, merges accepts without duplicates and skips empty types", async () => {
    const deps = makeDeps();
    const picker = install(deps);

    await picker({
      types: [
        {
          description: "MIDI files",
          accept: { "audio/midi": [".mid"], "audio/x-midi": ["mid", ".mid", ""] },
        },
        { accept: {} },
        { description: "ignored", accept: { "text/plain": [""] } },
        { accept: { "text/plain": [".txt"] } },
      ],
    });

    expect(deps.save.mock.calls).toEqual([
      [
        {
          filters: [
            { name: "MIDI files", extensions: ["mid"] },
            { name: "txt", extensions: ["txt"] },
          ],
        },
      ],
    ]);
  });

  it("leaves suggestedName out when empty and calls save with no options at all", async () => {
    const deps = makeDeps();
    const picker = install(deps);

    await picker({ suggestedName: "" });
    await picker();

    expect(deps.save.mock.calls).toEqual([[{}], [{}]]);
  });

  it("rejects a cancelled dialog with an AbortError and never writes", async () => {
    const deps = makeDeps(null);
    const picker = install(deps);

    const error = await picker({ suggestedName: "pattern.mid" }).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(DOMException);
    expect(error).toMatchObject({ name: "AbortError" });
    expect(deps.writeFile).not.toHaveBeenCalled();
  });

  it("rejects with the dialog's rejection unchanged", async () => {
    const deps = makeDeps();
    deps.save.mockRejectedValueOnce("denied");
    const picker = install(deps);

    await expect(picker()).rejects.toBe("denied");
  });

  it("buffers Uint8Array, ArrayBuffer and Blob copies until close writes them once", async () => {
    const deps = makeDeps("/tmp/picked/pattern.mid");
    const picker = install(deps);
    const first = new Uint8Array([1, 2]);
    const writable = await (await picker()).createWritable();

    const writing = [
      writable.write(first),
      writable.write(new Uint8Array([3, 4]).buffer),
      writable.write(new Blob([new Uint8Array([5, 6])])),
    ];
    first[0] = 99;

    await Promise.all(writing);
    expect(deps.writeFile).not.toHaveBeenCalled();

    await writable.close();

    expect(deps.writeFile.mock.calls).toEqual([
      ["/tmp/picked/pattern.mid", new Uint8Array([1, 2, 3, 4, 5, 6])],
    ]);
  });

  it("keeps write order when a Blob read settles after a later write", async () => {
    const deps = makeDeps();
    const picker = install(deps);
    const gate = deferred<void>();
    const writable = await (await picker()).createWritable();

    const slow = writable.write(new GatedBlob(gate.promise, [new Uint8Array([1, 2])]));
    const fast = writable.write(new Uint8Array([3, 4]));
    await fast;
    gate.resolve();
    await slow;

    await writable.close();

    expect(deps.writeFile.mock.calls).toEqual([[ "/tmp/picked/pattern.mid", new Uint8Array([1, 2, 3, 4]) ]]);
  });

  it("gives each writable its own buffer", async () => {
    const deps = makeDeps();
    const picker = install(deps);
    const handle = await picker();

    const one = await handle.createWritable();
    const two = await handle.createWritable();
    await one.write(new Uint8Array([1]));
    await two.write(new Uint8Array([2]));
    await one.close();
    await two.close();

    expect(deps.writeFile.mock.calls).toEqual([
      ["/tmp/picked/pattern.mid", new Uint8Array([1])],
      ["/tmp/picked/pattern.mid", new Uint8Array([2])],
    ]);
  });

  it("close with no writes writes an empty file", async () => {
    const deps = makeDeps();
    const picker = install(deps);
    const writable = await (await picker()).createWritable();

    await writable.close();

    expect(deps.writeFile.mock.calls).toEqual([["/tmp/picked/pattern.mid", new Uint8Array(0)]]);
  });

  it("abort drops the buffer, resolves, and closes the writable", async () => {
    const deps = makeDeps();
    const picker = install(deps);
    const writable = await (await picker()).createWritable();

    await writable.write(new Uint8Array([1, 2]));
    await expect(writable.abort()).resolves.toBeUndefined();

    expect(deps.writeFile).not.toHaveBeenCalled();
    await expect(writable.write(new Uint8Array([3]))).rejects.toBeInstanceOf(TypeError);
    await expect(writable.close()).rejects.toBeInstanceOf(TypeError);
  });

  it("rejects close with the writeFile error and still lets abort resolve", async () => {
    const deps = makeDeps();
    deps.writeFile.mockRejectedValueOnce("io error");
    const picker = install(deps);
    const writable = await (await picker()).createWritable();

    await writable.write(new Uint8Array([1]));
    await expect(writable.close()).rejects.toBe("io error");
    await expect(writable.abort()).resolves.toBeUndefined();
  });

  it("rejects a second close with a TypeError and writes once", async () => {
    const deps = makeDeps();
    const picker = install(deps);
    const writable = await (await picker()).createWritable();

    await writable.close();
    await expect(writable.close()).rejects.toBeInstanceOf(TypeError);
    expect(deps.writeFile).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a string", "text"],
    ["a DataView", new DataView(new ArrayBuffer(1))],
    ["another typed array", new Uint16Array([1])],
    ["a write-shaped object", { type: "write" }],
  ])("rejects %s with a TypeError", async (_label, data) => {
    const deps = makeDeps();
    const picker = install(deps);
    const writable = await (await picker()).createWritable();

    await expect(
      writable.write(data as unknown as Uint8Array),
    ).rejects.toBeInstanceOf(TypeError);
    expect(deps.writeFile).not.toHaveBeenCalled();
  });
});
