import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";

// Models Windows' process.env: keys keep their spelling, but every lookup ignores case (process.env.PGOPTIONS also
// finds a "pgoptions" entry). Undefined values are omitted.
export function caseInsensitiveEnv(entries: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const byName = new Map<string, [string, string]>();
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined) byName.set(key.toUpperCase(), [key, value]);
  }
  const lookup = (prop: string | symbol) => (typeof prop === "string" ? byName.get(prop.toUpperCase()) : undefined);
  return new Proxy({} as NodeJS.ProcessEnv, {
    get: (_target, prop) => lookup(prop)?.[1],
    has: (_target, prop) => lookup(prop) !== undefined,
    ownKeys: () => [...byName.values()].map(([key]) => key),
    getOwnPropertyDescriptor: (_target, prop) => {
      const entry = lookup(prop);
      return entry ? { value: entry[1], writable: true, enumerable: true, configurable: true } : undefined;
    }
  });
}

type CliMain = (argv: string[], baseEnv: NodeJS.ProcessEnv, options?: { platform?: string }) => number;

// Runs a CLI's exported main() in process (a spawned child on this host could not have a case-insensitive
// environment), capturing stdout. With `fileText`, it is written verbatim to a temporary --env-file.
export function runCliInProcess(
  main: CliMain,
  baseEnv: NodeJS.ProcessEnv,
  { fileText, platform }: { fileText?: string; platform?: string } = {}
) {
  const directory = fileText === undefined ? undefined : mkdtempSync(join(tmpdir(), "ccm-case-insensitive-env-"));
  let stdout = "";
  const write = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    stdout += String(chunk);
    return true;
  });
  try {
    const argv: string[] = [];
    if (directory) {
      const envFile = join(directory, "target.env");
      writeFileSync(envFile, fileText as string);
      argv.push("--env-file", envFile);
    }
    return { status: main(argv, baseEnv, { platform }), stdout };
  } finally {
    write.mockRestore();
    if (directory) rmSync(directory, { recursive: true, force: true });
  }
}

// Failure names in a CLI report, in any letter case (a shell-only Windows variable is named as the shell spells it).
export function reportFailureNames(stdout: string) {
  const failed = stdout.split("Failed checks:")[1] ?? "";
  return [...failed.matchAll(/^- ([A-Za-z0-9_]+):/gmu)].map((match) => match[1]);
}
