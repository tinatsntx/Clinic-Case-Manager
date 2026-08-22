import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type RollbackModule = typeof import("../../scripts/web-sync-caseproof-synthetic-staging-rollback.mjs");

async function loadRollback(): Promise<RollbackModule> {
  return import("../../scripts/web-sync-caseproof-synthetic-staging-rollback.mjs") as Promise<RollbackModule>;
}

function safeEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    CASEPROOF_SYNTHETIC_STAGING_LABEL: "ccm-caseproof-synthetic-staging",
    SMOKE_WEB_URL: "http://localhost:5174",
    SMOKE_BACKEND_URL: "http://localhost:8789",
    SMOKE_OIDC_ISSUER: "http://localhost:8789/synthetic-oidc",
    SMOKE_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web",
    SMOKE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
    ...overrides
  };
}

const sourceSnapshot = {
  contractVersion: 10,
  cdlCases: 3,
  auditEvents: 7,
  caseProofAccounts: 2,
  caseProofMemberships: 3,
  caseProofLabDirectoryEntries: 2,
  caseProofActiveSyntheticLabDirectoryEntries: 0,
  caseProofRetiredSyntheticLabDirectoryEntries: 2,
  caseProofRetiredSyntheticLabWorkspaceCount: 2,
  caseProofExternalExchangeDrafts: 0,
  caseProofOnboardingRows: 0,
  caseProofReviewProgressRows: 0,
  caseProofMissingInformationResolutionRows: 0,
  caseProofProductionHoldChoiceRows: 0,
  caseProofHandoffRehearsalRows: 0,
  caseProofHandoffRehearsalEventRows: 72,
  caseProofValidHandoffRehearsalEventRows: 72,
  caseProofReportBackRows: 0,
  caseProofEvaluationReceiptRows: 0,
  caseProofObservationRows: 0,
  caseProofFollowUpRetestRows: 0,
  caseProofSyntheticVisionObservationRows: 0,
  caseProofInvitationRows: 2,
  caseProofPendingInvitationRows: 0,
  caseProofAcceptedInvitationRows: 0,
  caseProofRevokedInvitationRows: 2,
  caseProofSyntheticCaseSummaries: 6,
  caseProofActiveSyntheticCaseSummaries: 0,
  caseProofRevokedSyntheticCaseSummaries: 6,
  schemaFingerprint: "11111111111111111111111111111111",
  accountFingerprint: "22222222222222222222222222222222",
  membershipFingerprint: "33333333333333333333333333333333",
  labDirectoryFingerprint: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  onboardingFingerprint: "44444444444444444444444444444444",
  reviewProgressFingerprint: "77777777777777777777777777777777",
  missingInformationResolutionFingerprint: "12121212121212121212121212121212",
  productionHoldChoiceFingerprint: "13131313131313131313131313131313",
  handoffRehearsalFingerprint: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  handoffRehearsalEventFingerprint: "cccccccccccccccccccccccccccccccc",
  reportBackFingerprint: "88888888888888888888888888888888",
  evaluationReceiptFingerprint: "dddddddddddddddddddddddddddddddd",
  observationFingerprint: "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
  followUpRetestFingerprint: "ffffffffffffffffffffffffffffffff",
  syntheticVisionObservationFingerprint: "12121212121212121212121212121212",
  invitationFingerprint: "99999999999999999999999999999999",
  caseSummaryFingerprint: "66666666666666666666666666666666",
  auditFingerprint: "55555555555555555555555555555555"
};

const requiredArchiveTables = [
  "cdl_cases",
  "audit_events",
  "caseproof_accounts",
  "caseproof_account_memberships",
  "caseproof_lab_directory_entries",
  "caseproof_external_exchange_drafts",
  "caseproof_synthetic_trial_onboarding_progress",
  "caseproof_synthetic_trial_review_progress",
  "caseproof_synthetic_trial_missing_information_resolutions",
  "caseproof_synthetic_trial_production_hold_choices",
  "caseproof_synthetic_trial_handoff_rehearsals",
  "caseproof_synthetic_trial_handoff_rehearsal_events",
  "caseproof_synthetic_trial_report_back",
  "caseproof_synthetic_trial_evaluation_receipts",
  "caseproof_synthetic_trial_observations",
  "caseproof_synthetic_trial_follow_up_retests",
  "caseproof_synthetic_vision_facilitated_observations",
  "caseproof_synthetic_trial_invitations",
  "caseproof_synthetic_trial_case_summaries"
];
const requiredArchiveObjects = [
  "FUNCTION public caseproof_enforce_handoff_event_insert()",
  "FUNCTION public caseproof_block_handoff_event_mutation()",
  "TRIGGER public caseproof_synthetic_trial_handoff_rehearsal_events caseproof_handoff_event_insert_guard",
  "TRIGGER public caseproof_synthetic_trial_handoff_rehearsal_events caseproof_handoff_event_append_only",
  "TRIGGER public caseproof_synthetic_trial_handoff_rehearsal_events caseproof_handoff_event_no_truncate"
];

type SpawnCall = {
  executable: string;
  args: string[];
  options: { cwd?: string; env?: Record<string, string | undefined> };
};

function callKind(call: SpawnCall): string {
  const args = call.args;
  if (args.includes("stop")) return "quiesce";
  if (args.includes("pg_dump")) return "dump";
  if (args.includes("pg_restore") && args.includes("--list")) return "archive-list";
  if (args.includes("pg_restore")) return "restore";
  if (args.includes("rm") && args.includes("-f")) {
    return args.at(-1)?.includes(".candidate.dump") ? "candidate-cleanup" : "backup-cleanup";
  }
  if (args.includes("mv") && args.includes("-f")) return "backup-promote";
  if (args.includes("up")) return "restart";
  const sql = args[args.indexOf("-c") + 1] ?? "";
  if (sql.includes("json_build_object")) return "snapshot";
  if (sql.includes("caseproof_restored_handoff_guards_verified")) return "handoff-guard";
  if (sql.includes("pg_terminate_backend")) return "terminate";
  if (sql.includes("DROP DATABASE")) return "drop";
  if (sql.includes("CREATE DATABASE")) return "create";
  return "identity";
}

function createFakeDirectSpawnRunner(options: {
  failEveryRestore?: boolean;
  failFirstDrop?: boolean;
  failFirstRestore?: boolean;
  failDump?: boolean;
  failQuiesce?: boolean;
  failRestart?: boolean;
  failHandoffGuardProbe?: boolean;
  omitArchiveTable?: string;
  snapshots?: Array<typeof sourceSnapshot>;
} = {}) {
  const calls: SpawnCall[] = [];
  let dropAttempts = 0;
  let restoreAttempts = 0;
  let snapshotIndex = 0;
  const composeFile = resolve(process.cwd(), "..", "docker-compose.web-sync.synthetic-staging.yml");
  const serviceNames = [
    "caseproof-synthetic-staging-ai-proxy",
    "caseproof-synthetic-staging-postgres",
    "caseproof-synthetic-staging-backend",
    "caseproof-synthetic-staging-web"
  ];

  const run = async (executable: string, args: string[], runOptions: SpawnCall["options"]) => {
    const call = { executable, args, options: runOptions };
    calls.push(call);

    expect(executable).toBe("docker");
    if (args[0] === "inspect") {
      expect(args[1]).toBe("--format");
      expect(args.at(-1)).toBe("abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789");
      if (args[2]?.includes(".Config.Labels")) {
        return { code: 0, stdout: "ccm-caseproof-synthetic-staging|caseproof-synthetic-staging-postgres\n", stderr: "" };
      }
      expect(args[2]).toContain(".Mounts");
      return { code: 0, stdout: "ccm-caseproof-synthetic-staging_ccm-caseproof-synthetic-staging-postgres-data\n", stderr: "" };
    }
    expect(args.slice(0, 5)).toEqual([
      "compose", "--project-name", "ccm-caseproof-synthetic-staging", "--file", composeFile
    ]);
    expect(runOptions.env?.CASEPROOF_SYNTHETIC_STAGING_LABEL).toBe("ccm-caseproof-synthetic-staging");

    const composeArgs = args.slice(5);
    if (composeArgs.join(" ") === "ps --status running --services") {
      return { code: 0, stdout: `${serviceNames.join("\n")}\n`, stderr: "" };
    }
    if (composeArgs.join(" ") === "ps -q caseproof-synthetic-staging-postgres") {
      return { code: 0, stdout: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789\n", stderr: "" };
    }
    if (callKind(call) === "identity") {
      const sql = args[args.indexOf("-c") + 1] ?? "";
      if (sql.includes("current_database()")) {
        expect(args).toEqual(expect.arrayContaining(["-d", "caseproof_synthetic_staging", "-U", "caseproof_synthetic_staging"]));
        return { code: 0, stdout: "caseproof_synthetic_staging|caseproof_synthetic_staging\n", stderr: "" };
      }
      throw new Error(`Unexpected fake Docker command: ${args.join(" ")}`);
    }
    if (callKind(call) === "quiesce" && options.failQuiesce) {
      return { code: 1, stdout: "", stderr: "writer stop failed" };
    }
    if (callKind(call) === "dump" && options.failDump) {
      return { code: 1, stdout: "", stderr: "dump failed" };
    }
    if (callKind(call) === "snapshot") {
      const snapshot = options.snapshots?.[snapshotIndex] ?? sourceSnapshot;
      snapshotIndex += 1;
      return { code: 0, stdout: `${JSON.stringify(snapshot)}\n`, stderr: "" };
    }
    if (callKind(call) === "archive-list") {
      return {
        code: 0,
        stdout: [
          ...requiredArchiveTables
            .filter((table) => table !== options.omitArchiveTable)
            .map((table) => `TABLE public ${table}`),
          ...requiredArchiveObjects
        ].join("\n"),
        stderr: ""
      };
    }
    if (callKind(call) === "handoff-guard") {
      if (options.failHandoffGuardProbe) {
        return { code: 1, stdout: "", stderr: "handoff guard probe failed" };
      }
      return { code: 0, stdout: "caseproof_restored_handoff_guards_verified\n", stderr: "" };
    }
    if (callKind(call) === "restore") {
      restoreAttempts += 1;
      if (options.failEveryRestore || (options.failFirstRestore && restoreAttempts === 1)) {
        return { code: 1, stdout: "", stderr: "restore failed" };
      }
    }
    if (callKind(call) === "drop") {
      dropAttempts += 1;
      if (options.failFirstDrop && dropAttempts === 1) {
        return { code: 1, stdout: "", stderr: "drop acknowledgement failed" };
      }
    }
    if (callKind(call) === "restart" && options.failRestart) {
      return { code: 1, stdout: "", stderr: "service restart failed" };
    }
    return { code: 0, stdout: "", stderr: "" };
  };

  return { calls, run };
}

function readyFetch(input: RequestInfo | URL) {
  const url = new URL(String(input));
  if (url.port === "8789") return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
  if (url.port === "5174") return Promise.resolve(new Response("ok", { status: 200 }));
  throw new Error(`Unexpected URL in fake fetch: ${url}`);
}

describe("CaseProof synthetic staging rollback", () => {
  it("uses only the isolated stack, preserves metadata, and reports sanitized rollback evidence", async () => {
    const { formatSyntheticStagingRollbackResult, runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner();
    let healthChecks = 0;
    const waitForHealth = async (fetchImpl: typeof readyFetch) => {
      healthChecks += 1;
      await fetchImpl("http://localhost:8789/health");
    };

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, waitForHealth);
    const report = formatSyntheticStagingRollbackResult(result);
    const kinds = fake.calls.map(callKind);
    const snapshotCall = fake.calls.find((call) => callKind(call) === "snapshot")!;
    const snapshotSql = snapshotCall.args[snapshotCall.args.indexOf("-c") + 1];

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
    expect(healthChecks).toBe(1);
    expect(kinds).toEqual([
      "identity", "identity", "identity", "identity", "identity",
      "quiesce", "snapshot", "candidate-cleanup", "dump", "archive-list", "backup-promote",
      "terminate", "drop", "create", "restore", "snapshot", "handoff-guard", "restart", "backup-cleanup",
      "candidate-cleanup"
    ]);
    expect(fake.calls.find((call) => callKind(call) === "quiesce")?.args).toEqual([
      "compose", "--project-name", "ccm-caseproof-synthetic-staging", "--file", expect.any(String),
      "stop", "caseproof-synthetic-staging-web", "caseproof-synthetic-staging-backend"
    ]);
    expect(fake.calls.find((call) => callKind(call) === "dump")?.args).toEqual(expect.arrayContaining([
      "pg_dump", "-U", "caseproof_synthetic_staging", "-d", "caseproof_synthetic_staging",
      "--format=custom", "--file", "/tmp/ccm-caseproof-synthetic-staging-rollback.candidate.dump"
    ]));
    expect(fake.calls.find((call) => callKind(call) === "archive-list")?.args).toEqual(expect.arrayContaining([
      "pg_restore", "--list", "/tmp/ccm-caseproof-synthetic-staging-rollback.candidate.dump"
    ]));
    expect(fake.calls.find((call) => callKind(call) === "backup-promote")?.args).toEqual(expect.arrayContaining([
      "mv", "-f",
      "/tmp/ccm-caseproof-synthetic-staging-rollback.candidate.dump",
      "/tmp/ccm-caseproof-synthetic-staging-rollback.dump"
    ]));
    expect(fake.calls.find((call) => callKind(call) === "restore")?.args).toEqual(expect.arrayContaining([
      "pg_restore", "/tmp/ccm-caseproof-synthetic-staging-rollback.dump"
    ]));
    const handoffGuardSql = fake.calls.find((call) => callKind(call) === "handoff-guard")?.args[
      fake.calls.find((call) => callKind(call) === "handoff-guard")!.args.indexOf("-c") + 1
    ];
    expect(handoffGuardSql).toContain(
      "caseproof_handoff_event_actor_packet_revision_unique"
    );
    expect(handoffGuardSql).toContain(
      "UNIQUE (workspace_id, user_id, summary_id, attempt, revision)"
    );
    expect(handoffGuardSql).toContain("WHERE event.attempt = 1");
    expect(handoffGuardSql).toContain(
      "lab_directory_entry_id, from_state, to_state, follow_up_required, attempt, revision"
    );
    expect(handoffGuardSql).toContain("probe_event.follow_up_required, probe_event.attempt, probe_event.revision");
    expect(handoffGuardSql).toContain("FROM pg_constraint schema_constraint");
    expect(handoffGuardSql).toContain("EXCEPTION WHEN unique_violation THEN NULL");
    expect(handoffGuardSql).toContain("caseproof_restored_handoff_duplicate_guard_not_enforced");
    expect(kinds.indexOf("quiesce")).toBeLessThan(kinds.indexOf("snapshot"));
    expect(kinds.indexOf("quiesce")).toBeLessThan(kinds.indexOf("dump"));
    expect(kinds.slice(kinds.indexOf("terminate"), kinds.indexOf("snapshot", kinds.indexOf("terminate")))).toEqual([
      "terminate", "drop", "create", "restore"
    ]);
    expect(kinds.filter((kind) => kind === "backup-cleanup")).toHaveLength(1);
    expect(kinds.filter((kind) => kind === "candidate-cleanup")).toHaveLength(2);
    expect(fake.calls.filter((call) => callKind(call) === "restore")).toHaveLength(1);
    expect(fake.calls.find((call) => callKind(call) === "restart")?.args).toEqual(expect.arrayContaining([
      "up", "--detach", "--no-build", "--wait",
      "caseproof-synthetic-staging-backend", "caseproof-synthetic-staging-web"
    ]));
    expect(kinds.indexOf("backup-promote")).toBeLessThan(kinds.indexOf("terminate"));
    expect(kinds.indexOf("restart")).toBeLessThan(kinds.indexOf("backup-cleanup"));
    expect(snapshotSql).toContain("'contractVersion', 10");
    expect(snapshotSql).toContain(
      "'caseProofMissingInformationResolutionRows', (SELECT count(*) FROM caseproof_synthetic_trial_missing_information_resolutions)"
    );
    expect(snapshotSql).toContain("'missingInformationResolutionFingerprint'");
    expect(snapshotSql).toContain(
      "FROM caseproof_synthetic_trial_missing_information_resolutions"
    );
    expect(snapshotSql).toContain(
      "'caseProofProductionHoldChoiceRows', (SELECT count(*) FROM caseproof_synthetic_trial_production_hold_choices)"
    );
    expect(snapshotSql).toContain("'productionHoldChoiceFingerprint'");
    expect(snapshotSql).toContain(
      "FROM caseproof_synthetic_trial_production_hold_choices"
    );
    expect(snapshotSql).toContain(
      "'caseProofEvaluationReceiptRows', (SELECT count(*) FROM caseproof_synthetic_trial_evaluation_receipts)"
    );
    expect(snapshotSql).toContain("'evaluationReceiptFingerprint'");
    expect(snapshotSql).toContain("FROM caseproof_synthetic_trial_evaluation_receipts");
    expect(snapshotSql).toContain(
      "'caseProofObservationRows', (SELECT count(*) FROM caseproof_synthetic_trial_observations)"
    );
    expect(snapshotSql).toContain("'observationFingerprint'");
    expect(snapshotSql).toContain("FROM caseproof_synthetic_trial_observations");
    expect(snapshotSql).toContain(
      "'caseProofFollowUpRetestRows', (SELECT count(*) FROM caseproof_synthetic_trial_follow_up_retests)"
    );
    expect(snapshotSql).toContain("'followUpRetestFingerprint'");
    expect(snapshotSql).toContain("FROM caseproof_synthetic_trial_follow_up_retests");
    expect(snapshotSql).toContain(
      "'caseProofSyntheticVisionObservationRows', (SELECT count(*) FROM caseproof_synthetic_vision_facilitated_observations)"
    );
    expect(snapshotSql).toContain("'syntheticVisionObservationFingerprint'");
    expect(snapshotSql).toContain("FROM caseproof_synthetic_vision_facilitated_observations");
    expect(report).toContain("PASS: CaseProof synthetic staging backup/restore rollback passed.");
    expect(report).toContain("exact isolated stack identity");
    expect(report).toContain("required tables present in backup");
    expect(report).toContain("post-rehearsal trial-progress reset evidence");
    expect(report).toContain("synthetic lab-route retirement evidence");
    expect(report).toContain("restored handoff event guards enforced");
    expect(report).not.toMatch(/https?:\/\//u);
    expect(report).not.toContain("abcdef0123456789");
    expect(report).not.toContain("11111111111111111111111111111111");
    expect(report).not.toContain("77777777777777777777777777777777");
    expect(report).not.toContain("caseproof_synthetic_staging");
    expect(report).not.toContain("raw");
  });

  it("requires the observation migration table in the rollback backup", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({
      omitArchiveTable: "caseproof_synthetic_trial_observations"
    });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toContain(
      "Backup archive did not contain required table caseproof_synthetic_trial_observations."
    );
    expect(fake.calls.map(callKind)).not.toContain("backup-promote");
    expect(fake.calls.map(callKind)).not.toContain("drop");
  });

  it("requires the follow-up retest migration table in the rollback backup", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({
      omitArchiveTable: "caseproof_synthetic_trial_follow_up_retests"
    });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toContain(
      "Backup archive did not contain required table caseproof_synthetic_trial_follow_up_retests."
    );
    expect(fake.calls.map(callKind)).not.toContain("backup-promote");
    expect(fake.calls.map(callKind)).not.toContain("drop");
  });

  it("requires snapshot contract version 8", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({
      snapshots: [{ ...sourceSnapshot, contractVersion: 6 }]
    });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Database snapshot contract version was invalid.");
    expect(fake.calls.map(callKind)).not.toContain("dump");
  });

  it("requires a valid evaluation receipt fingerprint", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({
      snapshots: [{ ...sourceSnapshot, evaluationReceiptFingerprint: "invalid" }]
    });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Database snapshot evaluationReceiptFingerprint was invalid.");
    expect(fake.calls.map(callKind)).not.toContain("dump");
  });

  it("requires a valid privacy-safe observation fingerprint", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({
      snapshots: [{ ...sourceSnapshot, observationFingerprint: "invalid" }]
    });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Database snapshot observationFingerprint was invalid.");
    expect(fake.calls.map(callKind)).not.toContain("dump");
  });

  it("requires a valid privacy-safe follow-up retest fingerprint", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({
      snapshots: [{ ...sourceSnapshot, followUpRetestFingerprint: "invalid" }]
    });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Database snapshot followUpRetestFingerprint was invalid.");
    expect(fake.calls.map(callKind)).not.toContain("dump");
  });

  it("requires review-progress rows to be empty after the post-rehearsal workspace reset", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({
      snapshots: [{ ...sourceSnapshot, caseProofReviewProgressRows: 1 }]
    });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const kinds = fake.calls.map(callKind);

    expect(result.ok).toBe(false);
    expect(result.failures).toContain(
      "Database snapshot caseProofReviewProgressRows did not reflect the post-rehearsal workspace reset."
    );
    expect(kinds).not.toContain("dump");
    expect(kinds).not.toContain("drop");
  });

  it("requires onboarding rows to be empty after the post-rehearsal workspace reset", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({
      snapshots: [{ ...sourceSnapshot, caseProofOnboardingRows: 1 }]
    });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const kinds = fake.calls.map(callKind);

    expect(result.ok).toBe(false);
    expect(result.failures).toContain(
      "Database snapshot caseProofOnboardingRows did not reflect the post-rehearsal workspace reset."
    );
    expect(kinds).not.toContain("dump");
    expect(kinds).not.toContain("drop");
  });

  it("rejects any retained handoff transition count outside the exact event budget", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    for (const snapshot of [
      { ...sourceSnapshot, caseProofHandoffRehearsalEventRows: 78 },
      { ...sourceSnapshot, caseProofValidHandoffRehearsalEventRows: 66 },
      {
        ...sourceSnapshot,
        caseProofHandoffRehearsalEventRows: 0,
        caseProofValidHandoffRehearsalEventRows: 0
      }
    ]) {
      const fake = createFakeDirectSpawnRunner({ snapshots: [snapshot] });
      const result = await runSyntheticStagingRollback(
        safeEnv(),
        fake.run,
        readyFetch,
        async (fetchImpl) => {
          await fetchImpl("http://localhost:8789/health");
        }
      );

      expect(result.ok).toBe(false);
      expect(result.failures).toContain(
        "Database snapshot did not retain the exact valid metadata-only handoff transition event budget after reset."
      );
    }
  });

  it("requires report-back, evaluation receipt, and active invitation state to be empty after reset", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    for (const key of [
      "caseProofReportBackRows",
      "caseProofEvaluationReceiptRows",
      "caseProofFollowUpRetestRows",
      "caseProofPendingInvitationRows",
      "caseProofAcceptedInvitationRows"
    ] as const) {
      const fake = createFakeDirectSpawnRunner({
        snapshots: [{ ...sourceSnapshot, [key]: 1 }]
      });
      const result = await runSyntheticStagingRollback(
        safeEnv(),
        fake.run,
        readyFetch,
        async (fetchImpl) => {
          await fetchImpl("http://localhost:8789/health");
        }
      );

      expect(result.ok).toBe(false);
      expect(result.failures).toContain(
        `Database snapshot ${key} did not reflect the post-rehearsal workspace reset.`
      );
      expect(fake.calls.map(callKind)).not.toContain("dump");
    }
  });

  it("requires every synthetic lab route to be retired after reset", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    for (const snapshot of [
      { ...sourceSnapshot, caseProofActiveSyntheticLabDirectoryEntries: 1 },
      { ...sourceSnapshot, caseProofRetiredSyntheticLabDirectoryEntries: 1 },
      { ...sourceSnapshot, caseProofRetiredSyntheticLabWorkspaceCount: 1 },
      { ...sourceSnapshot, caseProofLabDirectoryEntries: 3 }
    ]) {
      const fake = createFakeDirectSpawnRunner({ snapshots: [snapshot] });
      const result = await runSyntheticStagingRollback(
        safeEnv(),
        fake.run,
        readyFetch,
        async (fetchImpl) => {
          await fetchImpl("http://localhost:8789/health");
        }
      );

      expect(result.ok).toBe(false);
      expect(result.failures).toContain(
        "Database snapshot synthetic lab-directory retirement evidence was invalid."
      );
      expect(fake.calls.map(callKind)).not.toContain("dump");
    }
  });

  it("validates a replacement candidate before touching any retained recovery backup", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({ failDump: true });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const kinds = fake.calls.map(callKind);

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Synthetic staging custom-format backup failed.");
    expect(kinds.filter((kind) => kind === "candidate-cleanup")).toHaveLength(2);
    expect(kinds).not.toContain("backup-cleanup");
    expect(kinds).not.toContain("backup-promote");
    expect(kinds).not.toContain("drop");
    expect(kinds.filter((kind) => kind === "restart")).toHaveLength(1);
  });

  it("treats a failed drop acknowledgement as destructive uncertainty and recovers", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({ failFirstDrop: true });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const kinds = fake.calls.map(callKind);
    const firstDrop = kinds.indexOf("drop");
    const secondDrop = kinds.indexOf("drop", firstDrop + 1);

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Synthetic staging database drop failed.");
    expect(result.checks).toContain("failure-path database recovery");
    expect(secondDrop).toBeGreaterThan(firstDrop);
    expect(kinds.slice(firstDrop - 1, secondDrop + 3)).toEqual([
      "terminate", "drop", "terminate", "drop", "create", "restore"
    ]);
    expect(kinds.filter((kind) => kind === "backup-cleanup")).toHaveLength(1);
    expect(kinds.indexOf("restart")).toBeLessThan(kinds.indexOf("backup-cleanup"));
  });

  it("verifies recovery after the first restore fails before restarting and cleaning up", async () => {
    const { formatSyntheticStagingRollbackResult, runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({ failFirstRestore: true });
    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const report = formatSyntheticStagingRollbackResult(result);
    const kinds = fake.calls.map(callKind);
    const firstRestore = kinds.indexOf("restore");
    const secondRestore = kinds.indexOf("restore", firstRestore + 1);

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Synthetic staging database restore failed.");
    expect(result.checks).toContain("failure-path database recovery");
    expect(firstRestore).toBeGreaterThan(kinds.indexOf("drop"));
    expect(secondRestore).toBeGreaterThan(firstRestore);
    expect(kinds.slice(firstRestore - 2, secondRestore + 1)).toEqual([
      "drop", "create", "restore", "terminate", "drop", "create", "restore"
    ]);
    expect(kinds.filter((kind) => kind === "backup-cleanup")).toHaveLength(1);
    expect(kinds.slice(secondRestore, kinds.length)).toEqual([
      "restore", "snapshot", "handoff-guard", "restart", "backup-cleanup", "candidate-cleanup"
    ]);
    expect(report).toContain("FAIL: CaseProof synthetic staging backup/restore rollback failed.");
    expect(report).not.toMatch(/https?:\/\//u);
    expect(report).not.toContain("abcdef0123456789");
    expect(report).not.toContain("11111111111111111111111111111111");
    expect(report).not.toContain("caseproof_synthetic_staging");
  });

  it("preserves the backup when failure-path recovery cannot be verified", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({ failEveryRestore: true });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const kinds = fake.calls.map(callKind);

    expect(result.ok).toBe(false);
    expect(result.checks).toContain("rollback backup preserved for recovery");
    expect(result.failures).toContain(
      "Failure-path database recovery could not be verified; preserve the backup and reset the isolated synthetic stack."
    );
    expect(kinds.filter((kind) => kind === "restore")).toHaveLength(2);
    expect(kinds.filter((kind) => kind === "backup-cleanup")).toHaveLength(0);
    expect(kinds.filter((kind) => kind === "candidate-cleanup")).toHaveLength(2);
    expect(kinds.at(-1)).toBe("candidate-cleanup");
  });

  it("preserves the backup when restored metadata remains ambiguous", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const mismatchedSnapshot = { ...sourceSnapshot, auditEvents: sourceSnapshot.auditEvents + 1 };
    const fake = createFakeDirectSpawnRunner({
      snapshots: [sourceSnapshot, mismatchedSnapshot, mismatchedSnapshot]
    });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const kinds = fake.calls.map(callKind);

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Restored metadata differed for: auditEvents.");
    expect(result.checks).toContain("rollback backup preserved for recovery");
    expect(kinds.filter((kind) => kind === "snapshot")).toHaveLength(3);
    expect(kinds.filter((kind) => kind === "backup-cleanup")).toHaveLength(0);
  });

  it("preserves the backup when restored handoff event guards are not enforced", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({ failHandoffGuardProbe: true });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const kinds = fake.calls.map(callKind);

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Synthetic staging restored handoff event guard probe failed.");
    expect(result.checks).toContain("rollback backup preserved for recovery");
    expect(kinds.filter((kind) => kind === "restore")).toHaveLength(2);
    expect(kinds.filter((kind) => kind === "handoff-guard")).toHaveLength(2);
    expect(kinds.filter((kind) => kind === "backup-cleanup")).toHaveLength(0);
  });

  it("preserves the backup when services do not recover after verified restore", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({ failRestart: true });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const kinds = fake.calls.map(callKind);

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Synthetic staging services did not recover after rollback.");
    expect(result.checks).toContain("destructive rollback matched source");
    expect(result.checks).toContain("rollback backup preserved for recovery");
    expect(kinds.filter((kind) => kind === "backup-cleanup")).toHaveLength(0);
    expect(kinds.at(-1)).toBe("candidate-cleanup");
  });

  it("records graceful termination and restarts writers exactly once", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner();
    const signals = new EventEmitter();
    let signalSent = false;
    const run = async (executable: string, args: string[], runOptions: SpawnCall["options"]) => {
      const response = await fake.run(executable, args, runOptions);
      if (!signalSent && callKind(fake.calls.at(-1)!) === "quiesce") {
        signalSent = true;
        signals.emit("SIGTERM");
      }
      return response;
    };

    const result = await runSyntheticStagingRollback(
      safeEnv(),
      run,
      readyFetch,
      async (fetchImpl) => { await fetchImpl("http://localhost:8789/health"); },
      signals
    );
    const kinds = fake.calls.map(callKind);

    expect(result.ok).toBe(false);
    expect(result.interruptedBy).toBe("SIGTERM");
    expect(result.failures).toContain("Synthetic staging rollback interrupted by SIGTERM.");
    expect(kinds.filter((kind) => kind === "quiesce")).toHaveLength(1);
    expect(kinds.filter((kind) => kind === "restart")).toHaveLength(1);
    expect(kinds).not.toContain("drop");
    expect(signals.listenerCount("SIGINT")).toBe(0);
    expect(signals.listenerCount("SIGTERM")).toBe(0);
  });

  it("attempts one restart after a partial writer-stop failure", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner({ failQuiesce: true });

    const result = await runSyntheticStagingRollback(safeEnv(), fake.run, readyFetch, async (fetchImpl) => {
      await fetchImpl("http://localhost:8789/health");
    });
    const kinds = fake.calls.map(callKind);

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("Synthetic staging writer quiesce failed.");
    expect(kinds.filter((kind) => kind === "restart")).toHaveLength(1);
    expect(kinds).not.toContain("dump");
  });

  it("rejects unsafe labels before issuing any Docker command", async () => {
    const { runSyntheticStagingRollback } = await loadRollback();
    const fake = createFakeDirectSpawnRunner();

    const result = await runSyntheticStagingRollback(
      safeEnv({ CASEPROOF_SYNTHETIC_STAGING_LABEL: "production" }),
      fake.run,
      readyFetch
    );

    expect(result.ok).toBe(false);
    expect(result.checks).toEqual([]);
    expect(fake.calls).toEqual([]);
  });
});
