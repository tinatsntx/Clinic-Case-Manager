import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SYNTHETIC_STAGING_BACKEND_URL,
  SYNTHETIC_STAGING_LABEL,
  validateSyntheticStagingEnv
} from "./web-sync-caseproof-synthetic-staging-smoke.mjs";

export const COMPOSE_PROJECT_NAME = "ccm-caseproof-synthetic-staging";
export const COMPOSE_FILE_NAME = "docker-compose.web-sync.synthetic-staging.yml";
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const COMPOSE_FILE = resolve(REPO_ROOT, COMPOSE_FILE_NAME);

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function validateLifecycleEnv(inputEnv = process.env) {
  const smokeValidation = validateSyntheticStagingEnv(inputEnv);
  const failures = [...smokeValidation.failures];
  if (trim(inputEnv.COMPOSE_PROJECT_NAME) && trim(inputEnv.COMPOSE_PROJECT_NAME) !== COMPOSE_PROJECT_NAME) {
    failures.push({ name: "COMPOSE_PROJECT_NAME", action: "This runner owns only the CaseProof synthetic staging compose project." });
  }
  if (!existsSync(COMPOSE_FILE)) {
    failures.push({ name: "compose file", action: "The isolated synthetic staging compose file is missing." });
  }
  return { ok: failures.length === 0, failures, smokeValidation, composeFile: COMPOSE_FILE };
}

export function buildComposeArgs(command, extraArgs = []) {
  const base = ["compose", "--project-name", COMPOSE_PROJECT_NAME, "--file", COMPOSE_FILE];
  if (command === "config") return [...base, "config"];
  if (command === "up") return [...base, "up", "--build", "--detach", "--wait"];
  if (command === "down") return [...base, "down", "--volumes", "--remove-orphans"];
  throw new Error(`Unsupported lifecycle command: ${command}`);
}

export function buildLifecycleCommandPlan(command) {
  if (command === "config") return [{ executable: "docker", args: buildComposeArgs("config") }];
  if (command === "up") return [{ executable: "docker", args: buildComposeArgs("up") }];
  if (command === "down") return [{ executable: "docker", args: buildComposeArgs("down") }];
  if (command === "smoke") return [{ executable: process.execPath, args: [resolve(REPO_ROOT, "scripts/web-sync-caseproof-synthetic-staging-smoke.mjs")] }];
  if (command === "rollback") {
    return [{ executable: process.execPath, args: [resolve(REPO_ROOT, "scripts/web-sync-caseproof-synthetic-staging-rollback.mjs")] }];
  }
  if (command === "reset") {
    return [
      { executable: "docker", args: buildComposeArgs("down") },
      { executable: "docker", args: buildComposeArgs("up") }
    ];
  }
  throw new Error(`Unsupported lifecycle command: ${command}`);
}

export function runProcess(executable, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(executable, args, { cwd: REPO_ROOT, stdio: "inherit", shell: false, ...options });
    child.on("error", reject);
    child.on("exit", (code) => resolvePromise(code ?? 1));
  });
}

export async function waitForSyntheticHealth(fetchImpl = globalThis.fetch, attempts = 30, delayMs = 1000) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetchImpl(`${SYNTHETIC_STAGING_BACKEND_URL}/health`, { headers: { Accept: "application/json" } });
      const body = await response.json();
      if (response.status === 200 && body?.ok === true) return;
    } catch {
      // Compose startup races are expected while the isolated database migrates.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs));
  }
  throw new Error("Synthetic staging backend health did not become ready.");
}

function usage() {
  return `Usage: node scripts/web-sync-caseproof-synthetic-staging.mjs <config|up|smoke|rollback|reset|down>\nRequires CASEPROOF_SYNTHETIC_STAGING_LABEL=${SYNTHETIC_STAGING_LABEL}.`;
}

export async function main(argv = process.argv.slice(2), baseEnv = process.env, run = runProcess, fetchImpl = globalThis.fetch) {
  const command = argv[0];
  if (argv.length !== 1 || !["config", "up", "smoke", "rollback", "reset", "down"].includes(command)) {
    process.stderr.write(`${usage()}\n`);
    return 2;
  }
  const validation = validateLifecycleEnv(baseEnv);
  if (!validation.ok) {
    process.stderr.write(`Refusing unsafe synthetic staging lifecycle request: ${validation.failures.map((failure) => failure.name).join(", ")}.\n`);
    return 2;
  }

  const steps = buildLifecycleCommandPlan(command);
  for (const step of steps) {
    const code = await run(step.executable, step.args, { env: { ...baseEnv, CASEPROOF_SYNTHETIC_STAGING_LABEL: SYNTHETIC_STAGING_LABEL } });
    if (code !== 0) return code;
    if (step.executable === "docker" && step.args.includes("up")) await waitForSyntheticHealth(fetchImpl);
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((code) => {
    process.exitCode = code;
  });
}
