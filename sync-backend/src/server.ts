import "dotenv/config";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { runMigrations } from "./db/migrate";
import { seedSyntheticCases } from "./db/seed";

async function main() {
  const config = loadConfig();

  if (config.databaseUrl && config.runMigrationsOnStart) {
    await runMigrations(config.databaseUrl, { environment: { NODE_ENV: config.nodeEnv, PGSSLMODE: process.env.PGSSLMODE } });
  }

  if (config.databaseUrl && config.seedSyntheticData) {
    await seedSyntheticCases(config.databaseUrl);
  }

  const app = buildApp({ config });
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

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Server failed to start.");
  process.exit(1);
});
