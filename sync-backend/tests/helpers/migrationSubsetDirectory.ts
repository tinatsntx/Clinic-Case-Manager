import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const releaseMigrationsDir = resolve("src", "db", "migrations");

export async function withMigrationSubsetDirectory<T>(
  throughVersion: number,
  run: (directory: string) => Promise<T>
): Promise<T> {
  const directory = mkdtempSync(join(tmpdir(), "ccm-migration-subset-"));
  try {
    for (const filename of readdirSync(releaseMigrationsDir)) {
      const version = /^(\d{3})_[a-z0-9_]+\.sql$/u.exec(filename);
      if (version && Number(version[1]) <= throughVersion) {
        copyFileSync(join(releaseMigrationsDir, filename), join(directory, filename));
      }
    }
    return await run(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
