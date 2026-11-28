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

  it("keeps the rollback target on the /health check and the sign-off non-authorizing", () => {
    expect(record).toContain("production must keep `healthCheckPath: /health`");
    const signOff = record.split("## Owner sign-off\n")[1] ?? "";
    expect(signOff).toContain("It does not authorize a production promotion or a production rollback");
    expect(signOff).not.toMatch(/approved for promotion/iu);
  });
});
