import { CDLCaseService } from "../services/cdlCaseService";
import { PostgresCaseStore } from "../db/postgres";
import type { Actor, CDLCaseSyncEnvelope } from "../types";

const SYNTHETIC_PATIENT_PATTERN = /^SYNTHETIC, S\d{4}$/u;

export interface ArchiveSyntheticCaseEnv {
  ALLOW_SYNTHETIC_ADMIN_REPAIR?: string;
  DATABASE_URL?: string;
  SYNTHETIC_PATIENT_IDENTIFIER?: string;
  DRY_RUN?: string;
}

export interface ArchiveSyntheticCaseResult {
  dryRun: boolean;
  stableId: string;
  syncVersion: number;
  deletedAt: string | null;
  auditEvents: number;
}

function enabled(value: string | undefined): boolean {
  return ["1", "true", "yes", "on"].includes((value ?? "").trim().toLowerCase());
}

export function validateArchiveSyntheticCaseEnv(env: ArchiveSyntheticCaseEnv): { patientIdentifier: string; dryRun: boolean } {
  if (!enabled(env.ALLOW_SYNTHETIC_ADMIN_REPAIR)) {
    throw new Error("ALLOW_SYNTHETIC_ADMIN_REPAIR=true is required for synthetic admin repair.");
  }
  if (!env.DATABASE_URL?.trim()) {
    throw new Error("DATABASE_URL is required.");
  }
  const patientIdentifier = env.SYNTHETIC_PATIENT_IDENTIFIER?.trim().toUpperCase();
  if (!patientIdentifier || !SYNTHETIC_PATIENT_PATTERN.test(patientIdentifier)) {
    throw new Error("SYNTHETIC_PATIENT_IDENTIFIER must match SYNTHETIC, S####.");
  }
  return { patientIdentifier, dryRun: enabled(env.DRY_RUN) };
}

export async function archiveSyntheticCase(
  service: CDLCaseService,
  patientIdentifier: string,
  options: { dryRun?: boolean; actor?: Actor } = {}
): Promise<ArchiveSyntheticCaseResult> {
  if (!SYNTHETIC_PATIENT_PATTERN.test(patientIdentifier)) {
    throw new Error("Only SYNTHETIC, S#### patient identifiers may be repaired.");
  }

  const matches = (await service.listCases()).filter((item) => item.record.patientIdentifier === patientIdentifier);
  if (matches.length === 0) {
    throw new Error("No active synthetic case matched the requested identifier.");
  }
  if (matches.length > 1) {
    throw new Error("Multiple active synthetic cases matched the requested identifier; refusing ambiguous repair.");
  }

  const target = matches[0] as CDLCaseSyncEnvelope;
  const actor: Actor = options.actor ?? {
    id: "synthetic-admin-repair",
    role: "admin",
    authMode: "oidc"
  };
  if (options.dryRun) {
    return {
      dryRun: true,
      stableId: target.sync.stableId,
      syncVersion: target.sync.syncVersion,
      deletedAt: target.sync.deletedAt,
      auditEvents: (await service.auditForCase(target.sync.stableId, actor)).length
    };
  }

  const archived = await service.softDeleteCase(target.sync.stableId, actor);
  return {
    dryRun: false,
    stableId: archived.sync.stableId,
    syncVersion: archived.sync.syncVersion,
    deletedAt: archived.sync.deletedAt,
    auditEvents: (await service.auditForCase(archived.sync.stableId, actor)).length
  };
}

async function main() {
  const { patientIdentifier, dryRun } = validateArchiveSyntheticCaseEnv(process.env);
  const store = new PostgresCaseStore(process.env.DATABASE_URL!);
  const service = new CDLCaseService(store);
  try {
    const result = await archiveSyntheticCase(service, patientIdentifier, { dryRun });
    process.stdout.write(
      JSON.stringify(
        {
          ok: true,
          dryRun: result.dryRun,
          stableId: result.stableId,
          syncVersion: result.syncVersion,
          deletedAt: result.deletedAt,
          auditEvents: result.auditEvents
        },
        null,
        2
      )
    );
    process.stdout.write("\n");
  } finally {
    await store.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`Synthetic admin repair failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
