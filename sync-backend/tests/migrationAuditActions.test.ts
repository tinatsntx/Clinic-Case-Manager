import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { auditActions } from "../src/types";

function readMigration(name: string): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", name), "utf8");
}

describe("audit action migrations", () => {
  it("keeps every rerunnable audit constraint migration compatible with current audit actions", () => {
    const migrations = [
      "002_audit_import_action.sql",
      "003_import_sessions.sql",
      "004_iphone_sync_audit_actions.sql"
    ];

    for (const migration of migrations) {
      const sql = readMigration(migration);

      for (const action of auditActions) {
        expect(sql, `${migration} should allow ${action}`).toContain(`'${action}'`);
      }
    }
  });
});
