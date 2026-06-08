import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readRepoFile(path: string): string {
  return readFileSync(resolve(process.cwd(), "..", path), "utf8");
}

describe("in-house lab workflow contract docs", () => {
  it("defines first-class lab states, fields, reporting placement, and safe web scope", () => {
    const contract = readRepoFile("docs/in-house-lab-workflow-contract.md");
    const rowContract = readRepoFile("docs/in-house-lab-row-sync-contract.md");
    const runtimePlan = readRepoFile("docs/in-house-lab-runtime-plan.md");
    const importRunbook = readRepoFile("docs/web-sync/iphone-backup-import.md");
    const overview = readRepoFile("docs/web-sync/README.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    for (const statusKey of ["received", "inProgress", "onHold", "sentOut", "completed", "cancelled"]) {
      expect(contract).toContain(`\`${statusKey}\``);
      expect(rowContract).toContain(statusKey);
    }

    for (const requiredField of [
      "Stable ID",
      "Received date",
      "Status",
      "Doctor",
      "Patient display key",
      "Task types",
      "Workload count",
      "Due date",
      "Timing",
      "Linked CDL case number",
      "Technician"
    ]) {
      expect(contract).toContain(requiredField);
    }

    expect(contract).toContain("Dashboard: show `In-House Lab` open count");
    expect(contract).toContain("Doctor daily report: include lab work only after owner approval");
    expect(contract).toContain("Executive reporting: include lab backlog");
    expect(contract).toContain("The read-only web `In-House Lab` operations view now exists");
    expect(contract).toContain("follow the row-level `LabWorkLog` sync/import contract");
    expect(contract).toContain("The first web MVP must not:");
    expect(contract).toContain("Sync or import lab notes, card photos, raw scan text");
    expect(contract).toContain("docs/in-house-lab-row-sync-contract.md");

    expect(rowContract).toContain("\"recordType\": \"labWorkLog\"");
    expect(rowContract).toContain("`recordType`");
    expect(rowContract).toContain("`labWorkLog`");
    expect(rowContract).toContain("`contractVersion`");
    expect(rowContract).toContain("`stableId`");
    expect(rowContract).toContain("`source`");
    expect(rowContract).toContain("`inHouseLab`");
    expect(rowContract).toContain("`doctorName`");
    expect(rowContract).toContain("`patientDisplayKey`");
    expect(rowContract).toContain("`taskTypeKeys`");
    expect(rowContract).toContain("`workUnitCount`");
    expect(rowContract).toContain("`batchWorkCount`");
    expect(rowContract).toContain("`receivedAt`");
    expect(rowContract).toContain("`dueAt`");
    expect(rowContract).toContain("`startedAt`");
    expect(rowContract).toContain("`pausedAt`");
    expect(rowContract).toContain("`completedAt`");
    expect(rowContract).toContain("`pauseIntervals`");
    expect(rowContract).toContain("`taskStepTimings`");
    expect(rowContract).toContain("`linkedCDLCaseNumber`");
    expect(rowContract).toContain("`createdByTech`");
    expect(rowContract).toContain("`completedByTech`");
    expect(rowContract).toContain("`isArchived`");
    expect(rowContract).toContain("Explicitly Excluded Fields");
    expect(rowContract).toContain("`instructionNote`");
    expect(rowContract).toContain("`cardPhotoRelativePath`");
    expect(rowContract).toContain("raw `pauseIntervalRecords` strings");
    expect(rowContract).toContain("raw `taskStepTimingRecords` strings");
    expect(rowContract).toContain("raw scan text");
    expect(rowContract).toContain("OCR output");
    expect(rowContract).toContain("full `.ccmbackup` package payloads");
    expect(rowContract).toContain("The current iPhone upload metadata path remains CDL-only");
    expect(rowContract).toContain("`LAB_WORKLOG_SYNC_ENABLED=false`");
    expect(rowContract).toContain("`LAB_WORKLOG_IMPORT_ENABLED=false`");
    expect(rowContract).toContain("do not reuse CDL sync/import flags");
    expect(rowContract).toContain("`sync.stableId` must match `record.id`");
    expect(rowContract).toContain("unknown fields must fail");
    expect(rowContract).toContain("docs/in-house-lab-runtime-plan.md");

    expect(runtimePlan).toContain("LAB_WORKLOG_SYNC_ENABLED=false");
    expect(runtimePlan).toContain("LAB_WORKLOG_IMPORT_ENABLED=false");
    expect(runtimePlan).toContain("LAB_WORKLOG_IMPORT_SESSION_ENABLED=false");
    expect(runtimePlan).toContain("LAB_WORKLOG_OWNER_APPROVED_WINDOW=true");
    expect(runtimePlan).toContain("When disabled, lab row sync/import routes must return `404`");
    expect(runtimePlan).toContain("POST /v1/sync/lab-work-logs/pull");
    expect(runtimePlan).toContain("POST /v1/sync/lab-work-logs/push");
    expect(runtimePlan).toContain("POST /v1/imports/lab-work-logs/dry-run");
    expect(runtimePlan).toContain("lab_work_logs");
    expect(runtimePlan).toContain("Explicitly excluded storage columns");
    expect(runtimePlan).toContain("instruction_note");
    expect(runtimePlan).toContain("card_photo_relative_path");
    expect(runtimePlan).toContain("lab_work_log_sync_push");
    expect(runtimePlan).toContain("changed field names only");
    expect(runtimePlan).toContain("Keep the current web `In-House Lab` page snapshot-only");
    expect(runtimePlan).toContain("Config defaults keep all `LAB_WORKLOG_*` flags disabled");
    expect(runtimePlan).toContain("Backup/restore drill docs and tests include the `lab_work_logs` table");
    expect(runtimePlan).toContain("Production preflight and PHI gate docs keep all lab row flags false");

    expect(importRunbook).toContain("docs/in-house-lab-row-sync-contract.md");
    expect(importRunbook).toContain("the current iPhone upload metadata path remains CDL-only");
    expect(overview).toContain("../in-house-lab-row-sync-contract.md");
    expect(overview).toContain("../in-house-lab-runtime-plan.md");

    expect(status).toContain("docs/in-house-lab-workflow-contract.md");
    expect(status).toContain("docs/in-house-lab-row-sync-contract.md");
    expect(status).toContain("docs/in-house-lab-runtime-plan.md");
  });
});
