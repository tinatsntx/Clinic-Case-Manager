import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readDoc(path: string): string {
  return readFileSync(resolve(process.cwd(), "..", path), "utf8");
}

describe("iPhone backup import docs", () => {
  it("documents the backup format, feature flag, and import-only safety gate", () => {
    const doc = readDoc("docs/web-sync/iphone-backup-import.md");

    expect(doc).toContain(".ccmbackup");
    expect(doc).toContain("metadata.json");
    expect(doc).toContain("schema is version `6`");
    expect(doc).toContain("web-import export stays at version `5`");
    expect(doc).toContain("drops the v6 `settings` and `history` blocks");
    expect(doc).toContain("IPHONE_BACKUP_IMPORT_ENABLED=false");
    expect(doc).toContain("IPHONE_IMPORT_SESSION_ENABLED=true");
    expect(doc).toContain("X-Import-Session-Code");
    expect(doc).toContain("REQUEST_BODY_LIMIT_BYTES");
    expect(doc).toContain("POST /v1/imports/iphone-backup/dry-run");
    expect(doc).toContain("POST /v1/imports/iphone-backup/commit");
    expect(doc).toContain("POST /v1/imports/iphone-backup/sessions");
    expect(doc).toContain("admin-only");
    expect(doc).toContain("It is not live iPhone sync");
    expect(doc).toContain("IPHONE_SYNC_ENABLED=false");
    expect(doc).toContain("docs/in-house-lab-row-sync-contract.md");
    expect(doc).toContain("the current iPhone upload metadata path remains CDL-only");
  });

  it("documents count-only previews and excluded PHI-heavy backup fields", () => {
    const doc = readDoc("docs/web-sync/iphone-backup-import.md");

    expect(doc).toContain("count-style warnings only");
    expect(doc).toContain("attachments and photos");
    expect(doc).toContain("raw OCR text");
    expect(doc).toContain("free-text notes");
    expect(doc).toContain("doctor reports");
    expect(doc).toContain("Audit events store actor ID, role, action, record ID, source client, timestamp, and changed field names only.");
    expect(doc).not.toContain("REAL_PATIENT");
  });

  it("links production go-live docs to the import runbook", () => {
    const deployment = readDoc("docs/web-sync/production-deployment-checklist.md");
    const goNoGo = readDoc("docs/web-sync/phi-pilot-go-no-go.md");
    const readiness = readDoc("docs/web-sync/production-readiness-audit.md");

    expect(deployment).toContain("docs/web-sync/iphone-backup-import.md");
    expect(goNoGo).toContain("docs/web-sync/iphone-backup-import.md");
    expect(readiness).toContain("docs/web-sync/iphone-backup-import.md");
  });

  it("documents the owner-run physical iPhone upload smoke", () => {
    const smoke = readDoc("docs/web-sync/iphone-device-upload-smoke.md");
    const importRunbook = readDoc("docs/web-sync/iphone-backup-import.md");
    const rehearsal = readDoc("docs/web-sync/prod-rehearsal-runbook.md");
    const deployment = readDoc("docs/web-sync/production-deployment-checklist.md");
    const readiness = readDoc("docs/web-sync/production-readiness-audit.md");

    expect(smoke).toContain("https://www.cliniccasemanager.app");
    expect(smoke).toContain("https://api.cliniccasemanager.app");
    expect(smoke).toContain("IPHONE_BACKUP_IMPORT_ENABLED=true");
    expect(smoke).toContain("IPHONE_IMPORT_SESSION_ENABLED=true");
    expect(smoke).toContain("IPHONE_BACKUP_IMPORT_ENABLED=false");
    expect(smoke).toContain("Copy iPhone Setup");
    expect(smoke).toContain("Paste Session Details");
    expect(smoke).toContain("Session setup source: Copy iPhone Setup, not recorded");
    expect(smoke).toContain("Preview Upload");
    expect(smoke).toContain("Commit Upload");
    expect(smoke).toContain("full import window");
    expect(smoke).toContain("exact generated one-time upload code value");
    expect(smoke).toContain("Result Template");
    expect(smoke).toContain("No PHI used");
    expect(smoke).toContain("This is not live iPhone sync");
    expect(smoke).toContain("TestFlight/App Store distribution is not configured");
    expect(importRunbook).toContain("docs/web-sync/iphone-device-upload-smoke.md");
    expect(rehearsal).toContain("docs/web-sync/iphone-device-upload-smoke.md");
    expect(rehearsal).toContain("Copy iPhone Setup");
    expect(rehearsal).toContain("Paste Session Details");
    expect(deployment).toContain("docs/web-sync/iphone-device-upload-smoke.md");
    expect(readiness).toContain("docs/web-sync/iphone-device-upload-smoke.md");
  });
});
