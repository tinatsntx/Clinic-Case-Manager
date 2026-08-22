import { execFile, spawn } from "node:child_process";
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
const PROCESS_REAP_TIMEOUT_MS = 2_000;
const PROCESS_REAP_POLL_MS = 50;
const WINDOWS_PROCESS_QUERY_TIMEOUT_MS = 5_000;
const WINDOWS_PROCESS_QUERY_MAX_BYTES = 1024 * 1024;
const WINDOWS_PROCESS_QUERY = [
  "$ErrorActionPreference='Stop'",
  "$rows=@(Get-CimInstance Win32_Process | ForEach-Object {",
  "  $created=if ($_.CreationDate) { $_.CreationDate.ToUniversalTime().Ticks.ToString() } else { '' }",
  "  [pscustomobject]@{pid=[int]$_.ProcessId;parentPid=[int]$_.ParentProcessId;created=$created}",
  "})",
  "[Console]::Out.Write(($rows | ConvertTo-Json -Compress))"
].join("; ");

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function positivePid(value) {
  return Number.isInteger(value) && value > 0;
}

function wait(delayMs) {
  return new Promise((resolveWait) => setTimeout(resolveWait, delayMs));
}

function abortableDelay(delayMs, signal, failureName) {
  if (signal?.aborted) return Promise.reject(new Error(failureName));
  if (delayMs <= 0) return Promise.resolve();
  return new Promise((resolveDelay, rejectDelay) => {
    const onAbort = () => {
      clearTimeout(timer);
      rejectDelay(new Error(failureName));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolveDelay();
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function posixGroupIsRunning(pid, killProcess) {
  try {
    killProcess(-pid, 0);
    return true;
  } catch (error) {
    return error?.code !== "ESRCH";
  }
}

function windowsSystemEnvironment(inputEnv = process.env) {
  const allowed = new Set([
    "APPDATA",
    "COMSPEC",
    "LOCALAPPDATA",
    "PATH",
    "PATHEXT",
    "PROGRAMDATA",
    "SYSTEMROOT",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "WINDIR"
  ]);
  return Object.fromEntries(
    Object.entries(inputEnv).filter(([key, value]) =>
      allowed.has(key.toUpperCase()) && typeof value === "string" && value.length > 0
    )
  );
}

export function readWindowsProcessTable(execFileImpl = execFile, inputEnv = process.env) {
  return new Promise((resolveTable, rejectTable) => {
    execFileImpl(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", WINDOWS_PROCESS_QUERY],
      {
        encoding: "utf8",
        env: windowsSystemEnvironment(inputEnv),
        maxBuffer: WINDOWS_PROCESS_QUERY_MAX_BYTES,
        timeout: WINDOWS_PROCESS_QUERY_TIMEOUT_MS,
        windowsHide: true
      },
      (error, stdout) => {
        if (error) {
          rejectTable(error);
          return;
        }
        try {
          const parsed = JSON.parse(String(stdout).trim() || "[]");
          const rows = Array.isArray(parsed) ? parsed : [parsed];
          resolveTable(rows.filter((row) =>
            positivePid(row?.pid) &&
            Number.isInteger(row?.parentPid) &&
            row.parentPid >= 0 &&
            typeof row?.created === "string" &&
            row.created.length > 0
          ));
        } catch (parseError) {
          rejectTable(parseError);
        }
      }
    );
  });
}

function windowsTreeIdentities(rows, rootPid) {
  const byPid = new Map(rows.map((row) => [row.pid, row]));
  const children = new Map();
  for (const row of rows) {
    const list = children.get(row.parentPid) ?? [];
    list.push(row.pid);
    children.set(row.parentPid, list);
  }
  const identities = new Set();
  const pending = [rootPid];
  const visited = new Set();
  while (pending.length > 0) {
    const currentPid = pending.pop();
    if (visited.has(currentPid)) continue;
    visited.add(currentPid);
    const row = byPid.get(currentPid);
    if (row) identities.add(`${row.pid}:${row.created}`);
    pending.push(...(children.get(currentPid) ?? []));
  }
  return identities;
}

async function invokeWindowsTreeKill(pid, spawnImpl) {
  return new Promise((resolveStop) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolveStop(ok);
    };
    let killer;
    try {
      killer = spawnImpl("taskkill", ["/PID", String(pid), "/T", "/F"], {
        shell: false,
        stdio: "ignore",
        windowsHide: true
      });
    } catch {
      finish(false);
      return;
    }
    killer.once("error", () => finish(false));
    killer.once("exit", (code) => finish(code === 0));
  });
}

async function stopWindowsProcessTree(
  pid,
  spawnImpl,
  loadProcessTable,
  waitImpl,
  reapTimeoutMs,
  reapPollMs
) {
  let initialRows;
  let targetIdentities;
  try {
    initialRows = await loadProcessTable();
    targetIdentities = windowsTreeIdentities(initialRows, pid);
  } catch {
    return false;
  }
  if (targetIdentities.size === 0) return true;
  const killPids = initialRows.some((row) => row.pid === pid)
    ? [pid]
    : [...targetIdentities].map((identity) => Number.parseInt(identity, 10));
  for (const killPid of killPids) {
    await invokeWindowsTreeKill(killPid, spawnImpl);
  }

  const reapChecks = Math.max(1, Math.ceil(reapTimeoutMs / reapPollMs));
  for (let attempt = 0; attempt < reapChecks; attempt += 1) {
    let currentIdentities;
    try {
      const rows = await loadProcessTable();
      currentIdentities = new Set(rows.map((row) => `${row.pid}:${row.created}`));
    } catch {
      return false;
    }
    if (![...targetIdentities].some((identity) => currentIdentities.has(identity))) return true;
    await waitImpl(reapPollMs);
  }
  return false;
}

export async function terminateProcessTree(child, options = {}) {
  const platform = options.platform ?? process.platform;
  const spawnImpl = options.spawnImpl ?? spawn;
  const killProcess = options.killProcess ?? process.kill;
  const waitImpl = options.waitImpl ?? wait;
  const forceKillDelayMs = options.forceKillDelayMs ?? FORCE_KILL_DELAY_MS;
  const reapTimeoutMs = options.reapTimeoutMs ?? PROCESS_REAP_TIMEOUT_MS;
  const reapPollMs = Math.max(1, options.reapPollMs ?? PROCESS_REAP_POLL_MS);
  const loadWindowsProcessTable = options.readWindowsProcessTable ?? readWindowsProcessTable;
  const pid = child?.pid;
  if (!positivePid(pid)) return false;

  if (platform === "win32") {
    return stopWindowsProcessTree(
      pid,
      spawnImpl,
      loadWindowsProcessTable,
      waitImpl,
      reapTimeoutMs,
      reapPollMs
    );
  }

  try {
    killProcess(-pid, "SIGTERM");
  } catch (error) {
    return error?.code === "ESRCH";
  }

  const gracefulChecks = Math.max(1, Math.ceil(forceKillDelayMs / reapPollMs));
  for (let attempt = 0; attempt < gracefulChecks; attempt += 1) {
    if (!posixGroupIsRunning(pid, killProcess)) return true;
    await waitImpl(reapPollMs);
  }

  try {
    killProcess(-pid, "SIGKILL");
  } catch (error) {
    if (error?.code !== "ESRCH") return false;
  }

  const reapChecks = Math.max(1, Math.ceil(reapTimeoutMs / reapPollMs));
  for (let attempt = 0; attempt < reapChecks; attempt += 1) {
    if (!posixGroupIsRunning(pid, killProcess)) return true;
    await waitImpl(reapPollMs);
  }
  return !posixGroupIsRunning(pid, killProcess);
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
  if (command === "concurrency") {
    return [
      ...base,
      "exec",
      "-T",
      "caseproof-synthetic-staging-backend",
      "node",
      "dist/rehearsal/runCaseProofSyntheticTrialConcurrency.js",
      ...extraArgs
    ];
  }
  throw new Error(`Unsupported lifecycle command: ${command}`);
}

export function buildLifecycleCommandPlan(command) {
  if (command === "config") return [{ executable: "docker", args: buildComposeArgs("config") }];
  if (command === "up") return [{ executable: "docker", args: buildComposeArgs("up") }];
  if (command === "down") return [{ executable: "docker", args: buildComposeArgs("down") }];
  if (command === "concurrency") {
    return [{ executable: "docker", args: buildComposeArgs("concurrency") }];
  }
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
      suppressStdout = false,
      suppressStderr = false,
      verifyProcessTreeOnExit = false,
      signal,
      platform = process.platform,
      spawnImpl = spawn,
      killProcess = process.kill,
      waitImpl = wait,
      readWindowsProcessTable: loadWindowsProcessTable = readWindowsProcessTable,
      forceKillDelayMs = FORCE_KILL_DELAY_MS,
      reapTimeoutMs = PROCESS_REAP_TIMEOUT_MS,
      reapPollMs = PROCESS_REAP_POLL_MS,
      ...spawnOptions
    } = options;
    if (signal?.aborted) {
      resolvePromise(Number.isInteger(signal.reason) ? signal.reason : 1);
      return;
    }
    const child = spawnImpl(executable, args, {
      cwd: REPO_ROOT,
      detached: platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
      windowsHide: true,
      ...spawnOptions
    });
    let settled = false;
    let terminationCode;
    let outputBytes = 0;
    let outputTruncated = false;
    const finish = (code, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolvePromise(code);
    };
    const requestTermination = (code) => {
      if (terminationCode !== undefined) return;
      terminationCode = code;
      void terminateProcessTree(child, {
        platform,
        spawnImpl,
        killProcess,
        waitImpl,
        readWindowsProcessTable: loadWindowsProcessTable,
        forceKillDelayMs,
        reapTimeoutMs,
        reapPollMs
      }).then(
        (verified) => finish(verified ? code : 125),
        () => finish(125)
      );
    };
    const onAbort = () => {
      const requestedCode = Number.isInteger(signal?.reason) ? signal.reason : 1;
      requestTermination(requestedCode);
    };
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
    child.stdout.on("data", (chunk) => {
      if (!suppressStdout) forward(process.stdout, chunk);
    });
    child.stderr.on("data", (chunk) => {
      if (!suppressStderr) forward(process.stderr, chunk);
    });
    const timeout = setTimeout(() => {
      requestTermination(124);
    }, timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (error) => {
      if (terminationCode === undefined) finish(1, error);
    });
    child.on("exit", (code) => {
      if (terminationCode !== undefined) return;
      if (verifyProcessTreeOnExit) requestTermination(code ?? 1);
      else finish(code ?? 1);
    });
  });
}

export async function waitForSyntheticHealth(
  fetchImpl = globalThis.fetch,
  attempts = 30,
  delayMs = 1000,
  requestTimeoutMs = LIFECYCLE_HEALTH_REQUEST_TIMEOUT_MS,
  signal
) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (signal?.aborted) throw new Error("synthetic_health_interrupted");
    const controller = new AbortController();
    let timer;
    let rejectExternalAbort;
    const onExternalAbort = () => {
      controller.abort();
      rejectExternalAbort?.(new Error("synthetic_health_interrupted"));
    };
    try {
      const request = (async () => {
        const response = await fetchImpl(`${SYNTHETIC_STAGING_BACKEND_URL}/health`, {
          headers: { Accept: "application/json" },
          signal: controller.signal
        });
        return { response, body: await response.json() };
      })();
      const externalAbort = new Promise((_, reject) => {
        rejectExternalAbort = reject;
        signal?.addEventListener("abort", onExternalAbort, { once: true });
      });
      const { response, body } = await Promise.race([
        request,
        externalAbort,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error("synthetic_health_timeout"));
          }, requestTimeoutMs);
        })
      ]);
      if (response.status === 200 && body?.ok === true) return;
    } catch (error) {
      if (signal?.aborted) throw error;
      // Compose startup races are expected while the isolated database migrates.
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);
    }
    await abortableDelay(delayMs, signal, "synthetic_health_interrupted");
  }
  throw new Error("Synthetic staging backend health did not become ready.");
}

function usage() {
  return `Usage: node scripts/web-sync-caseproof-synthetic-staging.mjs <config|up|smoke|concurrency|rollback|reset|down>\nRequires CASEPROOF_SYNTHETIC_STAGING_LABEL=${SYNTHETIC_STAGING_LABEL}.`;
}

export async function main(argv = process.argv.slice(2), baseEnv = process.env, run = runProcess, fetchImpl = globalThis.fetch) {
  const command = argv[0];
  if (
    argv.length !== 1 ||
    !["config", "up", "smoke", "concurrency", "rollback", "reset", "down"].includes(command)
  ) {
    process.stderr.write(`${usage()}\n`);
    return 2;
  }
  const validation = validateLifecycleEnv(baseEnv);
  if (!validation.ok) {
    process.stderr.write(`Refusing unsafe synthetic staging lifecycle request: ${validation.failures.map((failure) => failure.name).join(", ")}.\n`);
    return 2;
  }

  const runOptions = {
    env: {
      ...baseEnv,
      CASEPROOF_SYNTHETIC_STAGING_LABEL: SYNTHETIC_STAGING_LABEL,
      OPENAI_API_KEY: baseEnv.OPENAI_API_KEY?.trim() || "synthetic-provider-disabled"
    },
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
