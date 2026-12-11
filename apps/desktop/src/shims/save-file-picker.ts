// The desktop half of the Studio's save helper: `dialog.save()` picks the path, `fs.writeFile()`
// writes it at `close()`. WKWebView has no `showSaveFilePicker`, so this module supplies the subset
// declared in `apps/studio/src/save-file-picker.d.ts`. No side effects at import and no globals: the
// page object and both Tauri commands arrive as arguments.

interface SaveFilter {
  name: string;
  extensions: string[];
}

export interface SaveFilePickerDeps {
  save(options: {
    defaultPath?: string;
    filters?: SaveFilter[];
  }): Promise<string | null>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}

interface SaveFileHandle {
  createWritable(): Promise<SaveFileWritable>;
}

interface SaveFileWritable {
  write(data: ArrayBuffer | Uint8Array | Blob): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
}

function dialogOptions(options: SaveFilePickerOptions): {
  defaultPath?: string;
  filters?: SaveFilter[];
} {
  const result: { defaultPath?: string; filters?: SaveFilter[] } = {};
  const { suggestedName } = options;
  if (typeof suggestedName === "string" && suggestedName !== "") {
    result.defaultPath = suggestedName;
  }

  const filters: SaveFilter[] = [];
  for (const type of options.types ?? []) {
    const extensions: string[] = [];
    for (const values of Object.values(type.accept)) {
      for (const value of values) {
        const extension = value.startsWith(".") ? value.slice(1) : value;
        if (extension !== "" && !extensions.includes(extension)) extensions.push(extension);
      }
    }
    if (extensions.length === 0) continue;
    filters.push({
      name: type.description ? type.description : extensions.join(", "),
      extensions,
    });
  }
  if (filters.length > 0) result.filters = filters;
  return result;
}

function toBytes(data: ArrayBuffer | Uint8Array | Blob): Promise<Uint8Array> {
  if (data instanceof Uint8Array) return Promise.resolve(data.slice());
  if (data instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(data.slice(0)));
  return data.arrayBuffer().then((buffer) => new Uint8Array(buffer));
}

// One buffer per writable. Chunks are copied into their write-call position, so a Blob read that
// settles late still lands before the writes that followed it.
class WritableBuffer {
  private readonly chunks: Uint8Array[] = [];
  private readonly pending: Promise<void>[] = [];
  private nextIndex = 0;
  private settled = false;

  constructor(
    private readonly path: string,
    private readonly deps: SaveFilePickerDeps,
  ) {}

  write(data: ArrayBuffer | Uint8Array | Blob): Promise<void> {
    if (this.settled) return Promise.reject(new TypeError("The writable is closed."));
    if (!(data instanceof Uint8Array) && !(data instanceof ArrayBuffer) && !(data instanceof Blob)) {
      return Promise.reject(new TypeError("write() takes a Uint8Array, an ArrayBuffer or a Blob."));
    }

    const index = this.nextIndex;
    this.nextIndex += 1;
    const recorded = toBytes(data).then((bytes) => {
      this.chunks[index] = bytes;
    });
    // The caller may never await this write; close() still sees the failure through `pending`.
    recorded.catch(() => {});
    this.pending.push(recorded);
    return recorded;
  }

  async close(): Promise<void> {
    if (this.settled) throw new TypeError("The writable is closed.");
    this.settled = true;

    await Promise.all(this.pending);
    let size = 0;
    for (const chunk of this.chunks) size += chunk.length;
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of this.chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    // Errors pass through unchanged: the Studio maps a string rejection to `saveFailed`.
    await this.deps.writeFile(this.path, bytes);
  }

  async abort(): Promise<void> {
    this.settled = true;
    this.chunks.length = 0;
  }
}

export function installSaveFilePicker(win: object, deps: SaveFilePickerDeps): void {
  if ("showSaveFilePicker" in win) return;

  const picker = async (options: SaveFilePickerOptions = {}): Promise<SaveFileHandle> => {
    const path = await deps.save(dialogOptions(options));
    if (path === null) throw new DOMException("The user aborted a request.", "AbortError");
    return {
      createWritable: async () => new WritableBuffer(path, deps),
    };
  };

  Object.defineProperty(win, "showSaveFilePicker", {
    value: picker,
    writable: true,
    configurable: true,
  });
}
