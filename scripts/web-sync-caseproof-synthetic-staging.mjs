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
export const LIFECYCLE_COMMAND_TIMEOUT_MS = 10 * 60 * 1000;
export const LIFECYCLE_HEALTH_REQUEST_TIMEOUT_MS = 5_000;
export const LIFECYCLE_OUTPUT_LIMIT_BYTES = 512 * 1024;
const FORCE_KILL_DELAY_MS = 5_000;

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
    const {
      timeoutMs = LIFECYCLE_COMMAND_TIMEOUT_MS,
      stdio: _ignoredStdio,
      ...spawnOptions
    } = options;
    const child = spawn(executable, args, {
      cwd: REPO_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
      ...spawnOptions
    });
    let timedOut = false;
    let forceKillTimer;
    let outputBytes = 0;
    let outputTruncated = false;
    const forward = (stream, chunk) => {
      if (outputBytes >= LIFECYCLE_OUTPUT_LIMIT_BYTES) {
        if (!outputTruncated) {
          outputTruncated = true;
          stream.write("Synthetic staging lifecycle output truncated.\n");
        }
        return;
      }
      const remaining = LIFECYCLE_OUTPUT_LIMIT_BYTES - outputBytes;
      const bounded = chunk.subarray(0, remaining);
      outputBytes += bounded.byteLength;
      stream.write(bounded);
      if (bounded.byteLength < chunk.byteLength && !outputTruncated) {
        outputTruncated = true;
        stream.write("\nSynthetic staging lifecycle output truncated.\n");
      }
    };
    child.stdout.on("data", (chunk) => forward(process.stdout, chunk));
    child.stderr.on("data", (chunk) => forward(process.stderr, chunk));
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      forceKillTimer = setTimeout(() => child.kill("SIGKILL"), FORCE_KILL_DELAY_MS);
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timeout);
      clearTimeout(forceKillTimer);
      if (timedOut) resolvePromise(124);
      else reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timeout);
      clearTimeout(forceKillTimer);
      resolvePromise(timedOut ? 124 : (code ?? 1));
    });
  });
}

export async function waitForSyntheticHealth(
  fetchImpl = globalThis.fetch,
  attempts = 30,
  delayMs = 1000,
  requestTimeoutMs = LIFECYCLE_HEALTH_REQUEST_TIMEOUT_MS
) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    let timer;
    try {
      const request = (async () => {
        const response = await fetchImpl(`${SYNTHETIC_STAGING_BACKEND_URL}/health`, {
          headers: { Accept: "application/json" },
          signal: controller.signal
        });
        return { response, body: await response.json() };
      })();
      const { response, body } = await Promise.race([
        request,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error("synthetic_health_timeout"));
          }, requestTimeoutMs);
        })
      ]);
      if (response.status === 200 && body?.ok === true) return;
    } catch {
      // Compose startup races are expected while the isolated database migrates.
    } finally {
      clearTimeout(timer);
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

  const runOptions = {
    env: { ...baseEnv, CASEPROOF_SYNTHETIC_STAGING_LABEL: SYNTHETIC_STAGING_LABEL },
    timeoutMs: LIFECYCLE_COMMAND_TIMEOUT_MS
  };
  const cleanupFailedStart = async () => {
    if (!["up", "reset"].includes(command)) return;
    await run("docker", buildComposeArgs("down"), runOptions).catch(() => 1);
  };
  const steps = buildLifecycleCommandPlan(command);
  for (const step of steps) {
    const code = await run(step.executable, step.args, runOptions);
    if (code !== 0) {
      await cleanupFailedStart();
      return code;
    }
    if (step.executable === "docker" && step.args.includes("up")) {
      try {
        await waitForSyntheticHealth(fetchImpl);
      } catch {
        await cleanupFailedStart();
        return 1;
      }
    }
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((code) => {
    process.exitCode = code;
  });
}
