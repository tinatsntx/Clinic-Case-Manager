import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  LIFECYCLE_COMMAND_TIMEOUT_MS,
  buildComposeArgs,
  runProcess,
  validateLifecycleEnv,
  waitForSyntheticHealth
} from "./web-sync-caseproof-synthetic-staging.mjs";
import {
  SYNTHETIC_STAGING_LABEL,
  SYNTHETIC_STAGING_WEB_URL
} from "./web-sync-caseproof-synthetic-staging-smoke.mjs";

const currentFile = fileURLToPath(import.meta.url);
const REPO_ROOT = resolve(dirname(currentFile), "..");
export const LOCAL_HUMAN_TRIAL_BROWSER_RUNNER = resolve(
  REPO_ROOT,
  "web/scripts/caseproof-local-human-trial.mjs"
);
export const LOCAL_HUMAN_TRIAL_PLAYWRIGHT_PACKAGE = resolve(
  REPO_ROOT,
  "web/node_modules/playwright/package.json"
);
export const LOCAL_HUMAN_TRIAL_LOCK_PATH = resolve(
  tmpdir(),
  "ccm-caseproof-local-human-trial.lock"
);
export const LOCAL_HUMAN_TRIAL_TIMEOUT_MS = 75 * 60 * 1000;
export const LOCAL_HUMAN_TRIAL_FALLBACK_CLEANUP_TIMEOUT_MS = 2 * 60 * 1000;
export const LOCAL_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE = 125;
export const LOCAL_HUMAN_TRIAL_LOCK_PORT = 47_891;
const LOCAL_HUMAN_TRIAL_LOCK_HOST = "127.0.0.1";
const HEALTH_PROBE_TIMEOUT_MS = 2_000;
const DOCKER_INSPECT_TIMEOUT_MS = 10_000;
const DOCKER_INSPECT_OUTPUT_LIMIT_BYTES = 2_048;
const LOCAL_HUMAN_TRIAL_NONCE_PATTERN = /^[a-f0-9]{64}$/u;
const LOCAL_HUMAN_TRIAL_SESSION_NONCE_ENV = "CASEPROOF_LOCAL_TRIAL_SESSION_NONCE";
const LOCAL_HUMAN_TRIAL_PARENT_PID_ENV = "CASEPROOF_LOCAL_TRIAL_PARENT_PID";
const SAFE_CHILD_ENV_KEYS = Object.freeze([
  "ALLUSERSPROFILE",
  "APPDATA",
  "COMSPEC",
  "DBUS_SESSION_BUS_ADDRESS",
  "DISPLAY",
  "DOCKER_CONFIG",
  "DYLD_LIBRARY_PATH",
  "HOME",
  "HOMEDRIVE",
  "HOMEPATH",
  "LANG",
  "LC_ALL",
  "LD_LIBRARY_PATH",
  "LOCALAPPDATA",
  "NO_COLOR",
  "OS",
  "PATH",
  "PATHEXT",
  "PLAYWRIGHT_BROWSERS_PATH",
  "PROGRAMDATA",
  "PROGRAMFILES",
  "PROGRAMFILES(X86)",
  "PROGRAMW6432",
  "SYSTEMDRIVE",
  "SYSTEMROOT",
  "TEMP",
  "TERM",
  "TMP",
  "TMPDIR",
  "USERPROFILE",
  "WAYLAND_DISPLAY",
  "WINDIR",
  "XAUTHORITY",
  "XDG_RUNTIME_DIR"
]);
const ALLOWED_LOCAL_DOCKER_ENDPOINTS = new Set([
  "npipe:////./pipe/docker_engine",
  "npipe:////./pipe/dockerDesktopLinuxEngine",
  "unix:///run/docker.sock",
  "unix:///var/run/docker.sock"
]);

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function fixedFailure(name) {
  return { name };
}

export function isLocalDockerEndpoint(value) {
  const endpoint = trim(value);
  return (
    ALLOWED_LOCAL_DOCKER_ENDPOINTS.has(endpoint) ||
    /^unix:\/\/\/run\/user\/[1-9][0-9]*\/docker\.sock$/u.test(endpoint) ||
    /^unix:\/\/\/Users\/[A-Za-z0-9._-]+\/\.docker\/run\/docker\.sock$/u.test(endpoint) ||
    /^unix:\/\/\/home\/[A-Za-z0-9._-]+\/\.docker\/(?:desktop\/)?docker\.sock$/u.test(endpoint)
  );
}

function copyAllowlistedEnv(inputEnv, keys) {
  const result = {};
  const entries = Object.entries(inputEnv);
  for (const expectedKey of keys) {
    const match = entries.find(([key, value]) =>
      key.toUpperCase() === expectedKey.toUpperCase() && typeof value === "string" && value.length > 0
    );
    if (match) result[match[0]] = match[1];
  }
  return result;
}

function dockerInspectionEnv(inputEnv) {
  return {
    ...copyAllowlistedEnv(inputEnv, SAFE_CHILD_ENV_KEYS),
    ...copyAllowlistedEnv(inputEnv, ["DOCKER_CONTEXT", "COMPOSE_CONTEXT", "DOCKER_HOST"])
  };
}

async function inspectDockerContextEndpoint(
  contextName,
  inputEnv,
  execFileImpl = execFile
) {
  const args = [
    "context",
    "inspect",
    "--format",
    "{{json .Endpoints.docker.Host}}",
    ...(contextName ? [contextName] : [])
  ];
  const stdout = await new Promise((resolvePromise, reject) => {
    execFileImpl(
      "docker",
      args,
      {
        cwd: REPO_ROOT,
        env: dockerInspectionEnv(inputEnv),
        encoding: "utf8",
        windowsHide: true,
        timeout: DOCKER_INSPECT_TIMEOUT_MS,
        maxBuffer: DOCKER_INSPECT_OUTPUT_LIMIT_BYTES
      },
      (error, output) => {
        if (error) reject(error);
        else resolvePromise(String(output));
      }
    );
  });
  const serialized = stdout.trim();
  try {
    const parsed = JSON.parse(serialized);
    return typeof parsed === "string" ? parsed : "";
  } catch {
    return serialized;
  }
}

export async function inspectLocalDockerEndpoint(
  inputEnv = process.env,
  loadContextEndpoint = inspectDockerContextEndpoint
) {
  const explicitHost = trim(inputEnv.DOCKER_HOST);
  if (explicitHost) {
    return { ok: isLocalDockerEndpoint(explicitHost), endpoint: explicitHost };
  }
  const contextName = trim(inputEnv.DOCKER_CONTEXT) || trim(inputEnv.COMPOSE_CONTEXT);
  try {
    const endpoint = await loadContextEndpoint(contextName || undefined, inputEnv);
    return { ok: isLocalDockerEndpoint(endpoint), endpoint };
  } catch {
    return { ok: false, endpoint: "" };
  }
}

function lockFailure() {
  return { ok: false, nonce: "", async release() {} };
}

function closeLockServer(server) {
  return new Promise((resolveClose) => {
    if (!server?.listening) {
      resolveClose();
      return;
    }
    server.close(() => resolveClose());
  });
}

async function acquireLoopbackMutex(createServerImpl, lockPort) {
  let server;
  try {
    server = createServerImpl((socket) => socket.destroy());
  } catch {
    return undefined;
  }
  const acquired = await new Promise((resolveListen) => {
    const onError = () => {
      server.removeListener("listening", onListening);
      resolveListen(false);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      resolveListen(true);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    try {
      server.listen({
        host: LOCAL_HUMAN_TRIAL_LOCK_HOST,
        port: lockPort,
        exclusive: true
      });
    } catch {
      server.removeListener("error", onError);
      server.removeListener("listening", onListening);
      resolveListen(false);
    }
  });
  if (!acquired) {
    await closeLockServer(server);
    return undefined;
  }
  server.on("error", () => undefined);
  return server;
}

export async function acquireLocalHumanTrialLock(
  lockPath = LOCAL_HUMAN_TRIAL_LOCK_PATH,
  dependencies = {}
) {
  const operations = dependencies.operations ?? {
    closeSync,
    openSync,
    readFileSync,
    unlinkSync,
    writeFileSync
  };
  const createServerImpl = dependencies.createServer ?? createServer;
  const createNonce = dependencies.createNonce ?? (() => randomBytes(32).toString("hex"));
  const lockPort = dependencies.lockPort ?? LOCAL_HUMAN_TRIAL_LOCK_PORT;
  if (!Number.isInteger(lockPort) || lockPort < 1 || lockPort > 65_535) return lockFailure();
  const server = await acquireLoopbackMutex(createServerImpl, lockPort);
  if (!server) return lockFailure();

  const nonce = createNonce();
  if (!LOCAL_HUMAN_TRIAL_NONCE_PATTERN.test(nonce)) {
    await closeLockServer(server);
    return lockFailure();
  }
  const record = JSON.stringify({ version: 1, pid: process.pid, nonce });
  let descriptor;
  try {
    try {
      operations.unlinkSync(lockPath);
    } catch {
      // A missing prior attestation file is the normal first-launch path.
    }
    descriptor = operations.openSync(lockPath, "wx", 0o600);
    operations.writeFileSync(descriptor, record, { encoding: "utf8" });
    operations.closeSync(descriptor);
    descriptor = undefined;
  } catch {
    if (descriptor !== undefined) {
      try {
        operations.closeSync(descriptor);
      } catch {
        // The failed create path has no reusable descriptor.
      }
    }
    try {
      if (operations.readFileSync(lockPath, "utf8") === record) operations.unlinkSync(lockPath);
    } catch {
      // The failed create path may not have produced an attestation file.
    }
    await closeLockServer(server);
    return lockFailure();
  }

  let releasePromise;
  return {
    ok: true,
    nonce,
    release() {
      if (releasePromise) return releasePromise;
      releasePromise = (async () => {
        try {
          if (operations.readFileSync(lockPath, "utf8") === record) operations.unlinkSync(lockPath);
        } catch {
          // An absent or replaced attestation is never removed by the former owner.
        } finally {
          await closeLockServer(server);
        }
      })();
      return releasePromise;
    }
  };
}

export function buildLocalHumanTrialChildEnv(inputEnv, dockerEndpoint, sessionNonce) {
  if (!isLocalDockerEndpoint(dockerEndpoint)) {
    throw new Error("Unsafe local Docker endpoint.");
  }
  if (!LOCAL_HUMAN_TRIAL_NONCE_PATTERN.test(sessionNonce)) {
    throw new Error("Invalid local trial session nonce.");
  }
  return {
    ...copyAllowlistedEnv(inputEnv, SAFE_CHILD_ENV_KEYS),
    CASEPROOF_SYNTHETIC_STAGING_LABEL: SYNTHETIC_STAGING_LABEL,
    CASEPROOF_SYNTHETIC_STAGING_PROFILE: "exact_local",
    DOCKER_HOST: dockerEndpoint,
    [LOCAL_HUMAN_TRIAL_SESSION_NONCE_ENV]: sessionNonce,
    [LOCAL_HUMAN_TRIAL_PARENT_PID_ENV]: String(process.pid)
  };
}

export function buildLocalHumanTrialLauncherPlan(
  argv = [],
  inputEnv = process.env,
  pathExists = existsSync,
  nodeVersion = process.versions.node
) {
  const mode = argv.length === 0 ? "--run" : argv[0];
  const lifecycle = validateLifecycleEnv(inputEnv);
  const failures = lifecycle.failures.map((failure) => fixedFailure(failure.name));
  if (
    argv.length > 1 ||
    !["--run", "--verify-preparation", "--verify-abort-cleanup"].includes(mode)
  ) {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_MODE"));
  }
  const profile = String(inputEnv.CASEPROOF_SYNTHETIC_STAGING_PROFILE ?? "exact_local")
    .trim()
    .toLowerCase();
  if (profile !== "exact_local") {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_LOOPBACK_ONLY"));
  }
  const nodeMajor = Number.parseInt(String(nodeVersion).split(".")[0] ?? "", 10);
  if (!Number.isSafeInteger(nodeMajor) || nodeMajor < 20) {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_NODE_RUNTIME"));
  }
  if (trim(inputEnv.DOCKER_HOST) && !isLocalDockerEndpoint(inputEnv.DOCKER_HOST)) {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_LOCAL_DOCKER"));
  }
  if (!pathExists(LOCAL_HUMAN_TRIAL_BROWSER_RUNNER)) {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_BROWSER_RUNNER"));
  }
  if (!pathExists(LOCAL_HUMAN_TRIAL_PLAYWRIGHT_PACKAGE)) {
    failures.push(fixedFailure("LOCAL_HUMAN_TRIAL_PLAYWRIGHT_DEPENDENCY"));
  }
  return {
    ok: failures.length === 0,
    failures,
    mode,
    browserCommand: {
      executable: process.execPath,
      args: [LOCAL_HUMAN_TRIAL_BROWSER_RUNNER, mode]
    },
    checks: [
      "exclusive local evaluator session",
      "local Docker endpoint attestation",
      "exact synthetic staging identity",
      "healthy loopback backend and web start or reuse",
      "visible owner workspace and claim-code preparation",
      "fresh headed participant handoff",
      "no external delivery or independent-human completion claim"
    ]
  };
}

function waitForAbortableDelay(delayMs, signal, failureName) {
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

export async function waitForLocalTrialWebReady(
  fetchImpl = globalThis.fetch,
  attempts = 30,
  delayMs = 1000,
  requestTimeoutMs = HEALTH_PROBE_TIMEOUT_MS,
  signal
) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (signal?.aborted) throw new Error("local_trial_web_interrupted");
    const controller = new AbortController();
    let timer;
    let rejectExternalAbort;
    const onExternalAbort = () => {
      controller.abort();
      rejectExternalAbort?.(new Error("local_trial_web_interrupted"));
    };
    try {
      const request = (async () => {
        const response = await fetchImpl(`${SYNTHETIC_STAGING_WEB_URL}/`, {
          headers: { Accept: "text/html" },
          signal: controller.signal
        });
        return { response, body: await response.text() };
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
            reject(new Error("local_trial_web_timeout"));
          }, requestTimeoutMs);
        })
      ]);
      if (response.status === 200 && /<div\s+id=["']root["']/iu.test(body)) return;
    } catch (error) {
      if (signal?.aborted) throw error;
      // The production web container may still be starting after Compose returns.
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);
    }
    await waitForAbortableDelay(delayMs, signal, "local_trial_web_interrupted");
  }
  throw new Error("CaseProof local trial web did not become ready.");
}

export async function isLocalSyntheticStackHealthy(fetchImpl = globalThis.fetch, signal) {
  try {
    await Promise.all([
      waitForSyntheticHealth(fetchImpl, 1, 0, HEALTH_PROBE_TIMEOUT_MS, signal),
      waitForLocalTrialWebReady(fetchImpl, 1, 0, HEALTH_PROBE_TIMEOUT_MS, signal)
    ]);
    return true;
  } catch {
    return false;
  }
}

export function formatLocalHumanTrialLauncherPlan(plan, stackWasHealthy) {
  if (!plan.ok) {
    return `${[
      "BLOCKED: CaseProof local human-trial launcher refused an unsafe request.",
      ...plan.failures.map((failure) => `- ${failure.name}`)
    ].join("\n")}\n`;
  }
  return `${[
    "START: Preparing a loopback-only CaseProof synthetic participant handoff.",
    `- stack: ${stackWasHealthy ? "healthy preflight; reconciling exact isolated stack" : "starting exact isolated stack"}`,
    "- browser: fresh distinct synthetic participant",
    "- claim handoff: visible UI only, prefilled and not submitted",
    "- independent human completion: not inferred"
  ].join("\n")}\n`;
}

function fixedLauncherFailure(writeOutput) {
  writeOutput("FAIL: CaseProof local human-trial launcher process did not complete.\n");
}

async function runFallbackOwnerCleanup(run, plan, runOptions) {
  const { signal: _ignoredSignal, ...cleanupRunOptions } = runOptions;
  try {
    return await run(plan.browserCommand.executable, [
      LOCAL_HUMAN_TRIAL_BROWSER_RUNNER,
      "--cleanup-owner-workspace"
    ], {
      ...cleanupRunOptions,
      suppressStdout: true,
      suppressStderr: true,
      timeoutMs: LOCAL_HUMAN_TRIAL_FALLBACK_CLEANUP_TIMEOUT_MS
    });
  } catch {
    return 1;
  }
}

export async function main(
  argv = process.argv.slice(2),
  inputEnv = process.env,
  run = runProcess,
  fetchImpl = globalThis.fetch,
  writeOutput = (value) => process.stdout.write(value),
  dependencies = {}
) {
  const plan = buildLocalHumanTrialLauncherPlan(
    argv,
    inputEnv,
    dependencies.pathExists ?? existsSync
  );
  if (!plan.ok) {
    writeOutput(formatLocalHumanTrialLauncherPlan(plan, false));
    return 2;
  }

  const acquireLock = dependencies.acquireLock ?? acquireLocalHumanTrialLock;
  const inspectDocker = dependencies.inspectDocker ?? inspectLocalDockerEndpoint;
  const signalTarget = dependencies.signalTarget ?? process;
  const sessionLock = await acquireLock();
  if (!sessionLock.ok || !LOCAL_HUMAN_TRIAL_NONCE_PATTERN.test(sessionLock.nonce)) {
    writeOutput("BLOCKED: Another CaseProof local human-trial session is already active.\n");
    return 3;
  }

  let stackWasHealthy = false;
  let interruptedCode;
  const runController = new AbortController();
  const removeSignalHandlers = () => {
    signalTarget.removeListener("SIGINT", onSigint);
    signalTarget.removeListener("SIGTERM", onSigterm);
  };
  const interrupt = (code) => {
    if (interruptedCode !== undefined) return;
    interruptedCode = code;
    removeSignalHandlers();
    runController.abort(code);
  };
  const onSigint = () => interrupt(130);
  const onSigterm = () => interrupt(143);
  signalTarget.once("SIGINT", onSigint);
  signalTarget.once("SIGTERM", onSigterm);
  try {
    const dockerEndpoint = await inspectDocker(inputEnv);
    if (!dockerEndpoint.ok || !isLocalDockerEndpoint(dockerEndpoint.endpoint)) {
      writeOutput("BLOCKED: CaseProof local human-trial launcher requires a local Docker endpoint.\n");
      return 2;
    }

    const childEnv = buildLocalHumanTrialChildEnv(
      inputEnv,
      dockerEndpoint.endpoint,
      sessionLock.nonce
    );
    const dockerRunOptions = {
      env: childEnv,
      signal: runController.signal,
      suppressStdout: true,
      suppressStderr: true,
      timeoutMs: LIFECYCLE_COMMAND_TIMEOUT_MS
    };
    const { signal: _ignoredDockerSignal, ...dockerCleanupOptions } = dockerRunOptions;
    stackWasHealthy = await isLocalSyntheticStackHealthy(fetchImpl, runController.signal);
    if (interruptedCode !== undefined) return interruptedCode;
    writeOutput(formatLocalHumanTrialLauncherPlan(plan, stackWasHealthy));

    let startCode;
    try {
      startCode = await run("docker", buildComposeArgs("up"), dockerRunOptions);
    } catch {
      if (!stackWasHealthy) {
        await run("docker", buildComposeArgs("down"), dockerCleanupOptions).catch(() => 1);
      }
      fixedLauncherFailure(writeOutput);
      return interruptedCode ?? 1;
    }
    if (startCode !== 0) {
      if (!stackWasHealthy) {
        await run("docker", buildComposeArgs("down"), dockerCleanupOptions).catch(() => 1);
      }
      fixedLauncherFailure(writeOutput);
      return interruptedCode ?? startCode;
    }

    try {
      await Promise.all([
        waitForSyntheticHealth(fetchImpl, 30, 1000, undefined, runController.signal),
        waitForLocalTrialWebReady(fetchImpl, 30, 1000, undefined, runController.signal)
      ]);
    } catch {
      if (!stackWasHealthy) {
        await run("docker", buildComposeArgs("down"), dockerCleanupOptions).catch(() => 1);
      }
      fixedLauncherFailure(writeOutput);
      return interruptedCode ?? 1;
    }

    const browserRunOptions = {
      env: childEnv,
      signal: runController.signal,
      suppressStderr: true,
      timeoutMs: LOCAL_HUMAN_TRIAL_TIMEOUT_MS,
      verifyProcessTreeOnExit: true
    };
    let browserCode = 1;
    try {
      browserCode = await run(
        plan.browserCommand.executable,
        plan.browserCommand.args,
        browserRunOptions
      );
    } catch {
      browserCode = 1;
    }
    if (browserCode !== 0) {
      if (browserCode === LOCAL_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE) {
        const teardownCode = await run(
          "docker",
          buildComposeArgs("down"),
          dockerCleanupOptions
        ).catch(() => 1);
        writeOutput("FAIL: CaseProof local browser process-tree shutdown could not be verified.\n");
        if (teardownCode !== 0) {
          writeOutput("FAIL: CaseProof scoped local stack teardown could not be verified.\n");
        }
        fixedLauncherFailure(writeOutput);
        return LOCAL_HUMAN_TRIAL_TREE_TERMINATION_FAILED_CODE;
      }
      const cleanupCode = await runFallbackOwnerCleanup(run, plan, browserRunOptions);
      if (cleanupCode !== 0) {
        writeOutput("FAIL: CaseProof local owner cleanup could not be verified.\n");
      }
      fixedLauncherFailure(writeOutput);
      return interruptedCode ?? (browserCode === 124 ? 124 : 1);
    }
    return 0;
  } catch {
    fixedLauncherFailure(writeOutput);
    return interruptedCode ?? 1;
  } finally {
    removeSignalHandlers();
    await sessionLock.release();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      process.stdout.write("FAIL: CaseProof local human-trial launcher process did not complete.\n");
      process.exitCode = 1;
    }
  );
}
