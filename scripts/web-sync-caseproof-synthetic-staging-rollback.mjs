import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMPOSE_FILE_NAME,
  COMPOSE_PROJECT_NAME,
  validateLifecycleEnv,
  waitForSyntheticHealth
} from "./web-sync-caseproof-synthetic-staging.mjs";
import { SYNTHETIC_STAGING_WEB_URL } from "./web-sync-caseproof-synthetic-staging-smoke.mjs";

const currentFile = fileURLToPath(import.meta.url);
const REPO_ROOT = resolve(dirname(currentFile), "..");
const COMPOSE_FILE = resolve(REPO_ROOT, COMPOSE_FILE_NAME);

export const SYNTHETIC_STAGING_POSTGRES_SERVICE = "caseproof-synthetic-staging-postgres";
export const SYNTHETIC_STAGING_BACKEND_SERVICE = "caseproof-synthetic-staging-backend";
export const SYNTHETIC_STAGING_WEB_SERVICE = "caseproof-synthetic-staging-web";
export const SYNTHETIC_STAGING_DATABASE_NAME = "caseproof_synthetic_staging";
export const SYNTHETIC_STAGING_DATABASE_USER = "caseproof_synthetic_staging";
export const SYNTHETIC_STAGING_BACKUP_PATH = "/tmp/ccm-caseproof-synthetic-staging-rollback.dump";
const SYNTHETIC_STAGING_CANDIDATE_BACKUP_PATH =
  "/tmp/ccm-caseproof-synthetic-staging-rollback.candidate.dump";

const EXPECTED_VOLUME_NAME =
  "ccm-caseproof-synthetic-staging_ccm-caseproof-synthetic-staging-postgres-data";
const REQUIRED_SERVICES = [
  SYNTHETIC_STAGING_POSTGRES_SERVICE,
  SYNTHETIC_STAGING_BACKEND_SERVICE,
  SYNTHETIC_STAGING_WEB_SERVICE
];
const REQUIRED_BACKUP_TABLES = [
  "cdl_cases",
  "audit_events",
  "caseproof_accounts",
  "caseproof_account_memberships",
  "caseproof_lab_directory_entries",
  "caseproof_external_exchange_drafts",
  "caseproof_synthetic_trial_onboarding_progress",
  "caseproof_synthetic_trial_review_progress",
  "caseproof_synthetic_trial_report_back",
  "caseproof_synthetic_trial_invitations",
  "caseproof_synthetic_trial_case_summaries"
];
const SNAPSHOT_COUNT_KEYS = [
  "cdlCases",
  "auditEvents",
  "caseProofAccounts",
  "caseProofMemberships",
  "caseProofLabDirectoryEntries",
  "caseProofActiveSyntheticLabDirectoryEntries",
  "caseProofRetiredSyntheticLabDirectoryEntries",
  "caseProofRetiredSyntheticLabWorkspaceCount",
  "caseProofExternalExchangeDrafts",
  "caseProofOnboardingRows",
  "caseProofReviewProgressRows",
  "caseProofReportBackRows",
  "caseProofInvitationRows",
  "caseProofPendingInvitationRows",
  "caseProofAcceptedInvitationRows",
  "caseProofRevokedInvitationRows",
  "caseProofSyntheticCaseSummaries",
  "caseProofActiveSyntheticCaseSummaries",
  "caseProofRevokedSyntheticCaseSummaries"
];
const REQUIRED_POPULATED_KEYS = [
  "cdlCases",
  "auditEvents",
  "caseProofAccounts",
  "caseProofMemberships",
  "caseProofLabDirectoryEntries",
  "caseProofRetiredSyntheticLabDirectoryEntries",
  "caseProofRetiredSyntheticLabWorkspaceCount",
  "caseProofInvitationRows",
  "caseProofRevokedInvitationRows",
  "caseProofSyntheticCaseSummaries",
  "caseProofRevokedSyntheticCaseSummaries"
];
const REQUIRED_POST_REHEARSAL_RESET_COUNTS = Object.freeze({
  caseProofOnboardingRows: 0,
  caseProofReviewProgressRows: 0,
  caseProofReportBackRows: 0,
  caseProofPendingInvitationRows: 0,
  caseProofAcceptedInvitationRows: 0
});
const SNAPSHOT_FINGERPRINT_KEYS = [
  "schemaFingerprint",
  "accountFingerprint",
  "membershipFingerprint",
  "labDirectoryFingerprint",
  "onboardingFingerprint",
  "reviewProgressFingerprint",
  "reportBackFingerprint",
  "invitationFingerprint",
  "caseSummaryFingerprint",
  "auditFingerprint"
];
const SNAPSHOT_KEYS = ["contractVersion", ...SNAPSHOT_COUNT_KEYS, ...SNAPSHOT_FINGERPRINT_KEYS].sort();
const FINGERPRINT_PATTERN = /^[0-9a-f]{32}$/u;

const SNAPSHOT_SQL = `SELECT json_build_object(
  'contractVersion', 3,
  'cdlCases', (SELECT count(*) FROM cdl_cases),
  'auditEvents', (SELECT count(*) FROM audit_events),
  'caseProofAccounts', (SELECT count(*) FROM caseproof_accounts),
  'caseProofMemberships', (SELECT count(*) FROM caseproof_account_memberships),
  'caseProofLabDirectoryEntries', (SELECT count(*) FROM caseproof_lab_directory_entries),
  'caseProofActiveSyntheticLabDirectoryEntries', (
    SELECT count(*) FROM caseproof_lab_directory_entries
    WHERE entry_kind = 'unmanaged_lab'
      AND display_name = 'Synthetic Review Lab'
      AND connection_status = 'active'
      AND caseproof_verification_status = 'not_applicable'
      AND owning_account_id IS NULL
      AND linked_caseproof_account_id IS NULL
      AND synthetic = TRUE
      AND deleted_at IS NULL
  ),
  'caseProofRetiredSyntheticLabDirectoryEntries', (
    SELECT count(*) FROM caseproof_lab_directory_entries
    WHERE entry_kind = 'unmanaged_lab'
      AND display_name = 'Synthetic Review Lab'
      AND connection_status = 'inactive'
      AND caseproof_verification_status = 'not_applicable'
      AND owning_account_id IS NULL
      AND linked_caseproof_account_id IS NULL
      AND synthetic = TRUE
      AND deleted_at IS NOT NULL
  ),
  'caseProofRetiredSyntheticLabWorkspaceCount', (
    SELECT count(DISTINCT created_by_account_id) FROM caseproof_lab_directory_entries
    WHERE entry_kind = 'unmanaged_lab'
      AND display_name = 'Synthetic Review Lab'
      AND connection_status = 'inactive'
      AND caseproof_verification_status = 'not_applicable'
      AND owning_account_id IS NULL
      AND linked_caseproof_account_id IS NULL
      AND synthetic = TRUE
      AND deleted_at IS NOT NULL
  ),
  'caseProofExternalExchangeDrafts', (SELECT count(*) FROM caseproof_external_exchange_drafts),
  'caseProofOnboardingRows', (SELECT count(*) FROM caseproof_synthetic_trial_onboarding_progress),
  'caseProofReviewProgressRows', (SELECT count(*) FROM caseproof_synthetic_trial_review_progress),
  'caseProofReportBackRows', (SELECT count(*) FROM caseproof_synthetic_trial_report_back),
  'caseProofInvitationRows', (SELECT count(*) FROM caseproof_synthetic_trial_invitations),
  'caseProofPendingInvitationRows', (SELECT count(*) FROM caseproof_synthetic_trial_invitations WHERE invitation_status = 'pending'),
  'caseProofAcceptedInvitationRows', (SELECT count(*) FROM caseproof_synthetic_trial_invitations WHERE invitation_status = 'accepted'),
  'caseProofRevokedInvitationRows', (SELECT count(*) FROM caseproof_synthetic_trial_invitations WHERE invitation_status = 'revoked'),
  'caseProofSyntheticCaseSummaries', (SELECT count(*) FROM caseproof_synthetic_trial_case_summaries),
  'caseProofActiveSyntheticCaseSummaries', (SELECT count(*) FROM caseproof_synthetic_trial_case_summaries WHERE summary_status = 'active' AND deleted_at IS NULL),
  'caseProofRevokedSyntheticCaseSummaries', (SELECT count(*) FROM caseproof_synthetic_trial_case_summaries WHERE summary_status = 'revoked' AND deleted_at IS NOT NULL),
  'schemaFingerprint', (
    SELECT md5(COALESCE(string_agg(table_name || ':' || column_name || ':' || data_type || ':' || is_nullable, ',' ORDER BY table_name, ordinal_position), ''))
    FROM information_schema.columns
    WHERE table_schema = 'public'
  ),
  'accountFingerprint', (
    SELECT md5(COALESCE(string_agg(id::text || ':' || kind || ':' || environment || ':' || status || ':' || synthetic::text, ',' ORDER BY id::text), ''))
    FROM caseproof_accounts
  ),
  'membershipFingerprint', (
    SELECT md5(COALESCE(string_agg(account_id::text || ':' || user_id || ':' || role || ':' || status || ':' || synthetic::text, ',' ORDER BY account_id::text, user_id, role, status), ''))
    FROM caseproof_account_memberships
  ),
  'labDirectoryFingerprint', (
    SELECT md5(COALESCE(string_agg(id::text || ':' || created_by_account_id::text || ':' || entry_kind || ':' || display_name || ':' || connection_status || ':' || caseproof_verification_status || ':' || synthetic::text || ':' || COALESCE(deleted_at::text, ''), ',' ORDER BY created_by_account_id::text, id::text), ''))
    FROM caseproof_lab_directory_entries
  ),
  'onboardingFingerprint', (
    SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || user_id || ':' || revision::text || ':' || review_demo_workflow::text || ':' || inspect_packet_readiness::text || ':' || review_closed_actions::text || ':' || identify_next_safe_action::text, ',' ORDER BY workspace_id::text, user_id), ''))
    FROM caseproof_synthetic_trial_onboarding_progress
  ),
  'reviewProgressFingerprint', (
    SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || user_id || ':' || summary_id::text || ':' || schema_version::text || ':' || revision::text || ':' || intake_reviewed::text || ':' || evidence_reviewed::text || ':' || missing_information_reviewed::text || ':' || route_posture_reviewed::text || ':' || human_ownership_reviewed::text, ',' ORDER BY workspace_id::text, user_id, summary_id::text), ''))
    FROM caseproof_synthetic_trial_review_progress
  ),
  'reportBackFingerprint', (
    SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || user_id || ':' || revision::text || ':' || workflow_clarity || ':' || packet_evidence_clarity || ':' || missing_information_clarity || ':' || route_owner_clarity || ':' || trial_readout_clarity, ',' ORDER BY workspace_id::text, user_id), ''))
    FROM caseproof_synthetic_trial_report_back
  ),
  'invitationFingerprint', (
    SELECT md5(COALESCE(string_agg(id::text || ':' || workspace_id::text || ':' || claim_code_sha256 || ':' || invitation_status || ':' || participant_role || ':' || delivery || ':' || public_link || ':' || created_by_user_id || ':' || COALESCE(accepted_by_user_id, '') || ':' || created_at::text || ':' || updated_at::text || ':' || COALESCE(accepted_at::text, ''), ',' ORDER BY workspace_id::text, id::text), ''))
    FROM caseproof_synthetic_trial_invitations
  ),
  'caseSummaryFingerprint', (
    SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || summary_id::text || ':' || display_order::text || ':' || summary_label || ':' || case_type || ':' || workflow_status || ':' || priority || ':' || readiness_status || ':' || summary_status || ':' || created_at::text || ':' || updated_at::text || ':' || COALESCE(deleted_at::text, ''), ',' ORDER BY workspace_id::text, display_order, summary_id::text), ''))
    FROM caseproof_synthetic_trial_case_summaries
  ),
  'auditFingerprint', (
    SELECT md5(COALESCE(string_agg(record_id::text || ':' || actor_id || ':' || role || ':' || action || ':' || source_client || ':' || array_to_string(changed_fields, '|'), ',' ORDER BY record_id::text, timestamp, id::text), ''))
    FROM audit_events
  )
)::text;`;

function composeArgs(args) {
  return ["compose", "--project-name", COMPOSE_PROJECT_NAME, "--file", COMPOSE_FILE, ...args];
}

function postgresExecArgs(args) {
  return composeArgs(["exec", "-T", SYNTHETIC_STAGING_POSTGRES_SERVICE, ...args]);
}

function psqlArgs(databaseName, sql) {
  return postgresExecArgs([
    "psql",
    "-U",
    SYNTHETIC_STAGING_DATABASE_USER,
    "-d",
    databaseName,
    "-Atq",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    sql
  ]);
}

function safeLines(value) {
  return String(value ?? "")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
}

function appendBounded(current, chunk) {
  const next = current + String(chunk ?? "");
  return next.length > 1_000_000 ? next.slice(-1_000_000) : next;
}

export function runProcess(executable, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(executable, args, {
      ...options,
      cwd: options.cwd ?? REPO_ROOT,
      env: options.env ?? process.env,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout = appendBounded(stdout, chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr = appendBounded(stderr, chunk);
    });
    child.on("error", reject);
    child.on("exit", (code) => resolvePromise({ code: code ?? 1, stdout, stderr }));
  });
}

async function execute(label, args, run, env) {
  const result = await run("docker", args, {
    cwd: REPO_ROOT,
    env: { ...process.env, ...env }
  });
  if (result.code !== 0) {
    throw new Error(`${label} failed.`);
  }
  return result.stdout;
}

function parseSnapshot(stdout) {
  const line = safeLines(stdout).at(-1);
  let snapshot;
  try {
    snapshot = JSON.parse(line ?? "");
  } catch {
    throw new Error("Database snapshot was not valid minimized JSON evidence.");
  }
  if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) {
    throw new Error("Database snapshot had an invalid shape.");
  }
  if (JSON.stringify(Object.keys(snapshot).sort()) !== JSON.stringify(SNAPSHOT_KEYS)) {
    throw new Error("Database snapshot contained unexpected evidence fields.");
  }
  if (snapshot.contractVersion !== 3) {
    throw new Error("Database snapshot contract version was invalid.");
  }
  for (const key of SNAPSHOT_COUNT_KEYS) {
    if (!Number.isInteger(snapshot[key]) || snapshot[key] < 0) {
      throw new Error(`Database snapshot ${key} count was invalid.`);
    }
  }
  for (const key of REQUIRED_POPULATED_KEYS) {
    if (snapshot[key] < 1) {
      throw new Error(`Database snapshot ${key} lacked required synthetic drill evidence.`);
    }
  }
  for (const [key, expectedCount] of Object.entries(REQUIRED_POST_REHEARSAL_RESET_COUNTS)) {
    if (snapshot[key] !== expectedCount) {
      throw new Error(`Database snapshot ${key} did not reflect the post-rehearsal workspace reset.`);
    }
  }
  if (snapshot.caseProofActiveSyntheticCaseSummaries !== 0) {
    throw new Error("Database snapshot retained active synthetic case summaries after workspace reset.");
  }
  if (
    snapshot.caseProofActiveSyntheticLabDirectoryEntries !== 0 ||
    snapshot.caseProofRetiredSyntheticLabDirectoryEntries < 2 ||
    snapshot.caseProofLabDirectoryEntries !== snapshot.caseProofRetiredSyntheticLabDirectoryEntries ||
    snapshot.caseProofRetiredSyntheticLabDirectoryEntries !==
      snapshot.caseProofRetiredSyntheticLabWorkspaceCount
  ) {
    throw new Error("Database snapshot synthetic lab-directory retirement evidence was invalid.");
  }
  if (
    snapshot.caseProofRevokedSyntheticCaseSummaries < 6 ||
    snapshot.caseProofRevokedSyntheticCaseSummaries % 3 !== 0 ||
    snapshot.caseProofSyntheticCaseSummaries !==
      snapshot.caseProofActiveSyntheticCaseSummaries + snapshot.caseProofRevokedSyntheticCaseSummaries
  ) {
    throw new Error("Database snapshot synthetic case-summary retirement evidence was invalid.");
  }
  for (const key of SNAPSHOT_FINGERPRINT_KEYS) {
    if (typeof snapshot[key] !== "string" || !FINGERPRINT_PATTERN.test(snapshot[key])) {
      throw new Error(`Database snapshot ${key} was invalid.`);
    }
  }
  return Object.freeze({ ...snapshot });
}

export function compareRollbackSnapshots(source, restored) {
  const mismatches = SNAPSHOT_KEYS.filter((key) => source[key] !== restored[key]);
  return { ok: mismatches.length === 0, mismatches };
}

function assertBackupListing(stdout) {
  for (const tableName of REQUIRED_BACKUP_TABLES) {
    const pattern = new RegExp(`\\bTABLE public ${tableName}\\b`, "u");
    if (!pattern.test(stdout)) {
      throw new Error(`Backup archive did not contain required table ${tableName}.`);
    }
  }
}

async function verifyStackIdentity(run, env) {
  const services = new Set(
    safeLines(
      await execute(
        "Synthetic staging running-service inspection",
        composeArgs(["ps", "--status", "running", "--services"]),
        run,
        env
      )
    )
  );
  if (services.size !== REQUIRED_SERVICES.length || REQUIRED_SERVICES.some((service) => !services.has(service))) {
    throw new Error("Synthetic staging services did not match the exact isolated stack.");
  }

  const containerId = safeLines(
    await execute(
      "Synthetic staging Postgres container inspection",
      composeArgs(["ps", "-q", SYNTHETIC_STAGING_POSTGRES_SERVICE]),
      run,
      env
    )
  ).at(-1);
  if (!containerId || !/^[a-f0-9]{12,64}$/u.test(containerId)) {
    throw new Error("Synthetic staging Postgres container identity was unavailable.");
  }

  const labels = safeLines(
    await execute(
      "Synthetic staging Compose label inspection",
      [
        "inspect",
        "--format",
        '{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}',
        containerId
      ],
      run,
      env
    )
  ).at(-1);
  if (labels !== `${COMPOSE_PROJECT_NAME}|${SYNTHETIC_STAGING_POSTGRES_SERVICE}`) {
    throw new Error("Synthetic staging Postgres container labels did not match the isolated project.");
  }

  const volume = safeLines(
    await execute(
      "Synthetic staging Postgres volume inspection",
      [
        "inspect",
        "--format",
        '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}',
        containerId
      ],
      run,
      env
    )
  ).at(-1);
  if (volume !== EXPECTED_VOLUME_NAME) {
    throw new Error("Synthetic staging Postgres volume did not match the isolated project.");
  }

  const databaseIdentity = safeLines(
    await execute(
      "Synthetic staging database identity inspection",
      psqlArgs(
        SYNTHETIC_STAGING_DATABASE_NAME,
        "SELECT current_database() || '|' || current_user;"
      ),
      run,
      env
    )
  ).at(-1);
  if (databaseIdentity !== `${SYNTHETIC_STAGING_DATABASE_NAME}|${SYNTHETIC_STAGING_DATABASE_USER}`) {
    throw new Error("Synthetic staging database identity did not match the isolated contract.");
  }
}

async function captureSnapshot(label, run, env) {
  return parseSnapshot(
    await execute(label, psqlArgs(SYNTHETIC_STAGING_DATABASE_NAME, SNAPSHOT_SQL), run, env)
  );
}

async function removeRecoveryBackup(run, env) {
  await execute(
    "Synthetic staging rollback backup cleanup",
    postgresExecArgs(["rm", "-f", SYNTHETIC_STAGING_BACKUP_PATH]),
    run,
    env
  );
}

async function removeCandidateBackup(run, env) {
  await execute(
    "Synthetic staging rollback candidate cleanup",
    postgresExecArgs(["rm", "-f", SYNTHETIC_STAGING_CANDIDATE_BACKUP_PATH]),
    run,
    env
  );
}

async function promoteCandidateBackup(run, env) {
  await execute(
    "Synthetic staging rollback candidate promotion",
    postgresExecArgs(["mv", "-f", SYNTHETIC_STAGING_CANDIDATE_BACKUP_PATH, SYNTHETIC_STAGING_BACKUP_PATH]),
    run,
    env
  );
}

async function terminateDatabaseConnections(run, env) {
  await execute(
    "Synthetic staging database connection termination",
    psqlArgs(
      "postgres",
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${SYNTHETIC_STAGING_DATABASE_NAME}' AND pid <> pg_backend_pid();`
    ),
    run,
    env
  );
}

async function recreateAndRestoreDatabase(run, env, onDropAttempt = () => undefined) {
  await terminateDatabaseConnections(run, env);
  onDropAttempt();
  await execute(
    "Synthetic staging database drop",
    psqlArgs("postgres", `DROP DATABASE IF EXISTS ${SYNTHETIC_STAGING_DATABASE_NAME};`),
    run,
    env
  );
  await execute(
    "Synthetic staging database recreation",
    psqlArgs(
      "postgres",
      `CREATE DATABASE ${SYNTHETIC_STAGING_DATABASE_NAME} OWNER ${SYNTHETIC_STAGING_DATABASE_USER};`
    ),
    run,
    env
  );
  await execute(
    "Synthetic staging database restore",
    postgresExecArgs([
      "pg_restore",
      "-U",
      SYNTHETIC_STAGING_DATABASE_USER,
      "-d",
      SYNTHETIC_STAGING_DATABASE_NAME,
      "--no-owner",
      "--no-privileges",
      "--exit-on-error",
      SYNTHETIC_STAGING_BACKUP_PATH
    ]),
    run,
    env
  );
}

async function waitForWeb(fetchImpl, attempts = 30, delayMs = 1000) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetchImpl(SYNTHETIC_STAGING_WEB_URL, { headers: { Accept: "text/html" } });
      if (response.status === 200) return;
    } catch {
      // The nginx container may still be starting after the database rollback.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs));
  }
  throw new Error("Synthetic staging web did not become ready after rollback.");
}

export async function runSyntheticStagingRollback(
  inputEnv = process.env,
  run = runProcess,
  fetchImpl = globalThis.fetch,
  waitForHealth = waitForSyntheticHealth,
  signalTarget = process
) {
  const validation = validateLifecycleEnv(inputEnv);
  if (!validation.ok) {
    return { ok: false, checks: [], failures: validation.failures.map((failure) => failure.name) };
  }

  const env = { ...inputEnv };
  const checks = [];
  const failures = [];
  let writersStopAttempted = false;
  let backupCleanupRequired = false;
  let candidateCleanupRequired = false;
  let backupCreated = false;
  let backupVerified = false;
  let databaseDropStarted = false;
  let metadataVerified = false;
  let servicesRecovered = false;
  let sourceSnapshot = null;
  let interruptedBy = null;

  const handleSignal = (signal) => {
    interruptedBy ??= signal;
  };
  const signalHandlers = ["SIGINT", "SIGTERM"].map((signal) => {
    const handler = () => handleSignal(signal);
    signalTarget?.on?.(signal, handler);
    return { signal, handler };
  });
  const interruptionMessage = () => `Synthetic staging rollback interrupted by ${interruptedBy}.`;
  const assertNotInterrupted = () => {
    if (interruptedBy) throw new Error(interruptionMessage());
  };

  try {
    await verifyStackIdentity(run, env);
    checks.push("exact isolated stack identity");
    assertNotInterrupted();

    writersStopAttempted = true;
    await execute(
      "Synthetic staging writer quiesce",
      composeArgs(["stop", SYNTHETIC_STAGING_WEB_SERVICE, SYNTHETIC_STAGING_BACKEND_SERVICE]),
      run,
      env
    );
    checks.push("writers quiesced");
    assertNotInterrupted();

    sourceSnapshot = await captureSnapshot("Synthetic staging source metadata snapshot", run, env);
    checks.push("metadata-only source snapshot");
    checks.push("post-rehearsal trial-progress reset evidence");
    checks.push("synthetic lab-route retirement evidence");
    assertNotInterrupted();

    candidateCleanupRequired = true;
    await removeCandidateBackup(run, env);
    assertNotInterrupted();
    await execute(
      "Synthetic staging custom-format backup",
      postgresExecArgs([
        "pg_dump",
        "-U",
        SYNTHETIC_STAGING_DATABASE_USER,
        "-d",
        SYNTHETIC_STAGING_DATABASE_NAME,
        "--format=custom",
        "--no-owner",
        "--no-privileges",
        "--file",
        SYNTHETIC_STAGING_CANDIDATE_BACKUP_PATH
      ]),
      run,
      env
    );
    assertNotInterrupted();
    const archiveListing = await execute(
      "Synthetic staging backup archive inspection",
      postgresExecArgs(["pg_restore", "--list", SYNTHETIC_STAGING_CANDIDATE_BACKUP_PATH]),
      run,
      env
    );
    assertBackupListing(archiveListing);
    checks.push("required tables present in backup");
    assertNotInterrupted();
    await promoteCandidateBackup(run, env);
    backupCreated = true;
    backupVerified = true;
    backupCleanupRequired = true;
    checks.push("validated backup promoted for recovery");
    assertNotInterrupted();

    await recreateAndRestoreDatabase(run, env, () => {
      databaseDropStarted = true;
    });
    assertNotInterrupted();

    const restoredSnapshot = await captureSnapshot("Synthetic staging restored metadata snapshot", run, env);
    const comparison = compareRollbackSnapshots(sourceSnapshot, restoredSnapshot);
    if (!comparison.ok) {
      throw new Error(`Restored metadata differed for: ${comparison.mismatches.join(", ")}.`);
    }
    metadataVerified = true;
    checks.push("destructive rollback matched source");
  } catch (error) {
    failures.push(error instanceof Error ? error.message : "Synthetic staging rollback failed.");
    if (databaseDropStarted && backupVerified && sourceSnapshot) {
      try {
        await recreateAndRestoreDatabase(run, env);
        const recoveredSnapshot = await captureSnapshot(
          "Synthetic staging failure-path restored metadata snapshot",
          run,
          env
        );
        const recoveryComparison = compareRollbackSnapshots(sourceSnapshot, recoveredSnapshot);
        if (!recoveryComparison.ok) {
          throw new Error("Failure-path restored metadata did not match the source snapshot.");
        }
        metadataVerified = true;
        checks.push("failure-path database recovery");
      } catch {
        failures.push("Failure-path database recovery could not be verified; preserve the backup and reset the isolated synthetic stack.");
      }
    }
  } finally {
    if (writersStopAttempted) {
      try {
        await execute(
          "Synthetic staging service restart",
          composeArgs([
            "up",
            "--detach",
            "--no-build",
            "--wait",
            SYNTHETIC_STAGING_BACKEND_SERVICE,
            SYNTHETIC_STAGING_WEB_SERVICE
          ]),
          run,
          env
        );
        await waitForHealth(fetchImpl);
        await waitForWeb(fetchImpl);
        servicesRecovered = true;
        checks.push("services restarted");
      } catch {
        failures.push("Synthetic staging services did not recover after rollback.");
      }
    }

    if (backupCleanupRequired) {
      const preserveForRecovery = backupCreated && backupVerified && (!metadataVerified || !servicesRecovered);
      if (preserveForRecovery) {
        checks.push("rollback backup preserved for recovery");
      } else {
        try {
          await removeRecoveryBackup(run, env);
          checks.push("temporary backup removed");
        } catch {
          failures.push("Temporary rollback backup cleanup failed.");
        }
      }
    }

    if (candidateCleanupRequired) {
      try {
        await removeCandidateBackup(run, env);
        checks.push("candidate backup removed");
      } catch {
        failures.push("Temporary rollback candidate cleanup failed.");
      }
    }

    for (const { signal, handler } of signalHandlers) {
      signalTarget?.off?.(signal, handler);
    }
  }

  if (interruptedBy && !failures.includes(interruptionMessage())) {
    failures.push(interruptionMessage());
  }

  return { ok: failures.length === 0, checks, failures, interruptedBy };
}

export function formatSyntheticStagingRollbackResult(result) {
  const lines = [
    result.ok
      ? "PASS: CaseProof synthetic staging backup/restore rollback passed."
      : "FAIL: CaseProof synthetic staging backup/restore rollback failed.",
    ...result.checks.map((check) => `- ${check}`),
    ...result.failures.map((failure) => `- ${failure}`)
  ];
  return `${lines.join("\n")}\n`;
}

export async function main(baseEnv = process.env, run = runProcess, fetchImpl = globalThis.fetch) {
  const result = await runSyntheticStagingRollback(baseEnv, run, fetchImpl);
  process.stdout.write(formatSyntheticStagingRollbackResult(result));
  if (result.interruptedBy === "SIGINT") return 130;
  if (result.interruptedBy === "SIGTERM") return 143;
  return result.ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then((code) => {
    process.exitCode = code;
  });
}
