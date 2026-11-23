// DEV-ONLY listener for scripts/improvement-analysis-local-proof.mjs. SYNTHETIC DATA ONLY.
// src/server.ts always binds 0.0.0.0 and has no host setting, so the proof uses this launcher to
// build the same app and listen on 127.0.0.1 with an OS-assigned port. It reports the bound
// address on stdout as one line; the proof verifies it before seeding anything.
// Never use this for staging or production. It does not load .env files.
import type { AddressInfo } from "node:net";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { runMigrations } from "../src/db/migrate";

const proofListeningPrefix = "IMPROVEMENT_PROOF_LISTENING ";

async function main(): Promise<void> {
  if (process.env.IMPROVEMENT_PROOF_DISPOSABLE_DB !== "yes" || process.env.NODE_ENV === "production") {
    console.error("REFUSED: proof listener needs IMPROVEMENT_PROOF_DISPOSABLE_DB=yes and a non-production NODE_ENV.");
    process.exit(2);
  }
  const config = loadConfig();
  if (config.databaseUrl && config.runMigrationsOnStart) {
    await runMigrations(config.databaseUrl);
  }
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

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Proof listener failed to start.");
  process.exit(1);
});
