import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../src/db/migrate";

const tempDirectories: string[] = [];

function migrationDirectory(files: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), "ccm-migrations-"));
  tempDirectories.push(directory);
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(directory, name), sql);
  return directory;
}

afterEach(() => {
  for (const directory of tempDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("database migration runner", () => {
  it("runs each ordered migration in its own committed transaction", async () => {
    const query = vi.fn(async () => undefined);
    const release = vi.fn();
    const end = vi.fn(async () => undefined);
    const createPool = vi.fn(() => ({
      connect: async () => ({ query, release }),
      end
    }));
    const migrationsDir = migrationDirectory({
      "002_second.sql": "SELECT 'second';",
      "001_first.sql": "SELECT 'first';"
    });

    await runMigrations("postgresql://placeholder", { createPool, migrationsDir });

    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      "BEGIN",
      "SELECT 'first';",
      "COMMIT",
      "BEGIN",
      "SELECT 'second';",
      "COMMIT"
    ]);
    expect(release).toHaveBeenCalledOnce();
    expect(end).toHaveBeenCalledOnce();
  });

  it("rolls back a failed migration, stops the sequence, and releases resources", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql === "SELECT 'fail';") throw new Error("expected migration failure");
    });
    const release = vi.fn();
    const end = vi.fn(async () => undefined);
    const migrationsDir = migrationDirectory({
      "001_fail.sql": "SELECT 'fail';",
      "002_never.sql": "SELECT 'never';"
    });

    await expect(
      runMigrations("postgresql://placeholder", {
        createPool: () => ({ connect: async () => ({ query, release }), end }),
        migrationsDir
      })
    ).rejects.toThrow("expected migration failure");

    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      "BEGIN",
      "SELECT 'fail';",
      "ROLLBACK"
    ]);
    expect(release).toHaveBeenCalledOnce();
    expect(end).toHaveBeenCalledOnce();
  });
});
