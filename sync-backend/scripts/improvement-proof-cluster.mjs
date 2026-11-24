// DEV-ONLY disposable PostgreSQL cluster for scripts/improvement-analysis-local-proof.mjs and the
// live proof tests. SYNTHETIC DATA ONLY.
//
// The proof never connects to a database it did not create. Given IMPROVEMENT_PROOF_PG_BIN (an
// absolute directory holding initdb, pg_ctl, and postgres), startProofCluster:
//   1. creates a FRESH private directory with mkdtemp (mode 700, owned by the current uid);
//   2. runs initdb into <dir>/data with trust auth (no password exists anywhere), no locale;
//   3. creates the proof database in single-user mode (postgres --single: no socket, no network);
//   4. starts the postmaster as a direct child with listen_addresses='' (no TCP at all) and
//      unix_socket_directories=<dir> ONLY (socket mode 700), so its one socket is
//      <dir>/.s.PGSQL.<port>, in a directory no other process has ever seen;
//   5. waits for postmaster.pid to report "ready" for that exact child pid, then verifies, BEFORE
//      anyone connects, that the child pid alone holds the listening socket at that path
//      (checkSocketHeldByPostmaster in scripts/improvement-proof-db-guard.mjs).
// stop() shuts the cluster down (fast, then immediate, then kill) and removes the whole directory;
// stopSync() is the same for process-exit paths. Children get a minimal environment (no PG*
// variables), so nothing from the caller's environment can redirect them.
//
// Signal safety: a caller creates createProofClusterCleanup() and installs its exit/SIGINT/SIGTERM
// handlers BEFORE calling startProofCluster({ cleanup }). startProofCluster hands the registry the
// directory immediately after mkdtemp and the postmaster immediately after spawn (no await between
// either step and its registration), so a signal at any point during startup (initdb, database
// creation, readiness wait, socket verification) still stops the postmaster and removes the
// directory.
// No shebang: this file must stay importable by Vitest/vite-node.

import { spawn, spawnSync } from "node:child_process";
import { accessSync, chmodSync, constants as fsConstants, existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { checkSocketHeldByPostmaster, proofDatabaseNamePrefix } from "./improvement-proof-db-guard.mjs";

/** The only role in the proof cluster (initdb bootstrap superuser; trust auth on the private socket). */
export const proofClusterUser = "ccm_proof";
/** Port only names the socket file (listen_addresses='' opens no TCP port). */
export const proofClusterPort = "55432";
export const proofClusterDirPrefix = "ccm-improvement-proof-";
const requiredBinaries = ["initdb", "pg_ctl", "postgres"];

export class ProofClusterError extends Error {
  constructor(message) {
    super(message);
    this.name = "ProofClusterError";
  }
}

/** Returns a refusal reason unless `pgBin` is an absolute directory holding initdb, pg_ctl, postgres. */
export function checkPgBin(pgBin) {
  if (!pgBin) return "set IMPROVEMENT_PROOF_PG_BIN to a directory holding initdb, pg_ctl, and postgres (the proof starts its own disposable cluster)";
  if (!isAbsolute(pgBin)) return "IMPROVEMENT_PROOF_PG_BIN must be an absolute directory path";
  try {
    if (!statSync(pgBin).isDirectory()) return "IMPROVEMENT_PROOF_PG_BIN is not a directory";
  } catch {
    return "IMPROVEMENT_PROOF_PG_BIN does not exist";
  }
  for (const binary of requiredBinaries) {
    try {
      accessSync(join(pgBin, binary), fsConstants.X_OK);
    } catch {
      return `IMPROVEMENT_PROOF_PG_BIN has no executable ${binary}`;
    }
  }
  return null;
}

/** Minimal child environment: no PG* variables, C locale. */
function clusterEnv() {
  return { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? tmpdir(), LC_ALL: "C", LANG: "C" };
}

/** The socket URL for `database` on a cluster rooted at `socketDir` (no userinfo, no password). */
export function proofClusterDatabaseUrl(socketDir, database, port = proofClusterPort, user = proofClusterUser) {
  const params = new URLSearchParams({ host: socketDir, port, user });
  return `postgres:///${encodeURIComponent(database)}?${params.toString()}`;
}

function readPostmasterPid(dataDir) {
  try {
    const lines = readFileSync(join(dataDir, "postmaster.pid"), "utf8").split("\n");
    return { pid: Number(lines[0]), status: (lines[7] ?? "").trim() };
  } catch {
    return null;
  }
}

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

/** Blocks the thread for `ms` (process-exit and signal paths cannot await). */
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * True while `pid` is a live process. A zombie (exited, not yet reaped: Node cannot reap a child
 * while a synchronous exit or signal handler runs) counts as gone. Uses procfs where present.
 */
export function processAlive(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const state = stat.slice(stat.lastIndexOf(")") + 2).charAt(0);
    return state !== "Z" && state !== "X";
  } catch {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  }
}

function waitForExitSync(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (processAlive(pid)) {
    if (Date.now() >= deadline) return false;
    sleepSync(25);
  }
  return true;
}

/**
 * Cleanup registry for one proof cluster. Create it (and install the process exit/signal handlers
 * that call stopSync) before startProofCluster, which registers each resource as soon as it exists:
 *   trackRoot(root, dataDir, pgBin) right after mkdtemp;
 *   trackChild(child) right after spawning the postmaster.
 * stopSync() is synchronous and idempotent: it stops the postmaster (SIGQUIT, waiting for it to
 * exit, SIGKILL if it does not), stops any postmaster still recorded in <dataDir>/postmaster.pid,
 * and removes the whole directory.
 */
export function createProofClusterCleanup() {
  let root = null;
  let dataDir = null;
  let pgBin = null;
  let child = null;
  let removed = false;
  const childRunning = () => child !== null && child.exitCode === null && child.signalCode === null && processAlive(child.pid);
  const removeRoot = () => {
    if (root === null || removed) return;
    removed = true;
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  };
  return {
    trackRoot(trackedRoot, trackedDataDir, trackedPgBin) {
      root = trackedRoot;
      dataDir = trackedDataDir;
      pgBin = trackedPgBin;
    },
    trackChild(trackedChild) {
      child = trackedChild;
    },
    get root() {
      return root;
    },
    get child() {
      return child;
    },
    childRunning,
    removeRoot,
    stopSync() {
      if (childRunning()) {
        // Immediate shutdown; the postmaster takes its backends down with it before it exits.
        try {
          child.kill("SIGQUIT");
        } catch {
          // already gone
        }
        if (!waitForExitSync(child.pid, 10_000)) {
          try {
            child.kill("SIGKILL");
          } catch {
            // already gone
          }
          waitForExitSync(child.pid, 5_000);
        }
      }
      if (dataDir !== null && pgBin !== null && existsSync(join(dataDir, "postmaster.pid"))) {
        spawnSync(join(pgBin, "pg_ctl"), ["stop", "-D", dataDir, "-m", "immediate", "-w", "-t", "10"], { env: clusterEnv(), stdio: "ignore" });
      }
      removeRoot();
    }
  };
}

/**
 * Starts a fresh disposable cluster (see file header). Resolves with
 * { root, dataDir, socketDir, port, user, database, databaseUrl, postmasterPid, stop, stopSync }.
 * On any failure the directory is removed and the postmaster (if started) is stopped first.
 */
export async function startProofCluster({
  pgBin,
  database = proofDatabaseNamePrefix,
  timeoutMs = 60_000,
  cleanup = createProofClusterCleanup()
} = {}) {
  const binRefusal = checkPgBin(pgBin);
  if (binRefusal) throw new ProofClusterError(binRefusal);
  if (!database.startsWith(proofDatabaseNamePrefix) || !/^[a-z0-9_]+$/u.test(database)) {
    throw new ProofClusterError(`proof database name must start with ${proofDatabaseNamePrefix}`);
  }

  const root = mkdtempSync(join(tmpdir(), proofClusterDirPrefix));
  const dataDir = join(root, "data");
  // Registered before anything else can happen: a signal from here on removes the directory.
  cleanup.trackRoot(root, dataDir, pgBin);
  chmodSync(root, 0o700);
  let child = null;
  let stderr = "";

  const running = () => cleanup.childRunning();
  const stopSync = () => cleanup.stopSync();
  const stop = async () => {
    if (running()) {
      const exited = new Promise((resolveExit) => child.once("exit", resolveExit));
      const waitFor = (ms) => Promise.race([exited.then(() => true), sleep(ms).then(() => false)]);
      child.kill("SIGINT"); // fast shutdown
      if (!(await waitFor(15_000)) && running()) {
        child.kill("SIGQUIT"); // immediate shutdown
        if (!(await waitFor(5_000)) && running()) {
          child.kill("SIGKILL");
          await waitFor(5_000);
        }
      }
    }
    cleanup.stopSync();
  };

  try {
    const rootStat = lstatSync(root);
    const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || rootStat.uid !== uid || (rootStat.mode & 0o077) !== 0) {
      throw new ProofClusterError("fresh proof cluster directory is not a private (700) directory owned by the current uid");
    }

    const init = spawnSync(
      join(pgBin, "initdb"),
      ["-D", dataDir, "-U", proofClusterUser, "--auth=trust", "--no-locale", "-E", "UTF8", "--no-sync", "--no-instructions"],
      { env: clusterEnv(), encoding: "utf8", timeout: timeoutMs }
    );
    if (init.status !== 0) throw new ProofClusterError(`initdb failed: ${(init.stderr || init.stdout || "").trim().slice(-400)}`);

    // Single-user mode reads commands from stdin and opens no socket.
    const created = spawnSync(
      join(pgBin, "postgres"),
      ["--single", "-D", dataDir, "-c", "listen_addresses=", "-c", `unix_socket_directories=${root}`, "postgres"],
      { env: clusterEnv(), encoding: "utf8", input: `CREATE DATABASE ${database};\n`, timeout: timeoutMs }
    );
    if (created.status !== 0 || /\bERROR\b|\bFATAL\b/u.test(`${created.stdout}\n${created.stderr}`)) {
      throw new ProofClusterError(`could not create ${database}: ${(created.stderr || created.stdout || "").trim().slice(-400)}`);
    }

    child = spawn(
      join(pgBin, "postgres"),
      [
        "-D", dataDir,
        "-c", "listen_addresses=",
        "-c", `unix_socket_directories=${root}`,
        "-c", "unix_socket_permissions=0700",
        "-c", `port=${proofClusterPort}`,
        "-c", "fsync=off",
        "-c", "synchronous_commit=off",
        "-c", "full_page_writes=off",
        "-c", "log_min_messages=warning"
      ],
      { env: clusterEnv(), stdio: ["ignore", "ignore", "pipe"] }
    );
    // Registered in the same synchronous step as the spawn: a signal from here on stops it.
    cleanup.trackChild(child);
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-4_000);
    });

    const deadline = Date.now() + timeoutMs;
    let ready = false;
    while (Date.now() < deadline) {
      if (!running()) throw new ProofClusterError(`postmaster exited during startup: ${stderr.trim().slice(-400)}`);
      const pidFile = readPostmasterPid(dataDir);
      if (pidFile && pidFile.pid === child.pid && pidFile.status === "ready" && existsSync(join(root, `.s.PGSQL.${proofClusterPort}`))) {
        ready = true;
        break;
      }
      await sleep(100);
    }
    if (!ready) throw new ProofClusterError("postmaster did not become ready in time");

    // Verified before any connection: the one listening socket at that path is our child's.
    const socketRefusal = checkSocketHeldByPostmaster(root, proofClusterPort, child.pid);
    if (socketRefusal) throw new ProofClusterError(socketRefusal);

    return Object.freeze({
      root,
      dataDir,
      socketDir: root,
      port: proofClusterPort,
      user: proofClusterUser,
      database,
      databaseUrl: proofClusterDatabaseUrl(root, database),
      postmasterPid: child.pid,
      running,
      stop,
      stopSync
    });
  } catch (error) {
    await stop().catch(() => stopSync());
    throw error;
  }
}
