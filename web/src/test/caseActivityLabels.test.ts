import { describe, expect, it } from "vitest";
import { actionLabel, fieldLabel, fieldSummary } from "../domain/caseActivityLabels";

describe("case activity labels", () => {
  it("labels web archive, iPhone archive and restore entries", () => {
    expect(actionLabel({ action: "soft_delete" })).toBe("Case archived");
    expect(actionLabel({ action: "iphone_sync_archive" })).toBe("Archived from iPhone");
    expect(actionLabel({ action: "soft_restore" })).toBe("Case restored");
  });

  it("renders iPhone archive retry evidence as a version change and never shows the client ID", () => {
    const summary = fieldSummary(["deletedAt", "baseSyncVersion:4", "syncVersion:5", "clientId:iphone-synthetic-1"]);
    expect(summary).toBe("archive status, from version 4 to 5");
    expect(summary).not.toMatch(/iphone-synthetic-1|client/i);
  });

  it("keeps a single version detail and drops malformed version values", () => {
    expect(fieldSummary(["deletedAt", "baseSyncVersion:7"])).toBe("archive status, from version 7");
    expect(fieldSummary(["deletedAt", "syncVersion:8"])).toBe("archive status, to version 8");
    expect(fieldSummary(["deletedAt", "baseSyncVersion:x", "syncVersion:"])).toBe("archive status");
    expect(fieldSummary(["clientId:iphone-synthetic-2"])).toBe("No field changes");
    expect(fieldSummary([])).toBe("No field changes");
  });

  it("never shows or reformats a prefixed sync detail", () => {
    expect(fieldLabel("clientId:iphone-synthetic-1")).toBe("sync detail");
    expect(fieldLabel("baseSyncVersion:4")).toBe("sync detail");
    expect(fieldLabel("someNewField")).toBe("some new field");
    expect(fieldLabel("deletedAt")).toBe("archive status");
  });

  it("shows an unknown prefixed entry only as a neutral label, never its raw value", () => {
    const summary = fieldSummary(["deletedAt", "deviceId:device-synthetic-9", "sessionToken:synthetic-token-1", "baseSyncVersion:2", "syncVersion:3"]);
    expect(summary).toBe("archive status, sync detail, from version 2 to 3");
    expect(summary).not.toMatch(/device-synthetic-9|synthetic-token-1|deviceId|sessionToken/);
    expect(fieldSummary(["deviceId:device-synthetic-9"])).toBe("sync detail");
  });

  it("caps plain field names at six before the version detail", () => {
    const summary = fieldSummary([
      "status",
      "priority",
      "labName",
      "tooth",
      "shade",
      "product",
      "caseType",
      "baseSyncVersion:1",
      "syncVersion:2"
    ]);
    expect(summary).toBe("status, priority, lab, tooth, shade, product, from version 1 to 2");
  });
});
