import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "./fixtures/migration-ledger-manifest.json";

const migrationsDir = resolve(process.cwd(), "src", "db", "migrations");

describe("migration ledger checksum manifest", () => {
  it("pins every release migration in version order using the runner's normalization", () => {
    const filenames = readdirSync(migrationsDir).filter((filename) => filename.endsWith(".sql")).sort();
    expect(filenames).toEqual(manifest.map((receipt) => receipt.filename));

    for (const [index, receipt] of manifest.entries()) {
      expect(receipt.version).toBe(index + 1);
      expect(receipt.filename).toMatch(new RegExp(`^${String(receipt.version).padStart(3, "0")}_[a-z0-9_]+\\.sql$`, "u"));
      const sql = readFileSync(resolve(migrationsDir, receipt.filename), "utf8")
        .replace(/^\uFEFF/u, "")
        .replace(/\r\n?/gu, "\n");
      expect(createHash("sha256").update(sql, "utf8").digest("hex"), receipt.filename)
        .toBe(receipt.checksum_sha256);
    }
  });

  it("keeps the reserved 041 and 042 filenames and checksums from release 7ce4d0bd", () => {
    expect(manifest.slice(40, 42)).toEqual([
      {
        version: 41,
        filename: "041_improvement_event_receipt_retention.sql",
        checksum_sha256: "baed85386073b160c20c6daf6fb3e050dab72f66b77f115419e3e7b61b1f365b"
      },
      {
        version: 42,
        filename: "042_improvement_event_replay_keys.sql",
        checksum_sha256: "f95cfaeafb538322f154e382ac7cb0a26ed2cfecd2fa741b1516d991fbc195f3"
      }
    ]);
  });
});
