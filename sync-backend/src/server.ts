import "dotenv/config";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { runMigrations } from "./db/migrate";
import { seedSyntheticCases } from "./db/seed";

async function main() {
  const config = loadConfig();

  if (config.databaseUrl && config.runMigrationsOnStart) {
    await runMigrations(config.databaseUrl);
  }

  if (config.databaseUrl && config.seedSyntheticData) {
    await seedSyntheticCases(config.databaseUrl);
  }

  const app = buildApp({ config });
  await app.listen({ port: config.port, host: "0.0.0.0" });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Server failed to start.");
  process.exit(1);
});
