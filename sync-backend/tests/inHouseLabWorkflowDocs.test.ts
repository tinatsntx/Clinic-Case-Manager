import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readRepoFile(path: string): string {
  return readFileSync(resolve(process.cwd(), "..", path), "utf8");
}

describe("in-house lab workflow contract docs", () => {
  it("defines first-class lab states, fields, reporting placement, and safe web scope", () => {
    const contract = readRepoFile("docs/in-house-lab-workflow-contract.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    for (const statusKey of ["received", "inProgress", "onHold", "sentOut", "completed", "cancelled"]) {
      expect(contract).toContain(`\`${statusKey}\``);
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
    expect(contract).toContain("Only after that, define a row-level `LabWorkLog` sync/import contract");
    expect(contract).toContain("The first web MVP must not:");
    expect(contract).toContain("Sync or import lab notes, card photos, raw scan text");
    expect(contract).toContain("The next implementation slice is a row-level `LabWorkLog` web/backend sync or import contract");

    expect(status).toContain("docs/in-house-lab-workflow-contract.md");
  });
});
