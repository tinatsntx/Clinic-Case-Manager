import { buildApp } from "./app";
import { loadConfig } from "./config";
import { migrationFailureCode, runMigrations } from "./db/migrate";
import { seedSyntheticCases } from "./db/seed";
import { OperationalFailure, exitWithFailure } from "./observability/failureCodes";
import { installFatalErrorHandlers, installShutdownHandlers } from "./serverLifecycle";

async function main() {
  require("dotenv/config");
  const config = loadConfig();

  if (config.databaseUrl && config.runMigrationsOnStart) {
    try {
      await runMigrations(config.databaseUrl);
    } catch (error) {
      throw new OperationalFailure(migrationFailureCode(error), { cause: error });
    }
  }

  if (config.databaseUrl && config.seedSyntheticData) {
    try {
      await seedSyntheticCases(config.databaseUrl);
    } catch (error) {
      throw new OperationalFailure("seed_failed", { cause: error });
    }
  }

  const app = buildApp({ config });
  app.log.info({
    deviceRecordPushAdvertised: config.deviceRecordPushAdvertised,
    iphoneMinWriteBuild: config.iphoneMinWriteBuild ?? null,
    iphoneFrozenActorCount: config.iphoneFrozenActorIds.size
  }, "iPhone write containment settings loaded");
  installShutdownHandlers(app);
  await app.listen({ port: config.port, host: "0.0.0.0" });

  // Keep the AI proxy warm so the first Rx scan of the day is not stuck
  // behind a hosting cold start. Fire-and-forget; failures are harmless.
  if (config.aiExtractEnabled && config.aiProxyUrl) {
    const warmProxy = () => {
      fetch(`${config.aiProxyUrl}/health`, { signal: AbortSignal.timeout(10_000) }).catch(() => {});
    };
    warmProxy();
    setInterval(warmProxy, 10 * 60 * 1000).unref();
  }
}

installFatalErrorHandlers();
main().catch((error) => {
  exitWithFailure(error instanceof OperationalFailure ? error.failureCode : "startup_failed");
});
