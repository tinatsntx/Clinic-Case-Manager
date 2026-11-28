import { closeSync, existsSync, mkdtempSync, openSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "postgres"]);
const SAFE_DB_NAME_PATTERN = /(?:dev|test|staging|synthetic|drill)/i;
const SAFE_DB_IDENTIFIER_PATTERN = /^[a-zA-Z0-9_]+$/;
const CONTENT_FINGERPRINT_PATTERN = /^[0-9a-f]{64}$/;
const CLINIC_CAPTURE_SQL = {
  ArchivedCaseCount: "SELECT count(*) FROM public.cdl_cases WHERE deleted_at IS NOT NULL;",
  ContactCount: "SELECT count(*) FROM public.doctor_contacts;",
  // Hash each row in SQL before aggregation, with a fixed timezone for timestamp serialization.
  CaseFingerprint: contentFingerprintSql("cdl_cases", "ARRAY['sync_xid', 'last_synced_at']"),
  ContactFingerprint: contentFingerprintSql("doctor_contacts", "ARRAY['sync_xid']")
};

function contentFingerprintSql(table, excludedKeys) {
  return `SET TIME ZONE 'UTC';
    SELECT encode(sha256(convert_to(COALESCE(string_agg(
      encode(sha256(convert_to((to_jsonb(row) - ${excludedKeys})::text, 'UTF8')), 'hex'),
      '' ORDER BY row.stable_id
    ), ''), 'UTF8')), 'hex') FROM public.${table} AS row;`;
}
const ASSOCIATION_FINGERPRINT_PATTERN = /^[0-9a-f]{32}$/;
const CASEPROOF_MEMBERSHIP_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(account_id::text || ':' || user_id || ':' || role || ':' || status, ',' ORDER BY account_id::text, user_id, role, status), '')) FROM caseproof_account_memberships;";
const CASEPROOF_ONBOARDING_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || user_id || ':' || revision::text || ':' || review_demo_workflow::text || ':' || inspect_packet_readiness::text || ':' || review_closed_actions::text || ':' || identify_next_safe_action::text, ',' ORDER BY workspace_id::text, user_id), '')) FROM caseproof_synthetic_trial_onboarding_progress;";
const CASEPROOF_REVIEW_PROGRESS_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || user_id || ':' || summary_id::text || ':' || schema_version::text || ':' || revision::text || ':' || intake_reviewed::text || ':' || evidence_reviewed::text || ':' || missing_information_reviewed::text || ':' || route_posture_reviewed::text || ':' || human_ownership_reviewed::text, ',' ORDER BY workspace_id::text, user_id, summary_id::text), '')) FROM caseproof_synthetic_trial_review_progress;";
const CASEPROOF_MISSING_INFORMATION_RESOLUTION_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || user_id || ':' || summary_id::text || ':' || schema_version::text || ':' || revision::text || ':' || resolution_state || ':' || source_review_revision::text || ':' || recorded_at::text, ',' ORDER BY workspace_id::text, user_id, summary_id::text), '')) FROM caseproof_synthetic_trial_missing_information_resolutions;";
const CASEPROOF_PRODUCTION_HOLD_CHOICE_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || user_id || ':' || summary_id::text || ':' || schema_version::text || ':' || revision::text || ':' || choice || ':' || source_review_revision::text || ':' || source_resolution_revision::text || ':' || recorded_at::text, ',' ORDER BY workspace_id::text, user_id, summary_id::text), '')) FROM caseproof_synthetic_trial_production_hold_choices;";
const CASEPROOF_HANDOFF_REHEARSAL_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || user_id || ':' || summary_id::text || ':' || lab_directory_entry_id::text || ':' || schema_version::text || ':' || revision::text || ':' || state || ':' || follow_up_required::text, ',' ORDER BY workspace_id::text, user_id, summary_id::text), '')) FROM caseproof_synthetic_trial_handoff_rehearsals;";
const CASEPROOF_HANDOFF_REHEARSAL_EVENT_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(event_id::text || ':' || workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || user_id || ':' || summary_id::text || ':' || lab_directory_entry_id::text || ':' || from_state || ':' || to_state || ':' || follow_up_required::text || ':' || attempt::text || ':' || revision::text || ':' || created_at::text, ',' ORDER BY event_id), '')) FROM caseproof_synthetic_trial_handoff_rehearsal_events;";
const CASEPROOF_CASE_SUMMARY_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || summary_id::text || ':' || display_order::text || ':' || summary_label || ':' || case_type || ':' || workflow_status || ':' || priority || ':' || readiness_status || ':' || summary_status || ':' || created_at::text || ':' || updated_at::text || ':' || COALESCE(deleted_at::text, ''), ',' ORDER BY workspace_id::text, display_order, summary_id::text), '')) FROM caseproof_synthetic_trial_case_summaries;";
const CASEPROOF_REPORT_BACK_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || user_id || ':' || schema_version::text || ':' || revision::text || ':' || workflow_clarity || ':' || packet_evidence_clarity || ':' || missing_information_clarity || ':' || route_owner_clarity || ':' || trial_readout_clarity, ',' ORDER BY workspace_id::text, user_id), '')) FROM caseproof_synthetic_trial_report_back;";
const CASEPROOF_EVALUATION_RECEIPT_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || user_id || ':' || schema_version::text || ':' || evaluation_version::text || ':' || status || ':' || source_report_back_revision::text || ':' || recorded_at::text, ',' ORDER BY workspace_id::text, user_id), '')) FROM caseproof_synthetic_trial_evaluation_receipts;";
const CASEPROOF_OBSERVATION_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || schema_version::text || ':' || observation_version::text || ':' || status || ':' || source_report_back_revision::text || ':' || facilitated_session_context || ':' || trial_entry_friction::text || ':' || workspace_setup_friction::text || ':' || packet_review_friction::text || ':' || report_back_friction::text || ':' || readout_next_action_friction::text || ':' || participant_controlled_browser::text || ':' || visible_guidance_only::text || ':' || synthetic_data_only::text || ':' || observation_scope || ':' || independent_human_identity || ':' || outside_lab_validation || ':' || approval || ':' || production || ':' || phi || ':' || recorded_at::text, ',' ORDER BY workspace_id::text), '')) FROM caseproof_synthetic_trial_observations;";
const CASEPROOF_FACILITATED_OBSERVATION_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(account_id::text || ':' || account_kind || ':' || synthetic::text || ':' || schema_version::text || ':' || fixture_set_version || ':' || fixture_count::text || ':' || asset_count::text || ':' || asset_acceptable_count::text || ':' || asset_needs_revision_count::text || ':' || asset_not_assessed_count::text || ':' || comprehension_demonstrated_count::text || ':' || comprehension_needs_review_count::text || ':' || comprehension_not_assessed_count::text || ':' || session_context || ':' || participant_controlled_browser::text || ':' || visible_guidance_only::text || ':' || synthetic_data_only::text || ':' || owner_attested_observed_session::text || ':' || status || ':' || revision::text || ':' || observation_scope || ':' || independent_human_identity || ':' || outside_lab_validation || ':' || approval || ':' || production || ':' || phi || ':' || evidence_basis || ':' || workflow_completion_proof, ',' ORDER BY account_id::text, fixture_set_version, id::text), '')) FROM caseproof_synthetic_vision_facilitated_observations;";
const CASEPROOF_FOLLOW_UP_RETEST_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || schema_version::text || ':' || retest_version::text || ':' || status || ':' || source_observation_version::text || ':' || source_report_back_revision::text || ':' || facilitated_session_context || ':' || trial_entry_focus::text || ':' || workspace_setup_focus::text || ':' || packet_review_focus::text || ':' || report_back_focus::text || ':' || readout_next_action_focus::text || ':' || attempt::text || ':' || attempt_limit::text || ':' || observation_scope || ':' || independent_human_identity || ':' || outside_lab_validation || ':' || approval || ':' || production || ':' || phi || ':' || prepared_at::text || ':' || COALESCE(completed_at::text, ''), ',' ORDER BY workspace_id::text), '')) FROM caseproof_synthetic_trial_follow_up_retests;";
const CASEPROOF_INVITATION_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(id::text || ':' || workspace_id::text || ':' || account_kind || ':' || synthetic::text || ':' || claim_code_sha256 || ':' || invitation_status || ':' || participant_role || ':' || delivery || ':' || public_link || ':' || created_by_user_id || ':' || COALESCE(accepted_by_user_id, ''), ',' ORDER BY workspace_id::text, id::text), '')) FROM caseproof_synthetic_trial_invitations;";
const AUDIT_ASSOCIATION_FINGERPRINT_SQL =
  "SELECT md5(COALESCE(string_agg(record_id::text || ':' || actor_id || ':' || role || ':' || action || ':' || source_client || ':' || array_to_string(changed_fields, '|'), ',' ORDER BY record_id::text, timestamp, id::text), '')) FROM audit_events;";
const currentFile = fileURLToPath(import.meta.url);
const REPO_ROOT = resolve(dirname(currentFile), "..");

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function boolValue(value) {
  return TRUE_VALUES.has(trim(value).toLowerCase());
}

function parseEnvLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return undefined;

  const separator = trimmed.indexOf("=");
  if (separator === -1) return undefined;

  const key = trimmed.slice(0, separator).trim();
  let value = trimmed.slice(separator + 1).trim();
  if (!key) return undefined;

  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  return [key, value];
}

export function loadEnvFile(filePath) {
  const resolved = resolve(filePath);
  if (!existsSync(resolved)) {
    throw new Error(`Env file not found: ${resolved}`);
  }

  const values = {};
  for (const line of readFileSync(resolved, "utf8").split(/\r?\n/)) {
    const parsed = parseEnvLine(line);
    if (parsed) {
      const [key, value] = parsed;
      values[key] = value;
    }
  }
  return values;
}

function parseDatabaseUrl(name, value, failures) {
  const raw = trim(value);
  if (!raw) {
    failures.push({ name, action: `${name} is required.` });
    return undefined;
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    failures.push({ name, action: `${name} must be a valid PostgreSQL URL.` });
    return undefined;
  }

  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    failures.push({ name, action: `${name} must use postgres:// or postgresql://.` });
  }

  if (parsed.search || parsed.hash) {
    failures.push({ name, action: `${name} must use explicit URL connection fields without query or fragment overrides.` });
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!databaseName) {
    failures.push({ name, action: `${name} must include a database name.` });
  }

  return {
    raw,
    url: parsed,
    host: parsed.hostname,
    databaseName
  };
}

function isAllowedLocalHost(hostname) {
  const normalized = hostname.toLowerCase();
  return LOCAL_HOSTS.has(normalized) || normalized.startsWith("127.") || /^postgres[-_a-z0-9]*$/i.test(normalized);
}

function isSameDatabaseTarget(left, right) {
  const leftPort = left.url.port || "5432";
  const rightPort = right.url.port || "5432";
  return (
    left.host.toLowerCase() === right.host.toLowerCase() &&
    leftPort === rightPort &&
    left.databaseName === right.databaseName
  );
}

function databaseUrlForName(source, databaseName) {
  const next = new URL(source.url.toString());
  next.pathname = `/${databaseName}`;
  return next.toString();
}

function maintenanceUrlFor(source) {
  return databaseUrlForName(source, "postgres");
}

function quoteSqlIdentifier(identifier) {
  if (!SAFE_DB_IDENTIFIER_PATTERN.test(identifier)) {
    throw new Error(`Unsafe database identifier for drill command generation: ${identifier}`);
  }
  return `"${identifier.replaceAll('"', '""')}"`;
}

export function redactDatabaseUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.password) {
      url.password = "REDACTED";
    }
    if (url.username) {
      url.username = "REDACTED";
    }
    return url.toString();
  } catch {
    return "(invalid database URL)";
  }
}

function defaultRestoreDatabaseName(databaseName) {
  return `${databaseName}_restore_drill`;
}

function isAllowedAdminDatabaseName(databaseName) {
  return databaseName === "postgres" || databaseName === "template1" || SAFE_DB_NAME_PATTERN.test(databaseName);
}

export function validateDrillEnv(inputEnv = process.env) {
  const env = { ...inputEnv };
  const failures = [];

  if (!boolValue(env.ALLOW_SYNTHETIC_DB_DRILL)) {
    failures.push({
      name: "ALLOW_SYNTHETIC_DB_DRILL",
      action: "Set ALLOW_SYNTHETIC_DB_DRILL=true only for a local synthetic drill."
    });
  }

  if (trim(env.NODE_ENV).toLowerCase() === "production") {
    failures.push({
      name: "NODE_ENV",
      action: "This executable is local-synthetic-only and refuses NODE_ENV=production."
    });
  }

  const source = parseDatabaseUrl("DATABASE_URL", env.DATABASE_URL, failures);
  let restore;
  let admin;
  if (source) {
    if (!isAllowedLocalHost(source.host)) {
      failures.push({
        name: "DATABASE_URL",
        action: "DATABASE_URL host must be localhost, 127.0.0.1, or a local Docker service name such as postgres."
      });
    }
    if (!SAFE_DB_NAME_PATTERN.test(source.databaseName)) {
      failures.push({
        name: "DATABASE_URL",
        action: "DATABASE_URL database name must include dev, test, staging, synthetic, or drill."
      });
    }

    const restoreUrl = trim(env.RESTORE_DATABASE_URL) || databaseUrlForName(source, defaultRestoreDatabaseName(source.databaseName));
    restore = parseDatabaseUrl("RESTORE_DATABASE_URL", restoreUrl, failures);
  }

  if (restore) {
    if (!isAllowedLocalHost(restore.host)) {
      failures.push({
        name: "RESTORE_DATABASE_URL",
        action: "RESTORE_DATABASE_URL host must be localhost, 127.0.0.1, or a local Docker service name such as postgres."
      });
    }
    if (!SAFE_DB_NAME_PATTERN.test(restore.databaseName)) {
      failures.push({
        name: "RESTORE_DATABASE_URL",
        action: "RESTORE_DATABASE_URL database name must include dev, test, staging, synthetic, or drill."
      });
    }
    if (!SAFE_DB_IDENTIFIER_PATTERN.test(restore.databaseName)) {
      failures.push({
        name: "RESTORE_DATABASE_URL",
        action: "RESTORE_DATABASE_URL database name may contain only letters, numbers, and underscores."
      });
    }
    if (source && isSameDatabaseTarget(source, restore)) {
      failures.push({
        name: "RESTORE_DATABASE_URL",
        action: "RESTORE_DATABASE_URL must identify a different database target from DATABASE_URL."
      });
    }
  }

  if (restore) {
    const adminUrl = trim(env.RESTORE_ADMIN_DATABASE_URL) || maintenanceUrlFor(restore);
    admin = parseDatabaseUrl("RESTORE_ADMIN_DATABASE_URL", adminUrl, failures);
  }

  if (admin) {
    if (!isAllowedLocalHost(admin.host)) {
      failures.push({
        name: "RESTORE_ADMIN_DATABASE_URL",
        action: "RESTORE_ADMIN_DATABASE_URL host must be localhost, 127.0.0.1, or a local Docker service name such as postgres."
      });
    }
    if (admin.host.toLowerCase() !== restore.host.toLowerCase() ||
        (admin.url.port || "5432") !== (restore.url.port || "5432")) {
      failures.push({
        name: "RESTORE_ADMIN_DATABASE_URL",
        action: "The maintenance connection must be on the restore cluster."
      });
    }
    if (!isAllowedAdminDatabaseName(admin.databaseName)) {
      failures.push({
        name: "RESTORE_ADMIN_DATABASE_URL",
        action: "RESTORE_ADMIN_DATABASE_URL database name must be postgres, template1, or include dev, test, staging, synthetic, or drill."
      });
    }
    if (!SAFE_DB_IDENTIFIER_PATTERN.test(admin.databaseName)) {
      failures.push({
        name: "RESTORE_ADMIN_DATABASE_URL",
        action: "RESTORE_ADMIN_DATABASE_URL database name may contain only letters, numbers, and underscores."
      });
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    source,
    restore,
    admin,
    env
  };
}

function commandDisplay(command) {
  return command.command ? `${command.command} ${command.args.join(" ")}`.trim() : "(in-process API check)";
}

export function buildDrillPlan(inputEnv = process.env, options = {}) {
  const validation = validateDrillEnv(inputEnv);
  const backupFile = options.backupFile || join(mkdtempSync(join(tmpdir(), "ccm-db-restore-drill-")), "ccm-sync.dump");
  const commands = [];

  if (!validation.ok || !validation.source || !validation.restore || !validation.admin) {
    return { ...validation, backupFile, commands };
  }

  const restoreDatabaseName = validation.restore.databaseName;
  const adminUrl = validation.admin.raw;
  const sourceUrlPlaceholder = "$DATABASE_URL";
  const restoreUrlPlaceholder = "$RESTORE_DATABASE_URL";
  const adminUrlPlaceholder = "$RESTORE_ADMIN_DATABASE_URL";
  const clinicCaptures = (side, url) => Object.entries(CLINIC_CAPTURE_SQL).map(([key, sql]) => ({
    label: `Capture ${side} ${key}`,
    command: "psql",
    args: [url, "-At", "-c", sql],
    captureKey: side + key
  }));

  commands.push({
    label: "Run migrations against the source synthetic database",
    command: "npm",
    args: ["--prefix", "sync-backend", "run", "migrate"]
  });
  commands.push({
    label: "Seed or refresh synthetic CDL cases in the source database",
    command: "npm",
    args: ["--prefix", "sync-backend", "run", "seed"]
  });
  commands.push({
    label: "Record source case count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM cdl_cases;"],
    captureKey: "sourceCaseCount"
  });
  commands.push({
    label: "Record source lab work log count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM lab_work_logs;"],
    captureKey: "sourceLabWorkLogCount"
  });
  commands.push({
    label: "Record source CaseProof account count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_accounts;"],
    captureKey: "sourceCaseProofAccountCount"
  });
  commands.push({
    label: "Record source CaseProof membership count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_account_memberships;"],
    captureKey: "sourceCaseProofMembershipCount"
  });
  commands.push({
    label: "Record source CaseProof membership association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_MEMBERSHIP_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofMembershipAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof lab directory count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_lab_directory_entries;"],
    captureKey: "sourceCaseProofLabDirectoryCount"
  });
  commands.push({
    label: "Record source CaseProof external exchange draft count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_external_exchange_drafts;"],
    captureKey: "sourceCaseProofExternalExchangeDraftCount"
  });
  commands.push({
    label: "Record source CaseProof synthetic trial onboarding progress count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_onboarding_progress;"],
    captureKey: "sourceCaseProofSyntheticTrialOnboardingProgressCount"
  });
  commands.push({
    label: "Record source CaseProof onboarding association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_ONBOARDING_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofOnboardingAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof synthetic trial review progress count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_review_progress;"],
    captureKey: "sourceCaseProofSyntheticTrialReviewProgressCount"
  });
  commands.push({
    label: "Record source CaseProof review progress association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_REVIEW_PROGRESS_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofReviewProgressAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof missing-information resolution count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_missing_information_resolutions;"],
    captureKey: "sourceCaseProofMissingInformationResolutionCount"
  });
  commands.push({
    label: "Record source CaseProof missing-information resolution association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_MISSING_INFORMATION_RESOLUTION_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofMissingInformationResolutionAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof production-hold choice count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_production_hold_choices;"],
    captureKey: "sourceCaseProofProductionHoldChoiceCount"
  });
  commands.push({
    label: "Record source CaseProof production-hold choice association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_PRODUCTION_HOLD_CHOICE_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofProductionHoldChoiceAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof synthetic trial handoff rehearsal count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_handoff_rehearsals;"],
    captureKey: "sourceCaseProofSyntheticTrialHandoffRehearsalCount"
  });
  commands.push({
    label: "Record source CaseProof handoff rehearsal association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_HANDOFF_REHEARSAL_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofHandoffRehearsalAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof synthetic trial handoff rehearsal event count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_handoff_rehearsal_events;"],
    captureKey: "sourceCaseProofSyntheticTrialHandoffRehearsalEventCount"
  });
  commands.push({
    label: "Record source CaseProof handoff rehearsal event association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_HANDOFF_REHEARSAL_EVENT_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofHandoffRehearsalEventAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof synthetic case summary count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_case_summaries;"],
    captureKey: "sourceCaseProofSyntheticCaseSummaryCount"
  });
  commands.push({
    label: "Record source CaseProof case-summary association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_CASE_SUMMARY_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofCaseSummaryAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof synthetic trial report-back count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_report_back;"],
    captureKey: "sourceCaseProofSyntheticTrialReportBackCount"
  });
  commands.push({
    label: "Record source CaseProof report-back association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_REPORT_BACK_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofReportBackAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof synthetic trial evaluation receipt count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_evaluation_receipts;"],
    captureKey: "sourceCaseProofSyntheticTrialEvaluationReceiptCount"
  });
  commands.push({
    label: "Record source CaseProof evaluation receipt association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_EVALUATION_RECEIPT_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofEvaluationReceiptAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof synthetic trial observation count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_observations;"],
    captureKey: "sourceCaseProofSyntheticTrialObservationCount"
  });
  commands.push({
    label: "Record source CaseProof observation association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_OBSERVATION_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofObservationAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof facilitated synthetic vision observation count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_vision_facilitated_observations;"],
    captureKey: "sourceCaseProofFacilitatedVisionObservationCount"
  });
  commands.push({
    label: "Record source CaseProof facilitated synthetic vision observation association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_FACILITATED_OBSERVATION_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofFacilitatedVisionObservationAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof synthetic trial follow-up retest count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_follow_up_retests;"],
    captureKey: "sourceCaseProofSyntheticTrialFollowUpRetestCount"
  });
  commands.push({
    label: "Record source CaseProof follow-up retest association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_FOLLOW_UP_RETEST_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofFollowUpRetestAssociationFingerprint"
  });
  commands.push({
    label: "Record source CaseProof synthetic trial invitation count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_invitations;"],
    captureKey: "sourceCaseProofSyntheticTrialInvitationCount"
  });
  commands.push({
    label: "Record source CaseProof invitation association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", CASEPROOF_INVITATION_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceCaseProofInvitationAssociationFingerprint"
  });
  commands.push({
    label: "Record source audit event count",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM audit_events;"],
    captureKey: "sourceAuditEventCount"
  });
  commands.push({
    label: "Record source audit action summary",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT COALESCE(string_agg(action || ':' || action_count, ',' ORDER BY action), 'none:0') FROM (SELECT action, count(*)::text AS action_count FROM audit_events GROUP BY action) AS audit_action_counts;"],
    captureKey: "sourceAuditActionSummary"
  });
  commands.push({
    label: "Record source audit association fingerprint",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", AUDIT_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "sourceAuditAssociationFingerprint"
  });
  commands.push(...clinicCaptures("source", sourceUrlPlaceholder));
  commands.push({
    label: "Capture pre-backup case cursor and contact checkpoint",
    drillStep: "source",
    args: []
  });
  commands.push({
    label: "Create custom-format backup",
    command: "pg_dump",
    args: ["--format=custom", "--no-owner", "--no-privileges", "--file", backupFile, sourceUrlPlaceholder]
  });
  commands.push({
    label: "Create isolated restore database",
    createsScratch: true,
    command: "psql",
    args: [adminUrlPlaceholder, "-v", "ON_ERROR_STOP=1", "-c", `CREATE DATABASE ${quoteSqlIdentifier(restoreDatabaseName)} TEMPLATE template0;`]
  });
  commands.push({
    label: "Restore backup into isolated database",
    command: "pg_restore",
    args: ["--dbname", restoreUrlPlaceholder, "--exit-on-error", "--no-owner", "--no-privileges", backupFile]
  });
  commands.push({
    label: "Verify restored case count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM cdl_cases;"],
    captureKey: "restoredCaseCount"
  });
  commands.push({
    label: "Verify restored lab work log count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM lab_work_logs;"],
    captureKey: "restoredLabWorkLogCount"
  });
  commands.push({
    label: "Verify restored CaseProof account count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_accounts;"],
    captureKey: "restoredCaseProofAccountCount"
  });
  commands.push({
    label: "Verify restored CaseProof membership count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_account_memberships;"],
    captureKey: "restoredCaseProofMembershipCount"
  });
  commands.push({
    label: "Verify restored CaseProof membership association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_MEMBERSHIP_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofMembershipAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof lab directory count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_lab_directory_entries;"],
    captureKey: "restoredCaseProofLabDirectoryCount"
  });
  commands.push({
    label: "Verify restored CaseProof external exchange draft count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_external_exchange_drafts;"],
    captureKey: "restoredCaseProofExternalExchangeDraftCount"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic trial onboarding progress count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_onboarding_progress;"],
    captureKey: "restoredCaseProofSyntheticTrialOnboardingProgressCount"
  });
  commands.push({
    label: "Verify restored CaseProof onboarding association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_ONBOARDING_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofOnboardingAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic trial review progress count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_review_progress;"],
    captureKey: "restoredCaseProofSyntheticTrialReviewProgressCount"
  });
  commands.push({
    label: "Verify restored CaseProof review progress association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_REVIEW_PROGRESS_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofReviewProgressAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof missing-information resolution count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_missing_information_resolutions;"],
    captureKey: "restoredCaseProofMissingInformationResolutionCount"
  });
  commands.push({
    label: "Verify restored CaseProof missing-information resolution association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_MISSING_INFORMATION_RESOLUTION_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofMissingInformationResolutionAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof production-hold choice count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_production_hold_choices;"],
    captureKey: "restoredCaseProofProductionHoldChoiceCount"
  });
  commands.push({
    label: "Verify restored CaseProof production-hold choice association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_PRODUCTION_HOLD_CHOICE_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofProductionHoldChoiceAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic trial handoff rehearsal count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_handoff_rehearsals;"],
    captureKey: "restoredCaseProofSyntheticTrialHandoffRehearsalCount"
  });
  commands.push({
    label: "Verify restored CaseProof handoff rehearsal association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_HANDOFF_REHEARSAL_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofHandoffRehearsalAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic trial handoff rehearsal event count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_handoff_rehearsal_events;"],
    captureKey: "restoredCaseProofSyntheticTrialHandoffRehearsalEventCount"
  });
  commands.push({
    label: "Verify restored CaseProof handoff rehearsal event association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_HANDOFF_REHEARSAL_EVENT_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofHandoffRehearsalEventAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic case summary count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_case_summaries;"],
    captureKey: "restoredCaseProofSyntheticCaseSummaryCount"
  });
  commands.push({
    label: "Verify restored CaseProof case-summary association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_CASE_SUMMARY_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofCaseSummaryAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic trial report-back count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_report_back;"],
    captureKey: "restoredCaseProofSyntheticTrialReportBackCount"
  });
  commands.push({
    label: "Verify restored CaseProof report-back association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_REPORT_BACK_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofReportBackAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic trial evaluation receipt count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_evaluation_receipts;"],
    captureKey: "restoredCaseProofSyntheticTrialEvaluationReceiptCount"
  });
  commands.push({
    label: "Verify restored CaseProof evaluation receipt association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_EVALUATION_RECEIPT_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofEvaluationReceiptAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic trial observation count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_observations;"],
    captureKey: "restoredCaseProofSyntheticTrialObservationCount"
  });
  commands.push({
    label: "Verify restored CaseProof observation association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_OBSERVATION_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofObservationAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof facilitated synthetic vision observation count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_vision_facilitated_observations;"],
    captureKey: "restoredCaseProofFacilitatedVisionObservationCount"
  });
  commands.push({
    label: "Verify restored CaseProof facilitated synthetic vision observation association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_FACILITATED_OBSERVATION_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofFacilitatedVisionObservationAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic trial follow-up retest count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_follow_up_retests;"],
    captureKey: "restoredCaseProofSyntheticTrialFollowUpRetestCount"
  });
  commands.push({
    label: "Verify restored CaseProof follow-up retest association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_FOLLOW_UP_RETEST_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofFollowUpRetestAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored CaseProof synthetic trial invitation count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM caseproof_synthetic_trial_invitations;"],
    captureKey: "restoredCaseProofSyntheticTrialInvitationCount"
  });
  commands.push({
    label: "Verify restored CaseProof invitation association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", CASEPROOF_INVITATION_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredCaseProofInvitationAssociationFingerprint"
  });
  commands.push({
    label: "Verify restored audit event count",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT count(*) FROM audit_events;"],
    captureKey: "restoredAuditEventCount"
  });
  commands.push({
    label: "Verify restored audit action summary",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT COALESCE(string_agg(action || ':' || action_count, ',' ORDER BY action), 'none:0') FROM (SELECT action, count(*)::text AS action_count FROM audit_events GROUP BY action) AS audit_action_counts;"],
    captureKey: "restoredAuditActionSummary"
  });
  commands.push({
    label: "Verify restored audit association fingerprint",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", AUDIT_ASSOCIATION_FINGERPRINT_SQL],
    captureKey: "restoredAuditAssociationFingerprint"
  });
  const restoredContent = clinicCaptures("restored", restoreUrlPlaceholder);
  commands.push(...restoredContent);
  commands.push({
    label: "Rebaseline restored feed",
    command: "rebaselineSyncFeedAfterRestore",
    args: ["--confirm-writes-paused"],
    captureKey: "rebaselineReceipt",
    drillStep: "rebaseline"
  });
  commands.push(...restoredContent.filter(({ captureKey }) => captureKey.endsWith("Fingerprint")).map((capture) => ({
    ...capture,
    label: "Recheck " + capture.captureKey + " after rebaseline"
  })));
  commands.push({
    label: "Verify restored case and doctor-contact API feeds",
    captureKey: "feedVerification",
    drillStep: "verify",
    args: []
  });

  return {
    ...validation,
    backupFile,
    adminUrl,
    commands,
    cleanup: {
      label: "Drop scratch database created by this run",
      command: "psql",
      args: [adminUrlPlaceholder, "-v", "ON_ERROR_STOP=1", "-c", `DROP DATABASE ${quoteSqlIdentifier(restoreDatabaseName)};`]
    }
  };
}

function toolExists(command) {
  const result = spawnSync(command, ["--version"], { encoding: "utf8" });
  return result.status === 0;
}

function captureStdout(stdout) {
  const values = String(stdout ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return values.at(-1) ?? "";
}

function runCommand(command, env, cwd) {
  const npmCli = command.command === "npm" && process.platform === "win32"
    ? process.env.npm_execpath || join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js")
    : undefined;
  const args = command.args.map((arg) => {
    if (arg === "$DATABASE_URL") return env.DATABASE_URL;
    if (arg === "$RESTORE_DATABASE_URL") return env.RESTORE_DATABASE_URL;
    if (arg === "$RESTORE_ADMIN_DATABASE_URL") return env.RESTORE_ADMIN_DATABASE_URL;
    return arg;
  });
  if (command.command === "psql") args.unshift("-X", "-v", "ON_ERROR_STOP=1");
  const childEnv = { ...process.env, ...env, PGCONNECT_TIMEOUT: "5" };
  delete childEnv.PGHOSTADDR;
  delete childEnv.PGSERVICE;
  const result = spawnSync(npmCli ? process.execPath : command.command, npmCli ? [npmCli, ...args] : args, {
    cwd,
    timeout: 300_000,
    env: childEnv,
    encoding: "utf8",
    stdio: "pipe"
  });

  return {
    status: result.status ?? 1,
    stdout: result.stdout,
    stderr: result.stderr
  };
}

export function buildRunEnv(env, plan) {
  return {
    ...env,
    DATABASE_URL: plan.source.raw,
    RESTORE_DATABASE_URL: plan.restore.raw,
    RESTORE_ADMIN_DATABASE_URL: plan.admin.raw
  };
}

export function validateRestoreVerification(captures) {
  const sourceCaseCount = trim(captures.sourceCaseCount);
  const restoredCaseCount = trim(captures.restoredCaseCount);
  const sourceLabWorkLogCount = trim(captures.sourceLabWorkLogCount);
  const restoredLabWorkLogCount = trim(captures.restoredLabWorkLogCount);
  const sourceCaseProofAccountCount = trim(captures.sourceCaseProofAccountCount);
  const restoredCaseProofAccountCount = trim(captures.restoredCaseProofAccountCount);
  const sourceCaseProofMembershipCount = trim(captures.sourceCaseProofMembershipCount);
  const restoredCaseProofMembershipCount = trim(captures.restoredCaseProofMembershipCount);
  const sourceCaseProofMembershipAssociationFingerprint = trim(captures.sourceCaseProofMembershipAssociationFingerprint);
  const restoredCaseProofMembershipAssociationFingerprint = trim(captures.restoredCaseProofMembershipAssociationFingerprint);
  const sourceCaseProofLabDirectoryCount = trim(captures.sourceCaseProofLabDirectoryCount);
  const restoredCaseProofLabDirectoryCount = trim(captures.restoredCaseProofLabDirectoryCount);
  const sourceCaseProofExternalExchangeDraftCount = trim(captures.sourceCaseProofExternalExchangeDraftCount);
  const restoredCaseProofExternalExchangeDraftCount = trim(captures.restoredCaseProofExternalExchangeDraftCount);
  const sourceCaseProofSyntheticTrialOnboardingProgressCount = trim(captures.sourceCaseProofSyntheticTrialOnboardingProgressCount);
  const restoredCaseProofSyntheticTrialOnboardingProgressCount = trim(captures.restoredCaseProofSyntheticTrialOnboardingProgressCount);
  const sourceCaseProofOnboardingAssociationFingerprint = trim(captures.sourceCaseProofOnboardingAssociationFingerprint);
  const restoredCaseProofOnboardingAssociationFingerprint = trim(captures.restoredCaseProofOnboardingAssociationFingerprint);
  const sourceCaseProofSyntheticTrialReviewProgressCount = trim(captures.sourceCaseProofSyntheticTrialReviewProgressCount);
  const restoredCaseProofSyntheticTrialReviewProgressCount = trim(captures.restoredCaseProofSyntheticTrialReviewProgressCount);
  const sourceCaseProofReviewProgressAssociationFingerprint = trim(captures.sourceCaseProofReviewProgressAssociationFingerprint);
  const restoredCaseProofReviewProgressAssociationFingerprint = trim(captures.restoredCaseProofReviewProgressAssociationFingerprint);
  const sourceCaseProofMissingInformationResolutionCount = trim(captures.sourceCaseProofMissingInformationResolutionCount);
  const restoredCaseProofMissingInformationResolutionCount = trim(captures.restoredCaseProofMissingInformationResolutionCount);
  const sourceCaseProofMissingInformationResolutionAssociationFingerprint = trim(captures.sourceCaseProofMissingInformationResolutionAssociationFingerprint);
  const restoredCaseProofMissingInformationResolutionAssociationFingerprint = trim(captures.restoredCaseProofMissingInformationResolutionAssociationFingerprint);
  const sourceCaseProofProductionHoldChoiceCount = trim(captures.sourceCaseProofProductionHoldChoiceCount);
  const restoredCaseProofProductionHoldChoiceCount = trim(captures.restoredCaseProofProductionHoldChoiceCount);
  const sourceCaseProofProductionHoldChoiceAssociationFingerprint = trim(captures.sourceCaseProofProductionHoldChoiceAssociationFingerprint);
  const restoredCaseProofProductionHoldChoiceAssociationFingerprint = trim(captures.restoredCaseProofProductionHoldChoiceAssociationFingerprint);
  const sourceCaseProofSyntheticTrialHandoffRehearsalCount = trim(captures.sourceCaseProofSyntheticTrialHandoffRehearsalCount);
  const restoredCaseProofSyntheticTrialHandoffRehearsalCount = trim(captures.restoredCaseProofSyntheticTrialHandoffRehearsalCount);
  const sourceCaseProofHandoffRehearsalAssociationFingerprint = trim(captures.sourceCaseProofHandoffRehearsalAssociationFingerprint);
  const restoredCaseProofHandoffRehearsalAssociationFingerprint = trim(captures.restoredCaseProofHandoffRehearsalAssociationFingerprint);
  const sourceCaseProofSyntheticTrialHandoffRehearsalEventCount = trim(captures.sourceCaseProofSyntheticTrialHandoffRehearsalEventCount);
  const restoredCaseProofSyntheticTrialHandoffRehearsalEventCount = trim(captures.restoredCaseProofSyntheticTrialHandoffRehearsalEventCount);
  const sourceCaseProofHandoffRehearsalEventAssociationFingerprint = trim(captures.sourceCaseProofHandoffRehearsalEventAssociationFingerprint);
  const restoredCaseProofHandoffRehearsalEventAssociationFingerprint = trim(captures.restoredCaseProofHandoffRehearsalEventAssociationFingerprint);
  const sourceCaseProofSyntheticCaseSummaryCount = trim(captures.sourceCaseProofSyntheticCaseSummaryCount);
  const restoredCaseProofSyntheticCaseSummaryCount = trim(captures.restoredCaseProofSyntheticCaseSummaryCount);
  const sourceCaseProofCaseSummaryAssociationFingerprint = trim(captures.sourceCaseProofCaseSummaryAssociationFingerprint);
  const restoredCaseProofCaseSummaryAssociationFingerprint = trim(captures.restoredCaseProofCaseSummaryAssociationFingerprint);
  const sourceCaseProofSyntheticTrialReportBackCount = trim(captures.sourceCaseProofSyntheticTrialReportBackCount);
  const restoredCaseProofSyntheticTrialReportBackCount = trim(captures.restoredCaseProofSyntheticTrialReportBackCount);
  const sourceCaseProofReportBackAssociationFingerprint = trim(captures.sourceCaseProofReportBackAssociationFingerprint);
  const restoredCaseProofReportBackAssociationFingerprint = trim(captures.restoredCaseProofReportBackAssociationFingerprint);
  const sourceCaseProofSyntheticTrialEvaluationReceiptCount = trim(captures.sourceCaseProofSyntheticTrialEvaluationReceiptCount);
  const restoredCaseProofSyntheticTrialEvaluationReceiptCount = trim(captures.restoredCaseProofSyntheticTrialEvaluationReceiptCount);
  const sourceCaseProofEvaluationReceiptAssociationFingerprint = trim(captures.sourceCaseProofEvaluationReceiptAssociationFingerprint);
  const restoredCaseProofEvaluationReceiptAssociationFingerprint = trim(captures.restoredCaseProofEvaluationReceiptAssociationFingerprint);
  const sourceCaseProofSyntheticTrialObservationCount = trim(captures.sourceCaseProofSyntheticTrialObservationCount);
  const restoredCaseProofSyntheticTrialObservationCount = trim(captures.restoredCaseProofSyntheticTrialObservationCount);
  const sourceCaseProofObservationAssociationFingerprint = trim(captures.sourceCaseProofObservationAssociationFingerprint);
  const restoredCaseProofObservationAssociationFingerprint = trim(captures.restoredCaseProofObservationAssociationFingerprint);
  const sourceCaseProofFacilitatedVisionObservationCount = trim(captures.sourceCaseProofFacilitatedVisionObservationCount);
  const restoredCaseProofFacilitatedVisionObservationCount = trim(captures.restoredCaseProofFacilitatedVisionObservationCount);
  const sourceCaseProofFacilitatedVisionObservationAssociationFingerprint = trim(captures.sourceCaseProofFacilitatedVisionObservationAssociationFingerprint);
  const restoredCaseProofFacilitatedVisionObservationAssociationFingerprint = trim(captures.restoredCaseProofFacilitatedVisionObservationAssociationFingerprint);
  const sourceCaseProofSyntheticTrialFollowUpRetestCount = trim(captures.sourceCaseProofSyntheticTrialFollowUpRetestCount);
  const restoredCaseProofSyntheticTrialFollowUpRetestCount = trim(captures.restoredCaseProofSyntheticTrialFollowUpRetestCount);
  const sourceCaseProofFollowUpRetestAssociationFingerprint = trim(captures.sourceCaseProofFollowUpRetestAssociationFingerprint);
  const restoredCaseProofFollowUpRetestAssociationFingerprint = trim(captures.restoredCaseProofFollowUpRetestAssociationFingerprint);
  const sourceCaseProofSyntheticTrialInvitationCount = trim(captures.sourceCaseProofSyntheticTrialInvitationCount);
  const restoredCaseProofSyntheticTrialInvitationCount = trim(captures.restoredCaseProofSyntheticTrialInvitationCount);
  const sourceCaseProofInvitationAssociationFingerprint = trim(captures.sourceCaseProofInvitationAssociationFingerprint);
  const restoredCaseProofInvitationAssociationFingerprint = trim(captures.restoredCaseProofInvitationAssociationFingerprint);
  const sourceAuditEventCount = trim(captures.sourceAuditEventCount);
  const restoredAuditEventCount = trim(captures.restoredAuditEventCount);
  const sourceAuditActionSummary = trim(captures.sourceAuditActionSummary);
  const restoredAuditActionSummary = trim(captures.restoredAuditActionSummary);
  const sourceAuditAssociationFingerprint = trim(captures.sourceAuditAssociationFingerprint);
  const restoredAuditAssociationFingerprint = trim(captures.restoredAuditAssociationFingerprint);
  const failures = [];

  if (!sourceCaseCount) {
    failures.push("Source case count was empty.");
  }
  if (!restoredCaseCount) {
    failures.push("Restored case count was empty.");
  }
  if (!sourceLabWorkLogCount) {
    failures.push("Source lab work log count was empty.");
  }
  if (!restoredLabWorkLogCount) {
    failures.push("Restored lab work log count was empty.");
  }
  if (!sourceCaseProofAccountCount) {
    failures.push("Source CaseProof account count was empty.");
  }
  if (!restoredCaseProofAccountCount) {
    failures.push("Restored CaseProof account count was empty.");
  }
  if (!sourceCaseProofMembershipCount) {
    failures.push("Source CaseProof membership count was empty.");
  }
  if (!restoredCaseProofMembershipCount) {
    failures.push("Restored CaseProof membership count was empty.");
  }
  if (!sourceCaseProofMembershipAssociationFingerprint) {
    failures.push("Source CaseProof membership association fingerprint was empty.");
  }
  if (!restoredCaseProofMembershipAssociationFingerprint) {
    failures.push("Restored CaseProof membership association fingerprint was empty.");
  }
  if (!sourceCaseProofLabDirectoryCount) {
    failures.push("Source CaseProof lab directory count was empty.");
  }
  if (!restoredCaseProofLabDirectoryCount) {
    failures.push("Restored CaseProof lab directory count was empty.");
  }
  if (!sourceCaseProofExternalExchangeDraftCount) {
    failures.push("Source CaseProof external exchange draft count was empty.");
  }
  if (!restoredCaseProofExternalExchangeDraftCount) {
    failures.push("Restored CaseProof external exchange draft count was empty.");
  }
  if (!sourceCaseProofSyntheticTrialOnboardingProgressCount) {
    failures.push("Source CaseProof synthetic trial onboarding progress count was empty.");
  }
  if (!restoredCaseProofSyntheticTrialOnboardingProgressCount) {
    failures.push("Restored CaseProof synthetic trial onboarding progress count was empty.");
  }
  if (!sourceCaseProofOnboardingAssociationFingerprint) {
    failures.push("Source CaseProof onboarding association fingerprint was empty.");
  }
  if (!restoredCaseProofOnboardingAssociationFingerprint) {
    failures.push("Restored CaseProof onboarding association fingerprint was empty.");
  }
  if (!sourceCaseProofSyntheticTrialReviewProgressCount) {
    failures.push("Source CaseProof synthetic trial review progress count was empty.");
  }
  if (!restoredCaseProofSyntheticTrialReviewProgressCount) {
    failures.push("Restored CaseProof synthetic trial review progress count was empty.");
  }
  if (!sourceCaseProofReviewProgressAssociationFingerprint) {
    failures.push("Source CaseProof review progress association fingerprint was empty.");
  }
  if (!restoredCaseProofReviewProgressAssociationFingerprint) {
    failures.push("Restored CaseProof review progress association fingerprint was empty.");
  }
  if (!sourceCaseProofMissingInformationResolutionCount) {
    failures.push("Source CaseProof missing-information resolution count was empty.");
  }
  if (!restoredCaseProofMissingInformationResolutionCount) {
    failures.push("Restored CaseProof missing-information resolution count was empty.");
  }
  if (!sourceCaseProofMissingInformationResolutionAssociationFingerprint) {
    failures.push("Source CaseProof missing-information resolution association fingerprint was empty.");
  }
  if (!restoredCaseProofMissingInformationResolutionAssociationFingerprint) {
    failures.push("Restored CaseProof missing-information resolution association fingerprint was empty.");
  }
  if (!sourceCaseProofProductionHoldChoiceCount) {
    failures.push("Source CaseProof production-hold choice count was empty.");
  }
  if (!restoredCaseProofProductionHoldChoiceCount) {
    failures.push("Restored CaseProof production-hold choice count was empty.");
  }
  if (!sourceCaseProofProductionHoldChoiceAssociationFingerprint) {
    failures.push("Source CaseProof production-hold choice association fingerprint was empty.");
  }
  if (!restoredCaseProofProductionHoldChoiceAssociationFingerprint) {
    failures.push("Restored CaseProof production-hold choice association fingerprint was empty.");
  }
  if (!sourceCaseProofSyntheticTrialHandoffRehearsalCount) {
    failures.push("Source CaseProof synthetic trial handoff rehearsal count was empty.");
  }
  if (!restoredCaseProofSyntheticTrialHandoffRehearsalCount) {
    failures.push("Restored CaseProof synthetic trial handoff rehearsal count was empty.");
  }
  if (!sourceCaseProofHandoffRehearsalAssociationFingerprint) {
    failures.push("Source CaseProof handoff rehearsal association fingerprint was empty.");
  }
  if (!restoredCaseProofHandoffRehearsalAssociationFingerprint) {
    failures.push("Restored CaseProof handoff rehearsal association fingerprint was empty.");
  }
  if (!sourceCaseProofSyntheticTrialHandoffRehearsalEventCount) {
    failures.push("Source CaseProof synthetic trial handoff rehearsal event count was empty.");
  }
  if (!restoredCaseProofSyntheticTrialHandoffRehearsalEventCount) {
    failures.push("Restored CaseProof synthetic trial handoff rehearsal event count was empty.");
  }
  if (!sourceCaseProofHandoffRehearsalEventAssociationFingerprint) {
    failures.push("Source CaseProof handoff rehearsal event association fingerprint was empty.");
  }
  if (!restoredCaseProofHandoffRehearsalEventAssociationFingerprint) {
    failures.push("Restored CaseProof handoff rehearsal event association fingerprint was empty.");
  }
  if (!sourceCaseProofSyntheticCaseSummaryCount) {
    failures.push("Source CaseProof synthetic case summary count was empty.");
  }
  if (!restoredCaseProofSyntheticCaseSummaryCount) {
    failures.push("Restored CaseProof synthetic case summary count was empty.");
  }
  if (!sourceCaseProofCaseSummaryAssociationFingerprint) {
    failures.push("Source CaseProof case-summary association fingerprint was empty.");
  }
  if (!restoredCaseProofCaseSummaryAssociationFingerprint) {
    failures.push("Restored CaseProof case-summary association fingerprint was empty.");
  }
  if (!sourceCaseProofSyntheticTrialReportBackCount) {
    failures.push("Source CaseProof synthetic trial report-back count was empty.");
  }
  if (!restoredCaseProofSyntheticTrialReportBackCount) {
    failures.push("Restored CaseProof synthetic trial report-back count was empty.");
  }
  if (!sourceCaseProofReportBackAssociationFingerprint) {
    failures.push("Source CaseProof report-back association fingerprint was empty.");
  }
  if (!restoredCaseProofReportBackAssociationFingerprint) {
    failures.push("Restored CaseProof report-back association fingerprint was empty.");
  }
  if (!sourceCaseProofSyntheticTrialEvaluationReceiptCount) {
    failures.push("Source CaseProof synthetic trial evaluation receipt count was empty.");
  }
  if (!restoredCaseProofSyntheticTrialEvaluationReceiptCount) {
    failures.push("Restored CaseProof synthetic trial evaluation receipt count was empty.");
  }
  if (!sourceCaseProofEvaluationReceiptAssociationFingerprint) {
    failures.push("Source CaseProof evaluation receipt association fingerprint was empty.");
  }
  if (!restoredCaseProofEvaluationReceiptAssociationFingerprint) {
    failures.push("Restored CaseProof evaluation receipt association fingerprint was empty.");
  }
  if (!sourceCaseProofSyntheticTrialObservationCount) {
    failures.push("Source CaseProof synthetic trial observation count was empty.");
  }
  if (!restoredCaseProofSyntheticTrialObservationCount) {
    failures.push("Restored CaseProof synthetic trial observation count was empty.");
  }
  if (!sourceCaseProofObservationAssociationFingerprint) {
    failures.push("Source CaseProof observation association fingerprint was empty.");
  }
  if (!restoredCaseProofObservationAssociationFingerprint) {
    failures.push("Restored CaseProof observation association fingerprint was empty.");
  }
  if (!sourceCaseProofSyntheticTrialFollowUpRetestCount) {
    failures.push("Source CaseProof synthetic trial follow-up retest count was empty.");
  }
  if (!restoredCaseProofSyntheticTrialFollowUpRetestCount) {
    failures.push("Restored CaseProof synthetic trial follow-up retest count was empty.");
  }
  if (!sourceCaseProofFollowUpRetestAssociationFingerprint) {
    failures.push("Source CaseProof follow-up retest association fingerprint was empty.");
  }
  if (!restoredCaseProofFollowUpRetestAssociationFingerprint) {
    failures.push("Restored CaseProof follow-up retest association fingerprint was empty.");
  }
  if (!sourceCaseProofSyntheticTrialInvitationCount) {
    failures.push("Source CaseProof synthetic trial invitation count was empty.");
  }
  if (!restoredCaseProofSyntheticTrialInvitationCount) {
    failures.push("Restored CaseProof synthetic trial invitation count was empty.");
  }
  if (!sourceCaseProofInvitationAssociationFingerprint) {
    failures.push("Source CaseProof invitation association fingerprint was empty.");
  }
  if (!restoredCaseProofInvitationAssociationFingerprint) {
    failures.push("Restored CaseProof invitation association fingerprint was empty.");
  }
  if (!sourceAuditEventCount) {
    failures.push("Source audit event count was empty.");
  }
  if (!restoredAuditEventCount) {
    failures.push("Restored audit event count was empty.");
  }
  if (!sourceAuditActionSummary) {
    failures.push("Source audit action summary was empty.");
  }
  if (!restoredAuditActionSummary) {
    failures.push("Restored audit action summary was empty.");
  }
  if (!sourceAuditAssociationFingerprint) {
    failures.push("Source audit association fingerprint was empty.");
  }
  if (!restoredAuditAssociationFingerprint) {
    failures.push("Restored audit association fingerprint was empty.");
  }
  if (sourceCaseCount && !/^\d+$/.test(sourceCaseCount)) {
    failures.push("Source case count was not numeric.");
  }
  if (restoredCaseCount && !/^\d+$/.test(restoredCaseCount)) {
    failures.push("Restored case count was not numeric.");
  }
  if (sourceLabWorkLogCount && !/^\d+$/.test(sourceLabWorkLogCount)) {
    failures.push("Source lab work log count was not numeric.");
  }
  if (restoredLabWorkLogCount && !/^\d+$/.test(restoredLabWorkLogCount)) {
    failures.push("Restored lab work log count was not numeric.");
  }
  if (sourceCaseProofAccountCount && !/^\d+$/.test(sourceCaseProofAccountCount)) {
    failures.push("Source CaseProof account count was not numeric.");
  }
  if (restoredCaseProofAccountCount && !/^\d+$/.test(restoredCaseProofAccountCount)) {
    failures.push("Restored CaseProof account count was not numeric.");
  }
  if (sourceCaseProofMembershipCount && !/^\d+$/.test(sourceCaseProofMembershipCount)) {
    failures.push("Source CaseProof membership count was not numeric.");
  }
  if (restoredCaseProofMembershipCount && !/^\d+$/.test(restoredCaseProofMembershipCount)) {
    failures.push("Restored CaseProof membership count was not numeric.");
  }
  if (sourceCaseProofMembershipAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofMembershipAssociationFingerprint)) {
    failures.push("Source CaseProof membership association fingerprint was invalid.");
  }
  if (restoredCaseProofMembershipAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofMembershipAssociationFingerprint)) {
    failures.push("Restored CaseProof membership association fingerprint was invalid.");
  }
  if (sourceCaseProofLabDirectoryCount && !/^\d+$/.test(sourceCaseProofLabDirectoryCount)) {
    failures.push("Source CaseProof lab directory count was not numeric.");
  }
  if (restoredCaseProofLabDirectoryCount && !/^\d+$/.test(restoredCaseProofLabDirectoryCount)) {
    failures.push("Restored CaseProof lab directory count was not numeric.");
  }
  if (sourceCaseProofExternalExchangeDraftCount && !/^\d+$/.test(sourceCaseProofExternalExchangeDraftCount)) {
    failures.push("Source CaseProof external exchange draft count was not numeric.");
  }
  if (restoredCaseProofExternalExchangeDraftCount && !/^\d+$/.test(restoredCaseProofExternalExchangeDraftCount)) {
    failures.push("Restored CaseProof external exchange draft count was not numeric.");
  }
  if (sourceCaseProofSyntheticTrialOnboardingProgressCount && !/^\d+$/.test(sourceCaseProofSyntheticTrialOnboardingProgressCount)) {
    failures.push("Source CaseProof synthetic trial onboarding progress count was not numeric.");
  }
  if (restoredCaseProofSyntheticTrialOnboardingProgressCount && !/^\d+$/.test(restoredCaseProofSyntheticTrialOnboardingProgressCount)) {
    failures.push("Restored CaseProof synthetic trial onboarding progress count was not numeric.");
  }
  if (sourceCaseProofSyntheticTrialReviewProgressCount && !/^\d+$/.test(sourceCaseProofSyntheticTrialReviewProgressCount)) {
    failures.push("Source CaseProof synthetic trial review progress count was not numeric.");
  }
  if (restoredCaseProofSyntheticTrialReviewProgressCount && !/^\d+$/.test(restoredCaseProofSyntheticTrialReviewProgressCount)) {
    failures.push("Restored CaseProof synthetic trial review progress count was not numeric.");
  }
  if (sourceCaseProofOnboardingAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofOnboardingAssociationFingerprint)) {
    failures.push("Source CaseProof onboarding association fingerprint was invalid.");
  }
  if (restoredCaseProofOnboardingAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofOnboardingAssociationFingerprint)) {
    failures.push("Restored CaseProof onboarding association fingerprint was invalid.");
  }
  if (sourceCaseProofReviewProgressAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofReviewProgressAssociationFingerprint)) {
    failures.push("Source CaseProof review progress association fingerprint was invalid.");
  }
  if (restoredCaseProofReviewProgressAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofReviewProgressAssociationFingerprint)) {
    failures.push("Restored CaseProof review progress association fingerprint was invalid.");
  }
  if (sourceCaseProofMissingInformationResolutionCount && !/^\d+$/.test(sourceCaseProofMissingInformationResolutionCount)) {
    failures.push("Source CaseProof missing-information resolution count was not numeric.");
  }
  if (restoredCaseProofMissingInformationResolutionCount && !/^\d+$/.test(restoredCaseProofMissingInformationResolutionCount)) {
    failures.push("Restored CaseProof missing-information resolution count was not numeric.");
  }
  if (sourceCaseProofMissingInformationResolutionAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofMissingInformationResolutionAssociationFingerprint)) {
    failures.push("Source CaseProof missing-information resolution association fingerprint was invalid.");
  }
  if (restoredCaseProofMissingInformationResolutionAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofMissingInformationResolutionAssociationFingerprint)) {
    failures.push("Restored CaseProof missing-information resolution association fingerprint was invalid.");
  }
  if (sourceCaseProofProductionHoldChoiceCount && !/^\d+$/.test(sourceCaseProofProductionHoldChoiceCount)) {
    failures.push("Source CaseProof production-hold choice count was not numeric.");
  }
  if (restoredCaseProofProductionHoldChoiceCount && !/^\d+$/.test(restoredCaseProofProductionHoldChoiceCount)) {
    failures.push("Restored CaseProof production-hold choice count was not numeric.");
  }
  if (sourceCaseProofProductionHoldChoiceAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofProductionHoldChoiceAssociationFingerprint)) {
    failures.push("Source CaseProof production-hold choice association fingerprint was invalid.");
  }
  if (restoredCaseProofProductionHoldChoiceAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofProductionHoldChoiceAssociationFingerprint)) {
    failures.push("Restored CaseProof production-hold choice association fingerprint was invalid.");
  }
  if (sourceCaseProofSyntheticTrialHandoffRehearsalCount && !/^\d+$/.test(sourceCaseProofSyntheticTrialHandoffRehearsalCount)) {
    failures.push("Source CaseProof synthetic trial handoff rehearsal count was not numeric.");
  }
  if (restoredCaseProofSyntheticTrialHandoffRehearsalCount && !/^\d+$/.test(restoredCaseProofSyntheticTrialHandoffRehearsalCount)) {
    failures.push("Restored CaseProof synthetic trial handoff rehearsal count was not numeric.");
  }
  if (sourceCaseProofHandoffRehearsalAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofHandoffRehearsalAssociationFingerprint)) {
    failures.push("Source CaseProof handoff rehearsal association fingerprint was invalid.");
  }
  if (restoredCaseProofHandoffRehearsalAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofHandoffRehearsalAssociationFingerprint)) {
    failures.push("Restored CaseProof handoff rehearsal association fingerprint was invalid.");
  }
  if (sourceCaseProofSyntheticTrialHandoffRehearsalEventCount && !/^\d+$/.test(sourceCaseProofSyntheticTrialHandoffRehearsalEventCount)) {
    failures.push("Source CaseProof synthetic trial handoff rehearsal event count was not numeric.");
  }
  if (restoredCaseProofSyntheticTrialHandoffRehearsalEventCount && !/^\d+$/.test(restoredCaseProofSyntheticTrialHandoffRehearsalEventCount)) {
    failures.push("Restored CaseProof synthetic trial handoff rehearsal event count was not numeric.");
  }
  if (sourceCaseProofHandoffRehearsalEventAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofHandoffRehearsalEventAssociationFingerprint)) {
    failures.push("Source CaseProof handoff rehearsal event association fingerprint was invalid.");
  }
  if (restoredCaseProofHandoffRehearsalEventAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofHandoffRehearsalEventAssociationFingerprint)) {
    failures.push("Restored CaseProof handoff rehearsal event association fingerprint was invalid.");
  }
  if (sourceCaseProofSyntheticCaseSummaryCount && !/^\d+$/.test(sourceCaseProofSyntheticCaseSummaryCount)) {
    failures.push("Source CaseProof synthetic case summary count was not numeric.");
  }
  if (restoredCaseProofSyntheticCaseSummaryCount && !/^\d+$/.test(restoredCaseProofSyntheticCaseSummaryCount)) {
    failures.push("Restored CaseProof synthetic case summary count was not numeric.");
  }
  if (sourceCaseProofSyntheticTrialReportBackCount && !/^\d+$/.test(sourceCaseProofSyntheticTrialReportBackCount)) {
    failures.push("Source CaseProof synthetic trial report-back count was not numeric.");
  }
  if (restoredCaseProofSyntheticTrialReportBackCount && !/^\d+$/.test(restoredCaseProofSyntheticTrialReportBackCount)) {
    failures.push("Restored CaseProof synthetic trial report-back count was not numeric.");
  }
  if (sourceCaseProofCaseSummaryAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofCaseSummaryAssociationFingerprint)) {
    failures.push("Source CaseProof case-summary association fingerprint was invalid.");
  }
  if (restoredCaseProofCaseSummaryAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofCaseSummaryAssociationFingerprint)) {
    failures.push("Restored CaseProof case-summary association fingerprint was invalid.");
  }
  if (sourceCaseProofReportBackAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofReportBackAssociationFingerprint)) {
    failures.push("Source CaseProof report-back association fingerprint was invalid.");
  }
  if (restoredCaseProofReportBackAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofReportBackAssociationFingerprint)) {
    failures.push("Restored CaseProof report-back association fingerprint was invalid.");
  }
  if (sourceCaseProofSyntheticTrialEvaluationReceiptCount && !/^\d+$/.test(sourceCaseProofSyntheticTrialEvaluationReceiptCount)) {
    failures.push("Source CaseProof synthetic trial evaluation receipt count was not numeric.");
  }
  if (restoredCaseProofSyntheticTrialEvaluationReceiptCount && !/^\d+$/.test(restoredCaseProofSyntheticTrialEvaluationReceiptCount)) {
    failures.push("Restored CaseProof synthetic trial evaluation receipt count was not numeric.");
  }
  if (sourceCaseProofEvaluationReceiptAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofEvaluationReceiptAssociationFingerprint)) {
    failures.push("Source CaseProof evaluation receipt association fingerprint was invalid.");
  }
  if (restoredCaseProofEvaluationReceiptAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofEvaluationReceiptAssociationFingerprint)) {
    failures.push("Restored CaseProof evaluation receipt association fingerprint was invalid.");
  }
  if (sourceCaseProofSyntheticTrialObservationCount && !/^\d+$/.test(sourceCaseProofSyntheticTrialObservationCount)) {
    failures.push("Source CaseProof synthetic trial observation count was not numeric.");
  }
  if (restoredCaseProofSyntheticTrialObservationCount && !/^\d+$/.test(restoredCaseProofSyntheticTrialObservationCount)) {
    failures.push("Restored CaseProof synthetic trial observation count was not numeric.");
  }
  if (sourceCaseProofObservationAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofObservationAssociationFingerprint)) {
    failures.push("Source CaseProof observation association fingerprint was invalid.");
  }
  if (restoredCaseProofObservationAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofObservationAssociationFingerprint)) {
    failures.push("Restored CaseProof observation association fingerprint was invalid.");
  }
  if (sourceCaseProofSyntheticTrialFollowUpRetestCount && !/^\d+$/.test(sourceCaseProofSyntheticTrialFollowUpRetestCount)) {
    failures.push("Source CaseProof synthetic trial follow-up retest count was not numeric.");
  }
  if (restoredCaseProofSyntheticTrialFollowUpRetestCount && !/^\d+$/.test(restoredCaseProofSyntheticTrialFollowUpRetestCount)) {
    failures.push("Restored CaseProof synthetic trial follow-up retest count was not numeric.");
  }
  if (sourceCaseProofFollowUpRetestAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofFollowUpRetestAssociationFingerprint)) {
    failures.push("Source CaseProof follow-up retest association fingerprint was invalid.");
  }
  if (restoredCaseProofFollowUpRetestAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofFollowUpRetestAssociationFingerprint)) {
    failures.push("Restored CaseProof follow-up retest association fingerprint was invalid.");
  }
  if (sourceCaseProofSyntheticTrialInvitationCount && !/^\d+$/.test(sourceCaseProofSyntheticTrialInvitationCount)) {
    failures.push("Source CaseProof synthetic trial invitation count was not numeric.");
  }
  if (restoredCaseProofSyntheticTrialInvitationCount && !/^\d+$/.test(restoredCaseProofSyntheticTrialInvitationCount)) {
    failures.push("Restored CaseProof synthetic trial invitation count was not numeric.");
  }
  if (sourceCaseProofInvitationAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofInvitationAssociationFingerprint)) {
    failures.push("Source CaseProof invitation association fingerprint was invalid.");
  }
  if (restoredCaseProofInvitationAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofInvitationAssociationFingerprint)) {
    failures.push("Restored CaseProof invitation association fingerprint was invalid.");
  }
  if (sourceAuditEventCount && !/^\d+$/.test(sourceAuditEventCount)) {
    failures.push("Source audit event count was not numeric.");
  }
  if (restoredAuditEventCount && !/^\d+$/.test(restoredAuditEventCount)) {
    failures.push("Restored audit event count was not numeric.");
  }
  if (sourceAuditActionSummary && !/^(?:[a-z][a-z0-9_]*:\d+)(?:,[a-z][a-z0-9_]*:\d+)*$|^none:0$/.test(sourceAuditActionSummary)) {
    failures.push("Source audit action summary was not metadata-only aggregate evidence.");
  }
  if (restoredAuditActionSummary && !/^(?:[a-z][a-z0-9_]*:\d+)(?:,[a-z][a-z0-9_]*:\d+)*$|^none:0$/.test(restoredAuditActionSummary)) {
    failures.push("Restored audit action summary was not metadata-only aggregate evidence.");
  }
  if (sourceAuditAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(sourceAuditAssociationFingerprint)) {
    failures.push("Source audit association fingerprint was invalid.");
  }
  if (restoredAuditAssociationFingerprint && !ASSOCIATION_FINGERPRINT_PATTERN.test(restoredAuditAssociationFingerprint)) {
    failures.push("Restored audit association fingerprint was invalid.");
  }
  if (/^\d+$/.test(sourceCaseCount) && /^\d+$/.test(restoredCaseCount) && sourceCaseCount !== restoredCaseCount) {
    failures.push(`Source/restored case counts differ (${sourceCaseCount} vs ${restoredCaseCount}).`);
  }
  if (
    /^\d+$/.test(sourceLabWorkLogCount) &&
    /^\d+$/.test(restoredLabWorkLogCount) &&
    sourceLabWorkLogCount !== restoredLabWorkLogCount
  ) {
    failures.push(`Source/restored lab work log counts differ (${sourceLabWorkLogCount} vs ${restoredLabWorkLogCount}).`);
  }
  if (
    /^\d+$/.test(sourceCaseProofAccountCount) &&
    /^\d+$/.test(restoredCaseProofAccountCount) &&
    sourceCaseProofAccountCount !== restoredCaseProofAccountCount
  ) {
    failures.push(
      `Source/restored CaseProof account counts differ (${sourceCaseProofAccountCount} vs ${restoredCaseProofAccountCount}).`
    );
  }
  if (
    /^\d+$/.test(sourceCaseProofMembershipCount) &&
    /^\d+$/.test(restoredCaseProofMembershipCount) &&
    sourceCaseProofMembershipCount !== restoredCaseProofMembershipCount
  ) {
    failures.push(
      `Source/restored CaseProof membership counts differ (${sourceCaseProofMembershipCount} vs ${restoredCaseProofMembershipCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofMembershipAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofMembershipAssociationFingerprint) &&
    sourceCaseProofMembershipAssociationFingerprint !== restoredCaseProofMembershipAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof membership associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofLabDirectoryCount) &&
    /^\d+$/.test(restoredCaseProofLabDirectoryCount) &&
    sourceCaseProofLabDirectoryCount !== restoredCaseProofLabDirectoryCount
  ) {
    failures.push(
      `Source/restored CaseProof lab directory counts differ (${sourceCaseProofLabDirectoryCount} vs ${restoredCaseProofLabDirectoryCount}).`
    );
  }
  if (
    /^\d+$/.test(sourceCaseProofExternalExchangeDraftCount) &&
    /^\d+$/.test(restoredCaseProofExternalExchangeDraftCount) &&
    sourceCaseProofExternalExchangeDraftCount !== restoredCaseProofExternalExchangeDraftCount
  ) {
    failures.push(
      `Source/restored CaseProof external exchange draft counts differ (${sourceCaseProofExternalExchangeDraftCount} vs ${restoredCaseProofExternalExchangeDraftCount}).`
    );
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticTrialOnboardingProgressCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticTrialOnboardingProgressCount) &&
    sourceCaseProofSyntheticTrialOnboardingProgressCount !== restoredCaseProofSyntheticTrialOnboardingProgressCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic trial onboarding progress counts differ (${sourceCaseProofSyntheticTrialOnboardingProgressCount} vs ${restoredCaseProofSyntheticTrialOnboardingProgressCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofOnboardingAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofOnboardingAssociationFingerprint) &&
    sourceCaseProofOnboardingAssociationFingerprint !== restoredCaseProofOnboardingAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof onboarding associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticTrialReviewProgressCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticTrialReviewProgressCount) &&
    sourceCaseProofSyntheticTrialReviewProgressCount !== restoredCaseProofSyntheticTrialReviewProgressCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic trial review progress counts differ (${sourceCaseProofSyntheticTrialReviewProgressCount} vs ${restoredCaseProofSyntheticTrialReviewProgressCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofReviewProgressAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofReviewProgressAssociationFingerprint) &&
    sourceCaseProofReviewProgressAssociationFingerprint !== restoredCaseProofReviewProgressAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof review progress associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofMissingInformationResolutionCount) &&
    /^\d+$/.test(restoredCaseProofMissingInformationResolutionCount) &&
    sourceCaseProofMissingInformationResolutionCount !== restoredCaseProofMissingInformationResolutionCount
  ) {
    failures.push(
      `Source/restored CaseProof missing-information resolution counts differ (${sourceCaseProofMissingInformationResolutionCount} vs ${restoredCaseProofMissingInformationResolutionCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofMissingInformationResolutionAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofMissingInformationResolutionAssociationFingerprint) &&
    sourceCaseProofMissingInformationResolutionAssociationFingerprint !== restoredCaseProofMissingInformationResolutionAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof missing-information resolution associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofProductionHoldChoiceCount) &&
    /^\d+$/.test(restoredCaseProofProductionHoldChoiceCount) &&
    sourceCaseProofProductionHoldChoiceCount !== restoredCaseProofProductionHoldChoiceCount
  ) {
    failures.push(
      `Source/restored CaseProof production-hold choice counts differ (${sourceCaseProofProductionHoldChoiceCount} vs ${restoredCaseProofProductionHoldChoiceCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofProductionHoldChoiceAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofProductionHoldChoiceAssociationFingerprint) &&
    sourceCaseProofProductionHoldChoiceAssociationFingerprint !== restoredCaseProofProductionHoldChoiceAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof production-hold choice associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticTrialHandoffRehearsalCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticTrialHandoffRehearsalCount) &&
    sourceCaseProofSyntheticTrialHandoffRehearsalCount !== restoredCaseProofSyntheticTrialHandoffRehearsalCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic trial handoff rehearsal counts differ (${sourceCaseProofSyntheticTrialHandoffRehearsalCount} vs ${restoredCaseProofSyntheticTrialHandoffRehearsalCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofHandoffRehearsalAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofHandoffRehearsalAssociationFingerprint) &&
    sourceCaseProofHandoffRehearsalAssociationFingerprint !== restoredCaseProofHandoffRehearsalAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof handoff rehearsal associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticTrialHandoffRehearsalEventCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticTrialHandoffRehearsalEventCount) &&
    sourceCaseProofSyntheticTrialHandoffRehearsalEventCount !== restoredCaseProofSyntheticTrialHandoffRehearsalEventCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic trial handoff rehearsal event counts differ (${sourceCaseProofSyntheticTrialHandoffRehearsalEventCount} vs ${restoredCaseProofSyntheticTrialHandoffRehearsalEventCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofHandoffRehearsalEventAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofHandoffRehearsalEventAssociationFingerprint) &&
    sourceCaseProofHandoffRehearsalEventAssociationFingerprint !== restoredCaseProofHandoffRehearsalEventAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof handoff rehearsal event associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticCaseSummaryCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticCaseSummaryCount) &&
    sourceCaseProofSyntheticCaseSummaryCount !== restoredCaseProofSyntheticCaseSummaryCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic case summary counts differ (${sourceCaseProofSyntheticCaseSummaryCount} vs ${restoredCaseProofSyntheticCaseSummaryCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofCaseSummaryAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofCaseSummaryAssociationFingerprint) &&
    sourceCaseProofCaseSummaryAssociationFingerprint !== restoredCaseProofCaseSummaryAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof case-summary associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticTrialReportBackCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticTrialReportBackCount) &&
    sourceCaseProofSyntheticTrialReportBackCount !== restoredCaseProofSyntheticTrialReportBackCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic trial report-back counts differ (${sourceCaseProofSyntheticTrialReportBackCount} vs ${restoredCaseProofSyntheticTrialReportBackCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofReportBackAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofReportBackAssociationFingerprint) &&
    sourceCaseProofReportBackAssociationFingerprint !== restoredCaseProofReportBackAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof report-back associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticTrialEvaluationReceiptCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticTrialEvaluationReceiptCount) &&
    sourceCaseProofSyntheticTrialEvaluationReceiptCount !== restoredCaseProofSyntheticTrialEvaluationReceiptCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic trial evaluation receipt counts differ (${sourceCaseProofSyntheticTrialEvaluationReceiptCount} vs ${restoredCaseProofSyntheticTrialEvaluationReceiptCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofEvaluationReceiptAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofEvaluationReceiptAssociationFingerprint) &&
    sourceCaseProofEvaluationReceiptAssociationFingerprint !== restoredCaseProofEvaluationReceiptAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof evaluation receipt associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticTrialObservationCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticTrialObservationCount) &&
    sourceCaseProofSyntheticTrialObservationCount !== restoredCaseProofSyntheticTrialObservationCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic trial observation counts differ (${sourceCaseProofSyntheticTrialObservationCount} vs ${restoredCaseProofSyntheticTrialObservationCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofObservationAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofObservationAssociationFingerprint) &&
    sourceCaseProofObservationAssociationFingerprint !== restoredCaseProofObservationAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof observation associations differ.");
  }
  if (!sourceCaseProofFacilitatedVisionObservationCount) {
    failures.push("Source CaseProof facilitated synthetic vision observation count was empty.");
  } else if (!/^\d+$/.test(sourceCaseProofFacilitatedVisionObservationCount)) {
    failures.push("Source CaseProof facilitated synthetic vision observation count was not numeric.");
  }
  if (!restoredCaseProofFacilitatedVisionObservationCount) {
    failures.push("Restored CaseProof facilitated synthetic vision observation count was empty.");
  } else if (!/^\d+$/.test(restoredCaseProofFacilitatedVisionObservationCount)) {
    failures.push("Restored CaseProof facilitated synthetic vision observation count was not numeric.");
  }
  if (
    /^\d+$/.test(sourceCaseProofFacilitatedVisionObservationCount) &&
    /^\d+$/.test(restoredCaseProofFacilitatedVisionObservationCount) &&
    sourceCaseProofFacilitatedVisionObservationCount !== restoredCaseProofFacilitatedVisionObservationCount
  ) {
    failures.push(
      `Source/restored CaseProof facilitated synthetic vision observation counts differ (${sourceCaseProofFacilitatedVisionObservationCount} vs ${restoredCaseProofFacilitatedVisionObservationCount}).`
    );
  }
  if (!sourceCaseProofFacilitatedVisionObservationAssociationFingerprint) {
    failures.push("Source CaseProof facilitated synthetic vision observation association fingerprint was empty.");
  } else if (!ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofFacilitatedVisionObservationAssociationFingerprint)) {
    failures.push("Source CaseProof facilitated synthetic vision observation association fingerprint was invalid.");
  }
  if (!restoredCaseProofFacilitatedVisionObservationAssociationFingerprint) {
    failures.push("Restored CaseProof facilitated synthetic vision observation association fingerprint was empty.");
  } else if (!ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofFacilitatedVisionObservationAssociationFingerprint)) {
    failures.push("Restored CaseProof facilitated synthetic vision observation association fingerprint was invalid.");
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofFacilitatedVisionObservationAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofFacilitatedVisionObservationAssociationFingerprint) &&
    sourceCaseProofFacilitatedVisionObservationAssociationFingerprint !== restoredCaseProofFacilitatedVisionObservationAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof facilitated synthetic vision observation associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticTrialFollowUpRetestCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticTrialFollowUpRetestCount) &&
    sourceCaseProofSyntheticTrialFollowUpRetestCount !== restoredCaseProofSyntheticTrialFollowUpRetestCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic trial follow-up retest counts differ (${sourceCaseProofSyntheticTrialFollowUpRetestCount} vs ${restoredCaseProofSyntheticTrialFollowUpRetestCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofFollowUpRetestAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofFollowUpRetestAssociationFingerprint) &&
    sourceCaseProofFollowUpRetestAssociationFingerprint !== restoredCaseProofFollowUpRetestAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof follow-up retest associations differ.");
  }
  if (
    /^\d+$/.test(sourceCaseProofSyntheticTrialInvitationCount) &&
    /^\d+$/.test(restoredCaseProofSyntheticTrialInvitationCount) &&
    sourceCaseProofSyntheticTrialInvitationCount !== restoredCaseProofSyntheticTrialInvitationCount
  ) {
    failures.push(
      `Source/restored CaseProof synthetic trial invitation counts differ (${sourceCaseProofSyntheticTrialInvitationCount} vs ${restoredCaseProofSyntheticTrialInvitationCount}).`
    );
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceCaseProofInvitationAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredCaseProofInvitationAssociationFingerprint) &&
    sourceCaseProofInvitationAssociationFingerprint !== restoredCaseProofInvitationAssociationFingerprint
  ) {
    failures.push("Source/restored CaseProof invitation associations differ.");
  }
  if (/^\d+$/.test(sourceAuditEventCount) && /^\d+$/.test(restoredAuditEventCount) && sourceAuditEventCount !== restoredAuditEventCount) {
    failures.push("Source/restored audit event counts differ.");
  }
  if (
    /^(?:[a-z][a-z0-9_]*:\d+)(?:,[a-z][a-z0-9_]*:\d+)*$|^none:0$/.test(sourceAuditActionSummary) &&
    /^(?:[a-z][a-z0-9_]*:\d+)(?:,[a-z][a-z0-9_]*:\d+)*$|^none:0$/.test(restoredAuditActionSummary) &&
    sourceAuditActionSummary !== restoredAuditActionSummary
  ) {
    failures.push("Source/restored audit action summaries differ.");
  }
  if (
    ASSOCIATION_FINGERPRINT_PATTERN.test(sourceAuditAssociationFingerprint) &&
    ASSOCIATION_FINGERPRINT_PATTERN.test(restoredAuditAssociationFingerprint) &&
    sourceAuditAssociationFingerprint !== restoredAuditAssociationFingerprint
  ) {
    failures.push("Source/restored audit associations differ.");
  }
  const content = validateClinicContent(captures, failures);
  const clinicEvidence = validateClinicCaptures(captures, failures, content);

  return {
    ok: failures.length === 0,
    failures,
    sourceCaseCount,
    restoredCaseCount,
    sourceLabWorkLogCount,
    restoredLabWorkLogCount,
    sourceCaseProofAccountCount,
    restoredCaseProofAccountCount,
    sourceCaseProofMembershipCount,
    restoredCaseProofMembershipCount,
    sourceCaseProofMembershipAssociationFingerprint,
    restoredCaseProofMembershipAssociationFingerprint,
    sourceCaseProofLabDirectoryCount,
    restoredCaseProofLabDirectoryCount,
    sourceCaseProofExternalExchangeDraftCount,
    restoredCaseProofExternalExchangeDraftCount,
    sourceCaseProofSyntheticTrialOnboardingProgressCount,
    restoredCaseProofSyntheticTrialOnboardingProgressCount,
    sourceCaseProofOnboardingAssociationFingerprint,
    restoredCaseProofOnboardingAssociationFingerprint,
    sourceCaseProofSyntheticTrialReviewProgressCount,
    restoredCaseProofSyntheticTrialReviewProgressCount,
    sourceCaseProofReviewProgressAssociationFingerprint,
    restoredCaseProofReviewProgressAssociationFingerprint,
    sourceCaseProofMissingInformationResolutionCount,
    restoredCaseProofMissingInformationResolutionCount,
    sourceCaseProofMissingInformationResolutionAssociationFingerprint,
    restoredCaseProofMissingInformationResolutionAssociationFingerprint,
    sourceCaseProofProductionHoldChoiceCount,
    restoredCaseProofProductionHoldChoiceCount,
    sourceCaseProofProductionHoldChoiceAssociationFingerprint,
    restoredCaseProofProductionHoldChoiceAssociationFingerprint,
    sourceCaseProofSyntheticTrialHandoffRehearsalCount,
    restoredCaseProofSyntheticTrialHandoffRehearsalCount,
    sourceCaseProofHandoffRehearsalAssociationFingerprint,
    restoredCaseProofHandoffRehearsalAssociationFingerprint,
    sourceCaseProofSyntheticTrialHandoffRehearsalEventCount,
    restoredCaseProofSyntheticTrialHandoffRehearsalEventCount,
    sourceCaseProofHandoffRehearsalEventAssociationFingerprint,
    restoredCaseProofHandoffRehearsalEventAssociationFingerprint,
    sourceCaseProofSyntheticCaseSummaryCount,
    restoredCaseProofSyntheticCaseSummaryCount,
    sourceCaseProofCaseSummaryAssociationFingerprint,
    restoredCaseProofCaseSummaryAssociationFingerprint,
    sourceCaseProofSyntheticTrialReportBackCount,
    restoredCaseProofSyntheticTrialReportBackCount,
    sourceCaseProofReportBackAssociationFingerprint,
    restoredCaseProofReportBackAssociationFingerprint,
    sourceCaseProofSyntheticTrialEvaluationReceiptCount,
    restoredCaseProofSyntheticTrialEvaluationReceiptCount,
    sourceCaseProofEvaluationReceiptAssociationFingerprint,
    restoredCaseProofEvaluationReceiptAssociationFingerprint,
    sourceCaseProofSyntheticTrialObservationCount,
    restoredCaseProofSyntheticTrialObservationCount,
    sourceCaseProofObservationAssociationFingerprint,
    restoredCaseProofObservationAssociationFingerprint,
    sourceCaseProofFacilitatedVisionObservationCount,
    restoredCaseProofFacilitatedVisionObservationCount,
    sourceCaseProofFacilitatedVisionObservationAssociationFingerprint,
    restoredCaseProofFacilitatedVisionObservationAssociationFingerprint,
    sourceCaseProofSyntheticTrialFollowUpRetestCount,
    restoredCaseProofSyntheticTrialFollowUpRetestCount,
    sourceCaseProofFollowUpRetestAssociationFingerprint,
    restoredCaseProofFollowUpRetestAssociationFingerprint,
    sourceCaseProofSyntheticTrialInvitationCount,
    restoredCaseProofSyntheticTrialInvitationCount,
    sourceCaseProofInvitationAssociationFingerprint,
    restoredCaseProofInvitationAssociationFingerprint,
    sourceAuditEventCount,
    restoredAuditEventCount,
    sourceAuditActionSummary,
    restoredAuditActionSummary,
    sourceAuditAssociationFingerprint,
    restoredAuditAssociationFingerprint,
    ...clinicEvidence
  };
}

function readCount(value) {
  const count = Number(value);
  return /^\d+$/.test(trim(value)) && Number.isSafeInteger(count) ? count : undefined;
}

function parseCapture(value) {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function validateClinicContent(captures, failures) {
  const sourceCases = readCount(captures.sourceCaseCount);
  const sourceArchived = readCount(captures.sourceArchivedCaseCount);
  const sourceContacts = readCount(captures.sourceContactCount);
  if (sourceCases === undefined || sourceCases !== readCount(captures.restoredCaseCount)) {
    failures.push("case_count_mismatch");
  }
  if (sourceArchived === undefined || sourceArchived === 0 || sourceCases <= sourceArchived ||
      sourceArchived !== readCount(captures.restoredArchivedCaseCount)) {
    failures.push("archived_case_count_mismatch");
  }
  if (sourceContacts === undefined || sourceContacts === 0 ||
      sourceContacts !== readCount(captures.restoredContactCount)) {
    failures.push("contact_count_mismatch");
  }
  for (const [key, label] of [["CaseFingerprint", "case"], ["ContactFingerprint", "contact"]]) {
    const source = trim(captures["source" + key]);
    const restored = trim(captures["restored" + key]);
    if (!CONTENT_FINGERPRINT_PATTERN.test(source) || source !== restored) {
      failures.push(`${label}_content_fingerprint_mismatch`);
    }
  }
  return { sourceCases, sourceArchived, sourceContacts };
}

function validateClinicCaptures(captures, failures, { sourceCases, sourceArchived, sourceContacts }) {
  const receipt = parseCapture(captures.rebaselineReceipt);
  if (receipt?.status !== "restore_rebaseline_complete" || receipt.epochsPublished !== 1 ||
      receipt.restampedRows !== Math.min(sourceCases, 1_000_000)) {
    failures.push("restore_rebaseline_missing_or_invalid");
  }
  const feeds = parseCapture(captures.feedVerification);
  if (!feeds || feeds.activeRows !== sourceCases - sourceArchived || feeds.tombstoneRows !== sourceArchived ||
      feeds.contactRows !== sourceContacts || feeds.epochlessPushRejections !== 1) {
    failures.push("restored_feed_verification_mismatch");
  }
  return { sourceArchived, sourceContacts, feeds,
    caseFingerprint: trim(captures.sourceCaseFingerprint),
    contactFingerprint: trim(captures.sourceContactFingerprint)
  };
}

export function formatRestoreVerificationResult(result) {
  if (result.ok) {
    return `PASS: Restore verification matched source case count ${result.sourceCaseCount}, lab work log count ${result.sourceLabWorkLogCount}, CaseProof account count ${result.sourceCaseProofAccountCount}, CaseProof membership count ${result.sourceCaseProofMembershipCount}, CaseProof lab directory count ${result.sourceCaseProofLabDirectoryCount}, CaseProof external exchange draft count ${result.sourceCaseProofExternalExchangeDraftCount}, CaseProof synthetic trial onboarding progress count ${result.sourceCaseProofSyntheticTrialOnboardingProgressCount}, CaseProof synthetic trial review progress count ${result.sourceCaseProofSyntheticTrialReviewProgressCount}, CaseProof missing-information resolution count ${result.sourceCaseProofMissingInformationResolutionCount}, CaseProof production-hold choice count ${result.sourceCaseProofProductionHoldChoiceCount}, CaseProof synthetic trial handoff rehearsal count ${result.sourceCaseProofSyntheticTrialHandoffRehearsalCount}, CaseProof synthetic trial handoff rehearsal event count ${result.sourceCaseProofSyntheticTrialHandoffRehearsalEventCount}, CaseProof synthetic case summary count ${result.sourceCaseProofSyntheticCaseSummaryCount}, CaseProof synthetic trial report-back count ${result.sourceCaseProofSyntheticTrialReportBackCount}, CaseProof synthetic trial evaluation receipt count ${result.sourceCaseProofSyntheticTrialEvaluationReceiptCount}, CaseProof synthetic trial observation count ${result.sourceCaseProofSyntheticTrialObservationCount}, CaseProof facilitated synthetic vision observation count ${result.sourceCaseProofFacilitatedVisionObservationCount}, CaseProof synthetic trial follow-up retest count ${result.sourceCaseProofSyntheticTrialFollowUpRetestCount}, CaseProof synthetic trial invitation count ${result.sourceCaseProofSyntheticTrialInvitationCount}, audit event count ${result.sourceAuditEventCount}, metadata-only audit action summary ${result.sourceAuditActionSummary}, privacy-safe membership/onboarding/review-progress/missing-information-resolution/production-hold-choice/handoff-rehearsal/handoff-event/case-summary/report-back/evaluation-receipt/observation/facilitated-synthetic-vision-observation/follow-up-retest/invitation/audit association fingerprints. Archived cases ${result.sourceArchived}, doctor contacts ${result.sourceContacts}, case SHA-256 ${result.caseFingerprint}, contact SHA-256 ${result.contactFingerprint}, pulled active cases ${result.feeds.activeRows}, pulled tombstones ${result.feeds.tombstoneRows}, contact snapshot rows ${result.feeds.contactRows}, epoch-less push rejections ${result.feeds.epochlessPushRejections}.\n`;
  }

  return [
    "FAIL: Restored data did not match the source backup verification.",
    ...result.failures.map((failure) => `- ${failure}`)
  ].join("\n") + "\n";
}

export function formatPlan(plan) {
  const lines = [];
  if (!plan.ok) {
    lines.push(`FAIL: Database restore drill safety checks failed (${plan.failures.length} check${plan.failures.length === 1 ? "" : "s"}).`);
    lines.push("");
    lines.push("Failed checks:");
    for (const failure of plan.failures) {
      lines.push(`- ${failure.name}: ${failure.action}`);
    }
    return `${lines.join("\n")}\n`;
  }

  lines.push("READY: Database restore drill safety checks passed for a local synthetic database.");
  lines.push("");
  lines.push("Safe targets:");
  lines.push(`- source host: ${plan.source.host}`);
  lines.push(`- source database: ${plan.source.databaseName}`);
  lines.push(`- restore host: ${plan.restore.host}`);
  lines.push(`- restore database: ${plan.restore.databaseName}`);
  lines.push(`- admin host: ${plan.admin.host}`);
  lines.push(`- admin database: ${plan.admin.databaseName}`);
  lines.push(`- backup file: ${plan.backupFile}`);
  lines.push("");
  lines.push("Dry-run command plan (the script executes these from the repository root):");
  lines.push(`- Export DATABASE_URL=${redactDatabaseUrl(plan.source.raw)}`);
  lines.push(`- Export RESTORE_DATABASE_URL=${redactDatabaseUrl(plan.restore.raw)}`);
  lines.push(`- Export RESTORE_ADMIN_DATABASE_URL=${redactDatabaseUrl(plan.adminUrl)}`);
  for (const command of [...plan.commands, plan.cleanup]) {
    lines.push(`- ${command.label}: ${commandDisplay(command)}`);
  }
  return `${lines.join("\n")}\n`;
}

function usage() {
  return [
    "Usage: node scripts/web-sync-db-restore-drill.mjs [--env-file <path>] [--dry-run] [--backup-file <path>]",
    "",
    "This drill is local/synthetic only. It refuses production-looking database URLs.",
    "Set ALLOW_SYNTHETIC_DB_DRILL=true and use dev/test/staging/synthetic/drill database names."
  ].join("\n");
}

function parseArgs(argv) {
  const args = { envFile: undefined, dryRun: false, backupFile: undefined, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--env-file") {
      args.envFile = argv[index + 1];
      index += 1;
    } else if (arg === "--dry-run") {
      args.dryRun = true;
    } else if (arg === "--backup-file") {
      args.backupFile = argv[index + 1];
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

export async function main(argv = process.argv.slice(2), baseEnv = process.env, cwd = REPO_ROOT) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }

  const fileEnv = args.envFile ? loadEnvFile(args.envFile) : {};
  const env = args.envFile ? { ...baseEnv, ...fileEnv } : { ...baseEnv };
  const plan = buildDrillPlan(env, { backupFile: args.backupFile });
  if (!plan.ok || args.dryRun) {
    process.stdout.write(formatPlan(plan));
    return plan.ok ? 0 : 1;
  }

  const missingTools = ["pg_dump", "pg_restore", "psql"].filter((tool) => !toolExists(tool));
  if (missingTools.length) {
    process.stderr.write(`FAIL: Missing PostgreSQL client tool(s): ${missingTools.join(", ")}.\n`);
    process.stderr.write("Install PostgreSQL client tools or rerun with --dry-run and execute the printed commands manually.\n");
    return 1;
  }

  const runEnv = buildRunEnv(env, plan);
  const captures = {};
  let scratchCreated = false;
  let source;
  let result;
  let failed = false;
  const backendRequire = createRequire(join(REPO_ROOT, "sync-backend", "package.json"));
  const { require: requireTs } = backendRequire("tsx/cjs/api");
  const backend = requireTs("../sync-backend/src/rehearsal/verifyRestoreDrillFeeds.ts", import.meta.url);

  try {
    for (const command of plan.commands) {
      process.stdout.write(`Running: ${command.label}\n`);
      if (command.drillStep === "source") {
        source = await backend.readDrillSource(runEnv.DATABASE_URL);
        continue;
      }
      if (command.drillStep === "rebaseline") {
        const failures = [];
        validateClinicContent(captures, failures);
        if (failures.length) {
          process.stderr.write(formatRestoreVerificationResult({ ok: false, failures }));
          failed = true;
          break;
        }
        captures.rebaselineReceipt = await backend.rebaselineDrillTarget(
          runEnv.RESTORE_DATABASE_URL, source, command.args
        );
        continue;
      }
      if (command.drillStep === "verify") {
        captures.feedVerification = JSON.stringify(await backend.verifyDrillTarget(runEnv.RESTORE_DATABASE_URL, source));
        continue;
      }
      if (command.command === "pg_dump") {
        try {
          closeSync(openSync(resolve(cwd, plan.backupFile), "wx", 0o600));
        } catch {
          process.stderr.write("FAIL: backup_file_not_created.\n");
          failed = true;
          break;
        }
      }
      const execution = runCommand(command, runEnv, cwd);
      if (execution.status !== 0) {
        process.stderr.write(`FAIL: ${command.label} failed with exit ${execution.status}.\n`);
        failed = true;
        break;
      }
      if (command.createsScratch) scratchCreated = true;
      if (command.captureKey) captures[command.captureKey] = captureStdout(execution.stdout);
    }
    if (!failed) result = validateRestoreVerification(captures);
  } catch (error) {
    process.stderr.write(`FAIL: ${error instanceof backend.RestoreDrillCheckError ? error.message : "restore_drill_check_failed"}.\n`);
    failed = true;
  } finally {
    if (scratchCreated && runCommand(plan.cleanup, runEnv, cwd).status !== 0) {
      process.stderr.write("FAIL: scratch_database_cleanup_failed.\n");
      failed = true;
    }
  }

  if (failed) return 1;
  process.stdout.write(formatRestoreVerificationResult(result));
  return result.ok ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then((exitCode) => { process.exitCode = exitCode; }).catch(() => {
    process.stderr.write("FAIL: restore_drill_setup_failed.\n");
    process.exitCode = 1;
  });
}
