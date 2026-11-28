import { buildApp } from "../../src/app";
import { testConfig } from "../../src/config";
import { MemoryCaseStore } from "../../src/db/memoryStore";
import { PostgresCaseStore } from "../../src/db/postgres";
import { installFatalErrorHandlers, installShutdownHandlers } from "../../src/serverLifecycle";

installFatalErrorHandlers();

async function main() {
  const databaseUrl = process.env.CCM_SHUTDOWN_TEST_DATABASE_URL;
  const postgres = databaseUrl ? new PostgresCaseStore(databaseUrl) : undefined;
  const closePostgres = postgres?.close.bind(postgres);
  const store = Object.assign(postgres ?? new MemoryCaseStore(), {
    async close() {
      await closePostgres?.();
      process.send?.("store-closed");
    }
  });
  const app = buildApp({ config: testConfig({ databaseUrl }), store });
  let releaseRequest!: () => void;
  const requestGate = new Promise<void>((resolve) => { releaseRequest = resolve; });

  app.get("/test/drain", async () => {
    if (postgres) await postgres.listCases(false);
    process.send?.("request-started");
    await requestGate;
    return { drained: true };
  });
  app.addHook("preClose", async () => {
    process.send?.("shutdown-started");
  });

  installShutdownHandlers(app);
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  process.on("message", (message) => {
    if (message === "release-request") releaseRequest();
    // Windows terminates a child directly when sent a signal through child.kill().
    if (message === "SIGTERM" || message === "SIGINT") process.emit(message);
  });
  process.send?.(url);
}

void main();
