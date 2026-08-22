/**
 * One-command local CaseProof demo.
 *
 * Wraps the synthetic staging lifecycle runner so a reviewer does not have to
 * remember the safety label it requires. This wrapper only ever targets the
 * isolated local synthetic stack: it refuses any other profile, and it never
 * touches hosted or production resources.
 */
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SYNTHETIC_STAGING_LABEL,
  SYNTHETIC_STAGING_WEB_URL
} from "./web-sync-caseproof-synthetic-staging-smoke.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LIFECYCLE_RUNNER = resolve(REPO_ROOT, "scripts/web-sync-caseproof-synthetic-staging.mjs");
const COMMANDS = new Map([
  ["start", "up"],
  ["up", "up"],
  ["stop", "down"],
  ["down", "down"],
  ["reset", "reset"],
  ["status", "config"]
]);

function usage() {
  return [
    "Usage: node scripts/caseproof-demo.mjs <start|stop|reset|status>",
    "",
    "  start   Build and run the local CaseProof demo, then print the sign-in steps.",
    "  stop    Stop the demo and delete its isolated database volume.",
    "  reset   Rebuild the demo from a clean synthetic database.",
    "  status  Print the resolved compose configuration without starting anything.",
    "",
    "Synthetic data only. This never targets hosted or production resources."
  ].join("\n");
}

function nextSteps() {
  return [
    "",
    "CaseProof demo is running.",
    "",
    `  1. Open ${SYNTHETIC_STAGING_WEB_URL}`,
    '  2. Click "Sign in", then "Sign in as admin"',
    "  3. Open CaseProof, then start the four-packet AI evidence review",
    '  4. For a human trial, choose "Begin facilitated four-packet test"',
    "  5. Review all 20 synthetic images before recording asset acceptance",
    "",
    "  Stop it with: npm run caseproof:demo:stop  (from sync-backend/)",
    ""
  ].join("\n");
}

export async function main(argv = process.argv.slice(2), spawnImpl = spawn, baseEnv = process.env) {
  const requested = (argv[0] ?? "start").toLowerCase();
  if (argv.length > 1 || !COMMANDS.has(requested)) {
    process.stderr.write(`${usage()}\n`);
    return 2;
  }

  const command = COMMANDS.get(requested);
  const providerKey = baseEnv.OPENAI_API_KEY?.trim();
  if (
    ["up", "reset"].includes(command) &&
    (!providerKey || providerKey === "synthetic-provider-disabled")
  ) {
    process.stderr.write(
      "OPENAI_API_KEY is required to start the real four-case synthetic vision demo. No deterministic AI fallback is available.\n"
    );
    return 2;
  }
  const code = await new Promise((resolveExit) => {
    const child = spawnImpl(process.execPath, [LIFECYCLE_RUNNER, command], {
      stdio: "inherit",
      env: { ...baseEnv, CASEPROOF_SYNTHETIC_STAGING_LABEL: SYNTHETIC_STAGING_LABEL }
    });
    child.on("error", () => resolveExit(1));
    child.on("close", (exitCode) => resolveExit(exitCode ?? 1));
  });

  if (code === 0 && command === "up") {
    process.stdout.write(nextSteps());
  }
  return code;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then(
    (code) => process.exit(code),
    () => process.exit(1)
  );
}
