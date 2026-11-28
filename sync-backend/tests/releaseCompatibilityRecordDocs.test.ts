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
});
