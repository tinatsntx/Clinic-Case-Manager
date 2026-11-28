import { loadConfig } from "../config";
import { OperationalFailure, writeCliFailure } from "../observability/failureCodes";
import { PostgresCaseStore } from "./postgres";
import { syntheticSeedCases } from "./seedData";

export async function seedSyntheticCases(databaseUrl: string): Promise<void> {
  const store = new PostgresCaseStore(databaseUrl);
  try {
    // Insert only missing seed cases (ON CONFLICT DO NOTHING). Overwriting an existing seed case
    // would reset its sync_version while its audit history survives, which breaks the
    // version-based iPhone archive retry check and discards changes made since the last start.
    for (const seedCase of syntheticSeedCases) {
      await store.saveCase(seedCase);
    }
  } finally {
    await store.close();
  }
}

// CLI entry only: dotenv is loaded here, not at module scope, so importing seedSyntheticCases
// (src/server.ts, tests) never reads a working-directory .env as a side effect (as in migrate.ts).
async function seedCli(): Promise<void> {
  require("dotenv/config");
  const config = loadConfig();
  if (!config.databaseUrl) throw new OperationalFailure("seed_database_url_required");
  await seedSyntheticCases(config.databaseUrl);
}

if (require.main === module) {
  seedCli().catch((error) => writeCliFailure(
    error instanceof OperationalFailure ? error.failureCode : "seed_failed"
  ));
}
