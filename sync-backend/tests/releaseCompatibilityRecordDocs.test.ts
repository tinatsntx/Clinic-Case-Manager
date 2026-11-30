import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "./fixtures/migration-ledger-manifest.json";

const record = readFileSync(
  resolve(process.cwd(), "../docs/web-sync/release-compatibility-and-rollback.md"),
  "utf8"
).replace(/\r\n/gu, "\n");

describe("release compatibility record", () => {
  it("records the migration count from the release ledger manifest", () => {
    const count = record.match(/^The \[release ledger manifest\]\([^)]+\) contains (\d+) migrations\.$/mu);
    expect(Number(count?.[1])).toBe(manifest.length);
  });

  it("lists every migration after the first rollback target, through the manifest's latest entry", () => {
    const migrationList = record.split("### Migrations newer than the first rollback target\n")[1]
      ?.split("\n## ")[0] ?? "";
    const documented = [...migrationList.matchAll(/^- `(\d{3}_[^`]+\.sql)`$/gmu)].map((match) => match[1]);
    const newerMigrations = manifest.filter(({ version }) => version > 42);

    expect(documented.at(-1)).toBe(manifest.at(-1)?.filename);
    expect(documented).toEqual(newerMigrations.map(({ filename }) => filename));
  });

  it("names iPhone minimums that contain IP-02 and, for restore, IP-09", () => {
    const iphones = record.split("## iPhones\n")[1]?.split("\n## ")[0] ?? "";
    expect(iphones).toContain("a build from `656e4d9a` or later");
    expect(iphones).toContain("a build from `3de2c3e2` or later");
    expect(iphones).not.toMatch(/`1d716a44` or later/u);
  });

  it("requires the phone write gates on the serving and D1 APIs before the traffic switch", () => {
    const rollback = record.split("## Application rollback\n")[1].split("\n## ")[0];
    const [beforeDeploy, afterDeploy] = rollback.split("Redeploy that API and web pair");
    expect(beforeDeploy).toContain("Pause phone writes on the serving API before switching traffic");
    expect(beforeDeploy).toContain("carry the same values into the D1 deploy");
    expect(beforeDeploy).toContain("D1 rollback target `7ce4d0bd` is acceptable only with phone pushes paused");
    for (const [flag, ...paths] of [
      ["IPHONE_BIDIRECTIONAL_SYNC", "cdl-cases/push", "cdl-cases/pull", "PUT /v1/sync/iphone-dashboard"],
      ["PATIENT_SYNC", "patients/push"], ["TASK_ITEM_SYNC", "task-items/push"],
      ["OPERATIONAL_ASSET_SYNC", "operational-assets/push"], ["DOCTOR_CONTACT_SYNC", "doctor-contacts/push"],
      ["PENDING_REVIEW_SYNC", "pending-reviews/push", "resolution-requests/acknowledge"],
      ["IPHONE_BACKUP_IMPORT", "dry-run", "commit"], ["IPHONE_IMPORT_SESSION", "dry-run-upload", "commit-upload"],
      ["IMPROVEMENT_SYSTEM", "/v1/improvement/events/batch"]
    ]) {
      const row = beforeDeploy.split("\n").find(line => line.includes(`\`${flag}_ENABLED=false\``));
      expect(row).toBeDefined();
      for (const path of paths) expect(row).toContain(path);
    }
    expect(beforeDeploy).toContain("legacy `POST /v1/sync/cdl-cases/batch`");
    expect(afterDeploy).toContain("each return HTTP 404 `not_found`");
    expect(afterDeploy).toContain("Tell every clinic phone operator to stop sync");
    expect(afterDeploy).toContain("Keep phone pushes paused throughout the D1 rollback");
    expect(afterDeploy).toContain("After roll-forward, verify the breaker");
  });

  it("keeps the rollback target on the /health check and the sign-off non-authorizing", () => {
    expect(record).toContain("production must keep `healthCheckPath: /health`");
    const signOff = record.split("## Owner sign-off\n")[1] ?? "";
    expect(signOff).toContain("It does not authorize a production promotion or a production rollback");
    expect(signOff).not.toMatch(/approved for promotion/iu);
  });
});
