import "dotenv/config";
import { loadConfig } from "../config";
import { PostgresCaseStore } from "./postgres";
import { syntheticSeedCases } from "./seedData";

export async function seedSyntheticCases(databaseUrl: string): Promise<void> {
  const store = new PostgresCaseStore(databaseUrl);
  try {
    for (const seedCase of syntheticSeedCases) {
      await store.saveCase(seedCase, { allowIdempotentUpsert: true });
    }
  } finally {
    await store.close();
  }
}

if (require.main === module) {
  const config = loadConfig();
  if (!config.databaseUrl) {
    throw new Error("DATABASE_URL is required to seed synthetic cases.");
  }
  seedSyntheticCases(config.databaseUrl).catch((error) => {
    console.error(error instanceof Error ? error.message : "Seed failed.");
    process.exit(1);
  });
}
