// DEV-ONLY listener for scripts/improvement-analysis-local-proof.mjs. SYNTHETIC DATA ONLY.
// src/server.ts always binds 0.0.0.0 and has no host setting, so the proof uses this launcher to
// build the same app and listen on 127.0.0.1 with an OS-assigned port. It reports the bound
// address on stdout as one line; the proof verifies it before seeding anything.
//
// The parent starts its own disposable cluster (scripts/improvement-proof-cluster.mjs) and passes
// its socket URL and postmaster pid (IMPROVEMENT_PROOF_POSTMASTER_PID). The launcher protects its
// own database, also when invoked directly: it applies the same guard as the parent
// (scripts/improvement-proof-db-guard.mjs), which BEFORE any connection requires a Unix-socket-only
// DATABASE_URL (any TCP host, loopback included, is refused) whose private socket directory is the
// proof cluster's (postmaster cwd <socket dir>/data, lock file naming it) and whose socket is held by
// that postmaster alone; so an operator-supplied URL to any other cluster, or a pre-existing
// forwarding socket, is refused without being connected to. It then verifies a probe connection
// (Unix-socket connection, port, database, user, and a local postgres backend owned by the current
// uid whose parent is that postmaster) before migrations, verifies EVERY migration connection the
// same way before its first statement, and requires the app config to use that identical URL before
// the app is built. On the probe connection, before any migration, it also refuses a database that
// is not empty or proof-only (checkProofDatabaseContent; the guard also refuses a name not starting
// with ccm_improvement_proof).
// Never use this for staging or production. It does not load .env files, and nothing it imports
// does (src/db/migrate.ts loads dotenv only in its own CLI entry), so a working-directory .env can
// never supply the disposable confirmation, the database URL, or the migration setting.
import type { AddressInfo } from "node:net";
import { createPostgresPool } from "../src/db/pool";
import { buildApp } from "../src/app";
import { loadConfig, type AppConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";

const proofListeningPrefix = "IMPROVEMENT_PROOF_LISTENING ";

interface ProofDbClient {
  query(sql: string, values?: unknown[]): Promise<{ rows?: unknown[] }>;
  release(): void;
}

interface ProofDbPool {
  connect(): Promise<ProofDbClient>;
  end(): Promise<void>;
}

type ProcessOwner = (pid: number) => { uid: number; command: string } | null;
type ProcessParent = (pid: number) => number | null;

/** Pre-connection socket/process checks (guardEnvironment's fsOps); see improvement-proof-db-guard.mjs. */
export interface ProofGuardFsOps {
  lstat(path: string): { uid: number; mode: number; isDirectory(): boolean; isSocket(): boolean; isSymbolicLink(): boolean };
  readFile(path: string): string;
  getuid(): number | undefined;
  processOwner: ProcessOwner;
  processCwd(pid: number): string | null;
  realpath(path: string): string;
  unixSocketListeners(socketPath: string): { listeners: number; holders: number[] } | null;
}

interface ProofDbGuard {
  guardEnvironment(env: NodeJS.ProcessEnv, fsOps?: ProofGuardFsOps): string | null;
  verifyConnectedDatabase(
    client: ProofDbClient,
    databaseUrl: string,
    deps?: { processOwner: ProcessOwner; processParent: ProcessParent; getuid: () => number | undefined; postmasterPid: number }
  ): Promise<string | null>;
  localProcessOwner: ProcessOwner;
  localProcessParent: ProcessParent;
  checkProofDatabaseContent(client: ProofDbClient): Promise<string | null>;
}

export interface ProofServerDependencies {
  createPool(databaseUrl: string): ProofDbPool;
  runMigrations(databaseUrl: string, options: { createPool: (databaseUrl: string) => ProofDbPool }): Promise<void>;
  loadConfig(env: NodeJS.ProcessEnv): AppConfig;
  startApp(config: AppConfig): Promise<void>;
  /** TEST SEAM ONLY: resolves the connection's backend pid to a local process owner. */
  processOwner?: ProcessOwner;
  /** TEST SEAM ONLY: resolves the connection's backend pid to its parent pid. */
  processParent?: ProcessParent;
  /** TEST SEAM ONLY: pre-connection socket/process checks for guardEnvironment. */
  guardFs?: ProofGuardFsOps;
}

export type ProofServerOutcome = { status: "started" } | { status: "refused"; reason: string };

export class ProofDatabaseRefusal extends Error {
  constructor(readonly reason: string) {
    super(`REFUSED: ${reason}`);
    this.name = "ProofDatabaseRefusal";
  }
}

async function loadGuard(): Promise<ProofDbGuard> {
  return (await import("./improvement-proof-db-guard.mjs")) as ProofDbGuard;
}

/** Wraps a pool so every connection is verified against the URL before the caller can use it. */
interface ConnectionIdentity {
  processOwner: ProcessOwner;
  processParent: ProcessParent;
  postmasterPid: number;
}

function verifiedPool(guard: ProofDbGuard, pool: ProofDbPool, databaseUrl: string, identity: ConnectionIdentity): ProofDbPool {
  const getuid = () => (typeof process.getuid === "function" ? process.getuid() : undefined);
  return {
    async connect() {
      const client = await pool.connect();
      let refusal: string | null;
      try {
        refusal = await guard.verifyConnectedDatabase(client, databaseUrl, { ...identity, getuid });
      } catch (error) {
        client.release();
        throw error;
      }
      if (refusal) {
        client.release();
        throw new ProofDatabaseRefusal(refusal);
      }
      return client;
    },
    end: () => pool.end()
  };
}

/**
 * Guards, verifies, migrates, and starts. Returns "refused" (having run no migration statement and
 * built no app) when the environment or any verified connection does not match the one endpoint.
 */
export async function launchProofServer(env: NodeJS.ProcessEnv, deps: ProofServerDependencies): Promise<ProofServerOutcome> {
  const guard = await loadGuard();
  // Every pre-connection check, including that the socket is held by the proof cluster's postmaster
  // alone, runs here; a refusal means no connection was ever opened.
  const envRefusal = deps.guardFs ? guard.guardEnvironment(env, deps.guardFs) : guard.guardEnvironment(env);
  if (envRefusal) return { status: "refused", reason: envRefusal };
  const databaseUrl = env.DATABASE_URL as string;
  const identity: ConnectionIdentity = {
    processOwner: deps.processOwner ?? guard.localProcessOwner,
    processParent: deps.processParent ?? guard.localProcessParent,
    postmasterPid: Number(env.IMPROVEMENT_PROOF_POSTMASTER_PID)
  };

  let config: AppConfig;
  try {
    // 1. Probe the exact endpoint before anything else touches it.
    //    Then, on that verified connection, refuse a database that is not empty or proof-only.
    const probe = verifiedPool(guard, deps.createPool(databaseUrl), databaseUrl, identity);
    let contentRefusal: string | null;
    try {
      const client = await probe.connect();
      try {
        contentRefusal = await guard.checkProofDatabaseContent(client);
      } finally {
        client.release();
      }
    } finally {
      await probe.end();
    }
    if (contentRefusal) return { status: "refused", reason: contentRefusal };

    // 2. The app must use the identical URL (no other env source may substitute a different one).
    config = deps.loadConfig(env);
    if (config.databaseUrl !== databaseUrl) {
      return { status: "refused", reason: "app config DATABASE_URL differs from the verified endpoint" };
    }

    // 3. Migrations: every connection the runner opens is verified before its first statement.
    if (config.runMigrationsOnStart) {
      await deps.runMigrations(databaseUrl, {
        createPool: (url) => {
          if (url !== databaseUrl) throw new ProofDatabaseRefusal("migration runner asked for a different database URL");
          return verifiedPool(guard, deps.createPool(url), url, identity);
        }
      });
    }
  } catch (error) {
    const refusal = error instanceof ProofDatabaseRefusal ? error : error instanceof Error ? error.cause : undefined;
    if (refusal instanceof ProofDatabaseRefusal) return { status: "refused", reason: refusal.reason };
    throw error;
  }

  // 4. Only now build and start the app.
  await deps.startApp(config);
  return { status: "started" };
}

const realDependencies: ProofServerDependencies = {
  createPool: (databaseUrl) => createPostgresPool({ connectionString: databaseUrl, max: 1 }) as unknown as ProofDbPool,
  runMigrations: (databaseUrl, options) => runMigrations(databaseUrl, options),
  loadConfig: (env) => loadConfig(env),
  async startApp(config) {
    const app = buildApp({ config });
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.server.address() as AddressInfo | string | null;
    if (!address || typeof address === "string" || address.address !== "127.0.0.1" || address.family !== "IPv4") {
      console.error("REFUSED: proof listener is not bound to 127.0.0.1 only.");
      await app.close();
      process.exit(3);
    }
    process.stdout.write(
      `${proofListeningPrefix}${JSON.stringify({ address: address.address, family: address.family, port: address.port })}\n`
    );
    const shutdown = () => {
      void app.close().finally(() => process.exit(0));
    };
    process.once("SIGTERM", shutdown);
    process.once("SIGINT", shutdown);
  }
};

async function main(): Promise<void> {
  const outcome = await launchProofServer(process.env, realDependencies);
  if (outcome.status === "refused") {
    console.error(`REFUSED: ${outcome.reason}`);
    process.exit(2);
  }
}

if (/improvement-analysis-proof-server\.ts$/u.test(process.argv[1] ?? "")) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Proof listener failed to start.");
    process.exit(1);
  });
}
