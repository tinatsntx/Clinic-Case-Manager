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
    expect(doc).toContain("schema is version `5`");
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
});
