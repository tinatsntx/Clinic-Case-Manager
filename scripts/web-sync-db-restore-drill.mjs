import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "postgres"]);
const SAFE_DB_NAME_PATTERN = /(?:dev|test|staging|synthetic|drill)/i;
const SAFE_DB_IDENTIFIER_PATTERN = /^[a-zA-Z0-9_]+$/;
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

  if (trim(env.NODE_ENV).toLowerCase() === "production" && !boolValue(env.NON_PHI_DATABASE_CONFIRMED)) {
    failures.push({
      name: "NODE_ENV",
      action: "Do not run this drill with NODE_ENV=production unless NON_PHI_DATABASE_CONFIRMED=true."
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
  return `${command.command} ${command.args.join(" ")}`.trim();
}

export function buildDrillPlan(inputEnv = process.env, options = {}) {
  const validation = validateDrillEnv(inputEnv);
  const backupFile = options.backupFile || join(mkdtempSync(join(tmpdir(), "ccm-db-restore-drill-")), "ccm-sync.dump");
  const commands = [];

  if (!validation.source || !validation.restore || !validation.admin) {
    return { ...validation, backupFile, commands };
  }

  const restoreDatabaseName = validation.restore.databaseName;
  const adminUrl = validation.admin.raw;
  const sourceUrlPlaceholder = "$DATABASE_URL";
  const restoreUrlPlaceholder = "$RESTORE_DATABASE_URL";
  const adminUrlPlaceholder = "$RESTORE_ADMIN_DATABASE_URL";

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
    label: "Record a known synthetic case identifier",
    command: "psql",
    args: [sourceUrlPlaceholder, "-At", "-c", "SELECT stable_id FROM cdl_cases ORDER BY updated_at DESC, stable_id DESC LIMIT 1;"],
    captureKey: "sourceSampleStableId"
  });
  commands.push({
    label: "Create custom-format backup",
    command: "pg_dump",
    args: ["--format=custom", "--no-owner", "--no-privileges", "--file", backupFile, sourceUrlPlaceholder]
  });
  commands.push({
    label: "Drop isolated restore database if it exists",
    command: "psql",
    args: [adminUrlPlaceholder, "-v", "ON_ERROR_STOP=1", "-c", `DROP DATABASE IF EXISTS ${quoteSqlIdentifier(restoreDatabaseName)};`]
  });
  commands.push({
    label: "Create isolated restore database",
    command: "psql",
    args: [adminUrlPlaceholder, "-v", "ON_ERROR_STOP=1", "-c", `CREATE DATABASE ${quoteSqlIdentifier(restoreDatabaseName)};`]
  });
  commands.push({
    label: "Restore backup into isolated database",
    command: "pg_restore",
    args: ["--dbname", restoreUrlPlaceholder, "--clean", "--if-exists", "--no-owner", backupFile]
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
    label: "Verify restored synthetic sample exists",
    command: "psql",
    args: [restoreUrlPlaceholder, "-At", "-c", "SELECT stable_id FROM cdl_cases ORDER BY updated_at DESC, stable_id DESC LIMIT 1;"],
    captureKey: "restoredSampleStableId"
  });

  return {
    ...validation,
    backupFile,
    adminUrl,
    commands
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
  const result = spawnSync(command.command, command.args.map((arg) => {
    if (arg === "$DATABASE_URL") return env.DATABASE_URL;
    if (arg === "$RESTORE_DATABASE_URL") return env.RESTORE_DATABASE_URL;
    if (arg === "$RESTORE_ADMIN_DATABASE_URL") return env.RESTORE_ADMIN_DATABASE_URL;
    return arg;
  }), {
    cwd,
    env: { ...process.env, ...env },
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
  const sourceCaseProofLabDirectoryCount = trim(captures.sourceCaseProofLabDirectoryCount);
  const restoredCaseProofLabDirectoryCount = trim(captures.restoredCaseProofLabDirectoryCount);
  const sourceCaseProofExternalExchangeDraftCount = trim(captures.sourceCaseProofExternalExchangeDraftCount);
  const restoredCaseProofExternalExchangeDraftCount = trim(captures.restoredCaseProofExternalExchangeDraftCount);
  const sourceCaseProofSyntheticTrialOnboardingProgressCount = trim(captures.sourceCaseProofSyntheticTrialOnboardingProgressCount);
  const restoredCaseProofSyntheticTrialOnboardingProgressCount = trim(captures.restoredCaseProofSyntheticTrialOnboardingProgressCount);
  const sourceSampleStableId = trim(captures.sourceSampleStableId);
  const restoredSampleStableId = trim(captures.restoredSampleStableId);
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
  if (!sourceSampleStableId) {
    failures.push("Source sample stable_id was empty.");
  }
  if (!restoredSampleStableId) {
    failures.push("Restored sample stable_id was empty.");
  }
  if (sourceSampleStableId && restoredSampleStableId && sourceSampleStableId !== restoredSampleStableId) {
    failures.push("Source/restored sample stable_id values differ.");
  }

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
    sourceCaseProofLabDirectoryCount,
    restoredCaseProofLabDirectoryCount,
    sourceCaseProofExternalExchangeDraftCount,
    restoredCaseProofExternalExchangeDraftCount,
    sourceCaseProofSyntheticTrialOnboardingProgressCount,
    restoredCaseProofSyntheticTrialOnboardingProgressCount,
    sourceSampleStableId,
    restoredSampleStableId
  };
}

export function formatRestoreVerificationResult(result) {
  if (result.ok) {
    return `PASS: Restore verification matched source case count ${result.sourceCaseCount}, lab work log count ${result.sourceLabWorkLogCount}, CaseProof account count ${result.sourceCaseProofAccountCount}, CaseProof membership count ${result.sourceCaseProofMembershipCount}, CaseProof lab directory count ${result.sourceCaseProofLabDirectoryCount}, CaseProof external exchange draft count ${result.sourceCaseProofExternalExchangeDraftCount}, CaseProof synthetic trial onboarding progress count ${result.sourceCaseProofSyntheticTrialOnboardingProgressCount}, and sample stable_id.\n`;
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

  lines.push("PASS: Database restore drill safety checks passed for a local synthetic database.");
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
  for (const command of plan.commands) {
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

export function main(argv = process.argv.slice(2), baseEnv = process.env, cwd = REPO_ROOT) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }

  const fileEnv = args.envFile ? loadEnvFile(args.envFile) : {};
  const env = args.envFile ? { ...baseEnv, ...fileEnv } : { ...baseEnv };
  const plan = buildDrillPlan(env, { backupFile: args.backupFile });
  process.stdout.write(formatPlan(plan));

  if (!plan.ok) {
    return 1;
  }
  if (args.dryRun) {
    return 0;
  }

  const missingTools = ["pg_dump", "pg_restore", "psql"].filter((tool) => !toolExists(tool));
  if (missingTools.length) {
    process.stderr.write(`FAIL: Missing PostgreSQL client tool(s): ${missingTools.join(", ")}.\n`);
    process.stderr.write("Install PostgreSQL client tools or rerun with --dry-run and execute the printed commands manually.\n");
    return 1;
  }

  const runEnv = buildRunEnv(env, plan);
  const captures = {};

  for (const command of plan.commands) {
    process.stdout.write(`Running: ${command.label}\n`);
    const result = runCommand(command, runEnv, cwd);
    if (result.status !== 0) {
      process.stderr.write(`FAIL: ${command.label} failed with exit ${result.status}.\n`);
      if (result.stderr) process.stderr.write(result.stderr);
      return result.status;
    }
    if (command.captureKey) {
      captures[command.captureKey] = captureStdout(result.stdout);
    } else if (result.stdout) {
      process.stdout.write(result.stdout);
    }
  }

  const verification = validateRestoreVerification(captures);
  process.stdout.write(formatRestoreVerificationResult(verification));
  if (!verification.ok) {
    return 1;
  }

  process.stdout.write("PASS: Database backup/restore drill completed against local synthetic databases.\n");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`FAIL: ${error instanceof Error ? error.message : "Unexpected database restore drill error"}\n`);
    process.exitCode = 1;
  }
}
