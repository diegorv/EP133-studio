import { describe, expect, it } from "vitest";
import { backupRoot } from "../ep133/backup-filename";

describe("backupRoot", () => {
  it("names the archive from the capture start", () => {
    expect(backupRoot("2026-12-10T09:08:07.123Z")).toBe("EP-133-backup-2026-12-10T09-08-07-123Z");
  });
});
