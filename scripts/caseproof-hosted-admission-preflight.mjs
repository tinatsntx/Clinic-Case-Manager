import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CASEPROOF_HOSTED_TARGETS_PATH,
  isPublicCaseProofAddress,
  validateApprovedHostedSyntheticTarget
} from "./caseproof-hosted-synthetic-target.mjs";
import {
  CASEPROOF_OIDC_ADMISSION_ENV_KEYS,
  CASEPROOF_OIDC_ADMISSION_EVIDENCE_PATH,
  validateProviderNeutralOidcAdmission
} from "./caseproof-oidc-admission-preflight.mjs";

const DORMANT_ENVIRONMENT_LABEL = "caseproof-synthetic-staging";
const DORMANT_WEB_ORIGIN = "https://caseproof-synthetic-staging-web.onrender.com";
const DORMANT_BACKEND_ORIGIN = "https://caseproof-synthetic-staging-backend.onrender.com";
const MAX_OPERATOR_CIDRS = 8;
const MAX_REVIEW_AGE_DAYS = 31;
const EXPECTED_DATABASE = Object.freeze({
  name: "caseproof-synthetic-staging-postgres",
  databaseName: "caseproof_synthetic_staging",
  user: "caseproof_synthetic_staging"
});
const EXPECTED_BACKEND_NAME = "caseproof-synthetic-staging-backend";
const EXPECTED_WEB_NAME = "caseproof-synthetic-staging-web";
const SUPPORTED_RENDER_WORKSPACE_PLANS = new Set(["scale", "enterprise"]);
const SUPPORTED_RENDER_SERVICE_PLANS = new Set([
  "free",
  "starter",
  "standard",
  "pro",
  "pro plus",
  "pro max",
  "pro ultra"
]);
const SUPPORTED_RENDER_DATABASE_PLANS = new Set([
  "free",
  "basic-256mb",
  "basic-1gb",
  "basic-4gb",
  "pro-4gb",
  "pro-8gb",
  "pro-16gb",
  "pro-32gb",
  "pro-64gb",
  "pro-128gb",
  "pro-192gb",
  "pro-256gb",
  "pro-384gb",
  "pro-512gb",
  "accelerated-16gb",
  "accelerated-32gb",
  "accelerated-64gb",
  "accelerated-128gb",
  "accelerated-256gb",
  "accelerated-384gb",
  "accelerated-512gb",
  "accelerated-768gb",
  "accelerated-1024gb"
]);
const SUPPORTED_RENDER_REGIONS = new Set([
  "oregon",
  "ohio",
  "virginia",
  "frankfurt",
  "singapore"
]);
const REQUIRED_OPERATION_ROLE_LABELS = Object.freeze({
  monitorOwnerRole: "synthetic-monitor-owner",
  supportOwnerRole: "synthetic-support-owner",
  rollbackOwnerRole: "synthetic-rollback-owner",
  resumeAuthorityRole: "synthetic-resume-authority",
  evidenceOwnerRole: "synthetic-evidence-owner"
});

const REQUIRED_BACKEND_VALUES = Object.freeze({
  NODE_ENV: "staging",
  PORT: "8788",
  DEV_AUTH_ENABLED: "false",
  AUTH_MODE: "oidc",
  OIDC_AUTH_DIAGNOSTICS_ENABLED: "false",
  SYNTHETIC_OIDC_IDP_ENABLED: "false",
  CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
  CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
  CASEPROOF_SYNTHETIC_STAGING_DATABASE_ISOLATION_CONFIRMED: "true",
  RUN_MIGRATIONS_ON_START: "true",
  SEED_SYNTHETIC_DATA: "true",
  CASEPROOF_ACCOUNTS_ENABLED: "true",
  CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
  CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true",
  CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "true",
  CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED: "true",
  CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "true",
  CASEPROOF_SYNTHETIC_STAGING_ENABLED: "true",
  CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "false",
  IPHONE_BACKUP_IMPORT_ENABLED: "false",
  IPHONE_IMPORT_SESSION_ENABLED: "false",
  IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "false",
  LAB_WORKLOG_SYNC_ENABLED: "false",
  LAB_WORKLOG_IMPORT_ENABLED: "false",
  LAB_WORKLOG_IMPORT_SESSION_ENABLED: "false",
  EXECUTIVE_REPORT_API_ENABLED: "false",
  BACKEND_EXPORT_ENABLED: "false",
  DOCTOR_CONTACT_SYNC_ENABLED: "false",
  PENDING_REVIEW_SYNC_ENABLED: "false",
  PATIENT_SYNC_ENABLED: "false",
  TASK_ITEM_SYNC_ENABLED: "false",
  OPERATIONAL_ASSET_SYNC_ENABLED: "false",
  IMPROVEMENT_SYSTEM_ENABLED: "false",
  CASEPROOF_LAB_DIRECTORY_ENABLED: "true",
  CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "false",
  CASEPROOF_PACKET_READINESS_ENABLED: "false",
  AI_EXTRACT_ENABLED: "false",
  LOG_LEVEL: "warn",
  REQUEST_BODY_LIMIT_BYTES: "5242880"
});

const REQUIRED_BACKEND_AUTH_VALUES = Object.freeze({
  AUTH_MODE: "oidc",
  OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
  OIDC_USER_ID_CLAIM: "sub",
  OIDC_EMAIL_CLAIM: "email",
  OIDC_ROLE_CLAIM: "ccm_role",
  OIDC_MFA_CLAIM: "amr",
  OIDC_REQUIRED_MFA_VALUE: "mfa"
});

const REQUIRED_WEB_AUTH_VALUES = Object.freeze({
  NODE_VERSION: "20",
  VITE_DEV_AUTH_ENABLED: "false",
  VITE_AUTH_MODE: "oidc",
  VITE_OIDC_SCOPE: "openid profile email",
  VITE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api"
});

const PROVIDER_ID_ENV_KEYS = Object.freeze({
  workspaceIdSha256: "CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID",
  projectIdSha256: "CASEPROOF_HOSTED_PROVIDER_PROJECT_ID",
  environmentIdSha256: "CASEPROOF_HOSTED_PROVIDER_ENVIRONMENT_ID",
  databaseResourceIdSha256: "CASEPROOF_HOSTED_PROVIDER_DATABASE_RESOURCE_ID",
  backendResourceIdSha256: "CASEPROOF_HOSTED_PROVIDER_BACKEND_RESOURCE_ID",
  webResourceIdSha256: "CASEPROOF_HOSTED_PROVIDER_WEB_RESOURCE_ID"
});
const EVIDENCE_BINDING_ENV_KEYS = Object.freeze({
  blueprintSha256: "CASEPROOF_HOSTED_BLUEPRINT_SHA256",
  configurationEvidenceSha256: "CASEPROOF_HOSTED_CONFIGURATION_EVIDENCE_SHA256",
  ownerHeldEvidenceLabel: "CASEPROOF_HOSTED_OWNER_HELD_EVIDENCE_LABEL",
  supportEvidenceSha256: "CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256",
  ingressCapabilityEvidenceSha256: "CASEPROOF_HOSTED_INGRESS_CAPABILITY_EVIDENCE_SHA256"
});

function defaultBlueprintPath() {
  try {
    return fileURLToPath(
      new URL("../deploy/render/web-sync-caseproof-synthetic-staging.yaml", import.meta.url)
    );
  } catch {
    return resolve(
      process.cwd(),
      "..",
      "deploy",
      "render",
      "web-sync-caseproof-synthetic-staging.yaml"
    );
  }
}

export const CASEPROOF_HOSTED_BLUEPRINT_PATH = defaultBlueprintPath();

function defaultEvidencePath() {
  try {
    return fileURLToPath(
      new URL("../deploy/caseproof-hosted-admission-evidence.json", import.meta.url)
    );
  } catch {
    return resolve(
      process.cwd(),
      "..",
      "deploy",
      "caseproof-hosted-admission-evidence.json"
    );
  }
}

export const CASEPROOF_HOSTED_ADMISSION_EVIDENCE_PATH = defaultEvidencePath();

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function unquote(value) {
  const normalized = trim(value);
  if (
    normalized.length >= 2 &&
    ((normalized.startsWith('"') && normalized.endsWith('"')) ||
      (normalized.startsWith("'") && normalized.endsWith("'")))
  ) {
    return normalized.slice(1, -1);
  }
  return normalized;
}

function exactKeys(value, expectedKeys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();
  return keys.length === expected.length && keys.every((key, index) => key === expected[index]);
}

function sha256(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function blueprintSha256(source) {
  return sha256(typeof source === "string" ? source.replace(/\r\n/gu, "\n") : "");
}

function scalarField(block, key, indentation = 4) {
  if (!block) return undefined;
  const prefix = " ".repeat(indentation);
  const pattern = new RegExp(`^${prefix}${key}:\\s*(.+)$`, "u");
  const matches = block
    .split(/\r?\n/u)
    .map((line) => line.match(pattern))
    .filter(Boolean);
  return matches.length === 1 ? unquote(matches[0][1]) : undefined;
}

function hasField(block, key, indentation = 4) {
  if (!block) return false;
  const prefix = " ".repeat(indentation);
  const pattern = new RegExp(`^${prefix}${key}:`, "u");
  return block.split(/\r?\n/u).some((line) => pattern.test(line));
}

function occurrenceCount(source, marker) {
  let count = 0;
  let offset = 0;
  while (true) {
    const index = source.indexOf(marker, offset);
    if (index < 0) return count;
    count += 1;
    offset = index + marker.length;
  }
}

function resourceBlock(source, marker, nextMarker) {
  const normalized = source.replace(/\r\n/gu, "\n");
  if (occurrenceCount(normalized, marker) !== 1) return undefined;
  const start = normalized.indexOf(marker);
  if (start < 0) return undefined;
  const afterStart = normalized.slice(start);
  if (!nextMarker) return afterStart;
  const next = afterStart.indexOf(nextMarker, marker.length);
  return next < 0 ? afterStart : afterStart.slice(0, next);
}

function databaseBlock(source) {
  return resourceBlock(
    source,
    "  - name: caseproof-synthetic-staging-postgres\n",
    "\nservices:\n"
  );
}

function serviceBlock(source, name) {
  return resourceBlock(
    source,
    `  - type: web\n    name: ${name}\n`,
    "\n  - type: web\n"
  );
}

function ipAllowList(block) {
  if (!block) return undefined;
  const lines = block.split(/\r?\n/u);
  if (lines.filter((line) => /^    ipAllowList:/u.test(line)).length !== 1) {
    return undefined;
  }
  const declarationIndex = lines.findIndex((line) => /^    ipAllowList:/u.test(line));
  if (declarationIndex < 0) return undefined;
  const declaration = lines[declarationIndex].trim();
  if (declaration === "ipAllowList: []") return [];
  if (declaration !== "ipAllowList:") return undefined;

  const sources = [];
  for (let index = declarationIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === "") continue;
    const indentation = line.length - line.trimStart().length;
    if (indentation <= 4) break;
    const sourceMatch = line.match(/^      - source:\s*(.+)$/u);
    if (sourceMatch) {
      sources.push(unquote(sourceMatch[1]));
      continue;
    }
    if (/^      -\s/u.test(line)) return undefined;
  }
  return sources;
}

function envProjection(block) {
  const values = new Map();
  const externalKeys = new Set();
  const seenKeys = new Set();
  let valid = true;
  if (!block) return { values, externalKeys, keys: seenKeys, valid: false };
  const lines = block.split(/\r?\n/u);
  let currentKey;
  for (const line of lines) {
    const keyMatch = line.match(/^      - key: ([A-Z0-9_]+)$/u);
    if (keyMatch) {
      currentKey = keyMatch[1];
      if (seenKeys.has(currentKey)) valid = false;
      seenKeys.add(currentKey);
      continue;
    }
    if (!currentKey) continue;
    const valueMatch = line.match(/^        value:\s*(.+)$/u);
    if (valueMatch) {
      values.set(currentKey, unquote(valueMatch[1]));
      currentKey = undefined;
      continue;
    }
    const syncMatch = line.match(/^        sync:\s*(.+)$/u);
    if (syncMatch) {
      if (unquote(syncMatch[1]) !== "false") valid = false;
      externalKeys.add(currentKey);
      currentKey = undefined;
    }
  }
  return { values, externalKeys, keys: seenKeys, valid };
}

function fromDatabaseBinding(block, key) {
  if (!block) return undefined;
  const lines = block.split(/\r?\n/u);
  const keyLines = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => line === `      - key: ${key}`);
  if (keyLines.length !== 1) return undefined;
  const index = keyLines[0].index;
  if (lines[index + 1] !== "        fromDatabase:") return undefined;
  const nameMatch = lines[index + 2]?.match(/^          name:\s*(.+)$/u);
  const propertyMatch = lines[index + 3]?.match(/^          property:\s*(.+)$/u);
  if (!nameMatch || !propertyMatch) return undefined;
  return { name: unquote(nameMatch[1]), property: unquote(propertyMatch[1]) };
}

function exactEnvKeys(projection, expectedValues, extraKeys = []) {
  const expected = [...Object.keys(expectedValues), ...extraKeys].sort();
  const actual = [...projection.keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function exactExternalKeys(projection, expectedKeys) {
  const actual = [...projection.externalKeys].sort();
  const expected = [...expectedKeys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function sameOrderedValues(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    actual.every((value, index) => value === expected[index])
  );
}

function operatorCidrsAreSafe(operatorCidrs) {
  if (
    !Array.isArray(operatorCidrs) ||
    operatorCidrs.length === 0 ||
    operatorCidrs.length > MAX_OPERATOR_CIDRS
  ) {
    return false;
  }
  if (new Set(operatorCidrs).size !== operatorCidrs.length) return false;
  const sorted = [...operatorCidrs].sort((left, right) => left.localeCompare(right));
  if (!sameOrderedValues(operatorCidrs, sorted)) return false;

  return operatorCidrs.every((cidr) => {
    if (typeof cidr !== "string" || cidr !== cidr.trim()) return false;
    const segments = cidr.split("/");
    if (segments.length !== 2 || !/^\d{1,3}$/u.test(segments[1])) return false;
    const [address, prefixText] = segments;
    const family = isIP(address);
    const prefix = Number(prefixText);
    if (family !== 4 || !isPublicCaseProofAddress(address) || prefix < 24 || prefix > 32) {
      return false;
    }
    const addressNumber = address
      .split(".")
      .map(Number)
      .reduce((value, octet) => value * 256 + octet, 0);
    return addressNumber % 2 ** (32 - prefix) === 0;
  });
}

function validSha256(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/u.test(value) && !/^0{64}$/u.test(value);
}

function reviewedDateIsCurrent(value, now = new Date()) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const reviewedAt = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(reviewedAt.valueOf()) || reviewedAt.toISOString().slice(0, 10) !== value) {
    return false;
  }
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const ageDays = Math.floor((today.valueOf() - reviewedAt.valueOf()) / 86_400_000);
  return ageDays >= 0 && ageDays <= MAX_REVIEW_AGE_DAYS;
}

function evidenceShapeIsExact(evidence) {
  return (
    exactKeys(evidence, [
      "contractVersion",
      "status",
      "provider",
      "environmentLabel",
      "webOrigin",
      "backendOrigin",
      "blueprintSha256",
      "workspacePlan",
      "region",
      "providerIdentity",
      "resources",
      "ingress",
      "operations",
      "reviewedAt"
    ]) &&
    exactKeys(evidence?.providerIdentity, [
      "workspaceIdSha256",
      "projectIdSha256",
      "environmentIdSha256",
      "configurationEvidenceSha256"
    ]) &&
    exactKeys(evidence?.resources, ["database", "backend", "web"]) &&
    ["database", "backend", "web"].every((key) =>
      exactKeys(evidence?.resources?.[key], ["name", "plan", "resourceIdSha256"])
    ) &&
    exactKeys(evidence?.ingress, [
      "control",
      "defaultDeny",
      "scope",
      "rulesSupported",
      "rulesApplied",
      "operatorCidrs",
      "capabilityEvidenceSha256"
    ]) &&
    exactKeys(evidence?.operations, [
      "monitorOwnerRole",
      "supportOwnerRole",
      "rollbackOwnerRole",
      "resumeAuthorityRole",
      "evidenceOwnerRole",
      "ownerHeldEvidenceLabel",
      "supportEvidenceSha256"
    ])
  );
}

function dormantEvidenceIsExact(evidence) {
  return (
    evidenceShapeIsExact(evidence) &&
    evidence.contractVersion === 1 &&
    evidence.status === "dormant" &&
    evidence.provider === "render" &&
    evidence.environmentLabel === DORMANT_ENVIRONMENT_LABEL &&
    evidence.webOrigin === DORMANT_WEB_ORIGIN &&
    evidence.backendOrigin === DORMANT_BACKEND_ORIGIN &&
    validSha256(evidence.blueprintSha256) &&
    evidence.workspacePlan === "unverified" &&
    evidence.region === "oregon" &&
    Object.values(evidence.providerIdentity).every((value) => value === null) &&
    evidence.resources.database.name === EXPECTED_DATABASE.name &&
    evidence.resources.database.plan === "free" &&
    evidence.resources.database.resourceIdSha256 === null &&
    evidence.resources.backend.name === EXPECTED_BACKEND_NAME &&
    evidence.resources.backend.plan === "free" &&
    evidence.resources.backend.resourceIdSha256 === null &&
    evidence.resources.web.name === EXPECTED_WEB_NAME &&
    evidence.resources.web.plan === "free" &&
    evidence.resources.web.resourceIdSha256 === null &&
    evidence.ingress.rulesSupported === false &&
    evidence.ingress.rulesApplied === false &&
    evidence.ingress.control === "cidr_allowlist" &&
    evidence.ingress.defaultDeny === true &&
    evidence.ingress.scope === "database_backend_web" &&
    sameOrderedValues(evidence.ingress.operatorCidrs, []) &&
    evidence.ingress.capabilityEvidenceSha256 === null &&
    Object.entries(REQUIRED_OPERATION_ROLE_LABELS).every(
      ([key]) => evidence.operations[key] === "unassigned"
    ) &&
    evidence.operations.ownerHeldEvidenceLabel === "unassigned" &&
    evidence.operations.supportEvidenceSha256 === null &&
    evidence.reviewedAt === null
  );
}

function admittedEvidenceFailures(evidence, input, now) {
  const failures = [];
  if (!evidenceShapeIsExact(evidence)) return ["ADMISSION_EVIDENCE"];
  const providerHashes = Object.values(evidence.providerIdentity);
  const resourceHashes = Object.values(evidence.resources).map((resource) => resource.resourceIdSha256);
  const identityHashes = [...providerHashes.slice(0, 3), ...resourceHashes];
  const identityMatches = Object.entries(PROVIDER_ID_ENV_KEYS).every(([evidenceKey, envKey]) => {
    const raw = trim(input.providerIds?.[envKey]);
    const resourceKey =
      evidenceKey === "databaseResourceIdSha256"
        ? "database"
        : evidenceKey === "backendResourceIdSha256"
          ? "backend"
          : evidenceKey === "webResourceIdSha256"
            ? "web"
            : undefined;
    const expectedHash = resourceKey
      ? evidence.resources[resourceKey].resourceIdSha256
      : evidence.providerIdentity[evidenceKey];
    return raw.length >= 8 && sha256(raw) === expectedHash;
  });
  const evidenceBindingsMatch =
    trim(input.evidenceBindings?.[EVIDENCE_BINDING_ENV_KEYS.blueprintSha256]) ===
      evidence.blueprintSha256 &&
    trim(input.evidenceBindings?.[EVIDENCE_BINDING_ENV_KEYS.configurationEvidenceSha256]) ===
      evidence.providerIdentity.configurationEvidenceSha256 &&
    trim(input.evidenceBindings?.[EVIDENCE_BINDING_ENV_KEYS.ownerHeldEvidenceLabel]) ===
      evidence.operations.ownerHeldEvidenceLabel &&
    trim(input.evidenceBindings?.[EVIDENCE_BINDING_ENV_KEYS.supportEvidenceSha256]) ===
      evidence.operations.supportEvidenceSha256 &&
    trim(input.evidenceBindings?.[EVIDENCE_BINDING_ENV_KEYS.ingressCapabilityEvidenceSha256]) ===
      evidence.ingress.capabilityEvidenceSha256;
  const coreValid =
    evidence.contractVersion === 1 &&
    evidence.status === "reviewed" &&
    evidence.provider === "render" &&
    evidence.environmentLabel === input.environmentLabel &&
    evidence.webOrigin === input.webOrigin &&
    evidence.backendOrigin === input.backendOrigin &&
    validSha256(evidence.blueprintSha256) &&
    SUPPORTED_RENDER_WORKSPACE_PLANS.has(evidence.workspacePlan) &&
    SUPPORTED_RENDER_REGIONS.has(evidence.region) &&
    providerHashes.every(validSha256) &&
    resourceHashes.every(validSha256) &&
    new Set(identityHashes).size === identityHashes.length &&
    evidence.resources.database.name === EXPECTED_DATABASE.name &&
    SUPPORTED_RENDER_DATABASE_PLANS.has(evidence.resources.database.plan) &&
    evidence.resources.backend.name === EXPECTED_BACKEND_NAME &&
    SUPPORTED_RENDER_SERVICE_PLANS.has(evidence.resources.backend.plan) &&
    evidence.resources.web.name === EXPECTED_WEB_NAME &&
    SUPPORTED_RENDER_SERVICE_PLANS.has(evidence.resources.web.plan) &&
    evidence.ingress.rulesSupported === true &&
    evidence.ingress.rulesApplied === true &&
    evidence.ingress.control === "cidr_allowlist" &&
    evidence.ingress.defaultDeny === true &&
    evidence.ingress.scope === "database_backend_web" &&
    validSha256(evidence.ingress.capabilityEvidenceSha256) &&
    operatorCidrsAreSafe(evidence.ingress.operatorCidrs) &&
    Object.entries(REQUIRED_OPERATION_ROLE_LABELS).every(
      ([key, value]) => evidence.operations[key] === value
    ) &&
    /^[a-z0-9][a-z0-9._-]{2,63}$/u.test(evidence.operations.ownerHeldEvidenceLabel) &&
    validSha256(evidence.operations.supportEvidenceSha256) &&
    reviewedDateIsCurrent(evidence.reviewedAt, now);
  if (!coreValid) failures.push("ADMISSION_EVIDENCE");
  if (!identityMatches) failures.push("PROVIDER_IDENTITY");
  if (!evidenceBindingsMatch) failures.push("EVIDENCE_BINDING");
  return failures;
}

function approvedTargetsAreExact(approvedTargets, expectedCount) {
  return (
    exactKeys(approvedTargets, ["contractVersion", "targets"]) &&
    approvedTargets.contractVersion === 1 &&
    Array.isArray(approvedTargets.targets) &&
    approvedTargets.targets.length === expectedCount
  );
}

function blueprintFailures(source, expected) {
  const failures = [];
  const normalized = source.replace(/\r\n/gu, "\n");
  if (blueprintSha256(normalized) !== expected.evidence.blueprintSha256) {
    failures.push("BLUEPRINT_FINGERPRINT");
  }
  if (
    occurrenceCount(normalized, "  - name: caseproof-synthetic-staging-postgres\n") !== 1 ||
    occurrenceCount(normalized, "    name: caseproof-synthetic-staging-backend\n") !== 1 ||
    occurrenceCount(normalized, "    name: caseproof-synthetic-staging-web\n") !== 1
  ) {
    failures.push("BLUEPRINT_RESOURCES");
    return failures;
  }
  const database = databaseBlock(source);
  const backend = serviceBlock(source, EXPECTED_BACKEND_NAME);
  const web = serviceBlock(source, EXPECTED_WEB_NAME);
  if (!database || !backend || !web) return ["BLUEPRINT_RESOURCES"];

  const evidence = expected.evidence;
  const databaseBinding = fromDatabaseBinding(backend, "DATABASE_URL");
  const databaseMatches =
    scalarField(database, "databaseName") === EXPECTED_DATABASE.databaseName &&
    scalarField(database, "user") === EXPECTED_DATABASE.user &&
    scalarField(database, "plan") === evidence.resources.database.plan &&
    scalarField(database, "region") === evidence.region &&
    databaseBinding?.name === EXPECTED_DATABASE.name &&
    databaseBinding?.property === "connectionString";
  if (!databaseMatches) failures.push("BLUEPRINT_DATABASE");

  const resourcesMatch =
    scalarField(backend, "runtime") === "docker" &&
    scalarField(backend, "rootDir") === "sync-backend" &&
    scalarField(backend, "plan") === evidence.resources.backend.plan &&
    scalarField(backend, "region") === evidence.region &&
    scalarField(backend, "healthCheckPath") === "/health" &&
    scalarField(web, "runtime") === "static" &&
    scalarField(web, "rootDir") === "web" &&
    scalarField(web, "plan") === evidence.resources.web.plan &&
    scalarField(web, "staticPublishPath") === "dist";
  if (!resourcesMatch) failures.push("BLUEPRINT_RESOURCES");

  const expectedCidrs = expected.operatorCidrs;
  const ingressLists = [ipAllowList(database), ipAllowList(backend), ipAllowList(web)];
  if (ingressLists.some((list) => !sameOrderedValues(list, expectedCidrs))) {
    failures.push("BLUEPRINT_INGRESS");
  }

  if (
    scalarField(backend, "autoDeploy") !== "false" ||
    scalarField(web, "autoDeploy") !== "false" ||
    hasField(backend, "autoDeployTrigger") ||
    hasField(web, "autoDeployTrigger")
  ) {
    failures.push("BLUEPRINT_AUTODEPLOY");
  }

  const backendProjection = envProjection(backend);
  const webProjection = envProjection(web);
  const externalBackendKeys = ["OIDC_ISSUER", "OIDC_JWKS_URL"];
  const externalWebKeys = ["VITE_OIDC_AUTHORITY", "VITE_OIDC_CLIENT_ID"];
  const expectedBackendValues = {
    ...REQUIRED_BACKEND_VALUES,
    ...REQUIRED_BACKEND_AUTH_VALUES,
    CORS_ORIGIN: expected.webOrigin
  };
  const expectedWebValues = {
    ...REQUIRED_WEB_AUTH_VALUES,
    VITE_API_BASE_URL: expected.backendOrigin,
    VITE_OIDC_REDIRECT_URI: `${expected.webOrigin}/auth/callback`
  };
  if (
    !backendProjection.valid ||
    !webProjection.valid ||
    !exactEnvKeys(backendProjection, expectedBackendValues, ["DATABASE_URL", ...externalBackendKeys]) ||
    !exactEnvKeys(webProjection, expectedWebValues, externalWebKeys) ||
    !exactExternalKeys(backendProjection, externalBackendKeys) ||
    !exactExternalKeys(webProjection, externalWebKeys)
  ) {
    failures.push("BLUEPRINT_ENV");
  }
  const backendEnv = backendProjection.values;
  const webEnv = webProjection.values;
  const originsMatch =
    backendEnv.get("CORS_ORIGIN") === expectedBackendValues.CORS_ORIGIN &&
    webEnv.get("VITE_API_BASE_URL") === expectedWebValues.VITE_API_BASE_URL &&
    webEnv.get("VITE_OIDC_REDIRECT_URI") === expectedWebValues.VITE_OIDC_REDIRECT_URI &&
    web.includes(`connect-src 'self' ${expected.backendOrigin}`);
  if (!originsMatch) failures.push("BLUEPRINT_ORIGINS");

  if (
    Object.entries(REQUIRED_BACKEND_AUTH_VALUES).some(
      ([key, value]) => backendEnv.get(key) !== value
    ) ||
    Object.entries(REQUIRED_WEB_AUTH_VALUES).some(
      ([key, value]) => webEnv.get(key) !== value
    )
  ) {
    failures.push("BLUEPRINT_AUTH");
  }

  if (
    Object.entries(expectedBackendValues).some(
      ([key, value]) => backendEnv.get(key) !== value
    ) ||
    Object.entries(expectedWebValues).some(
      ([key, value]) => webEnv.get(key) !== value
    )
  ) {
    failures.push("BLUEPRINT_RUNTIME");
  }
  return failures;
}

function addFailure(failures, condition, name) {
  if (condition && !failures.includes(name)) failures.push(name);
}

export function validateHostedSyntheticAdmission({
  mode,
  input = {},
  approvedTargets,
  blueprintSource,
  evidence,
  oidcEvidence,
  now = new Date()
}) {
  const failures = [];
  if (mode !== "dormant" && mode !== "admitted") {
    return { ok: false, mode: "invalid", failures: ["PREFLIGHT_MODE"] };
  }

  if (mode === "dormant") {
    const oidcResult = validateProviderNeutralOidcAdmission({
      mode: "dormant",
      evidence: oidcEvidence
    });
    failures.push(...oidcResult.failures);
    addFailure(failures, !approvedTargetsAreExact(approvedTargets, 0), "APPROVED_TARGETS");
    addFailure(failures, input.hostedApproved === true, "HOSTED_APPROVED");
    addFailure(failures, !dormantEvidenceIsExact(evidence), "ADMISSION_EVIDENCE");
    if (dormantEvidenceIsExact(evidence)) {
      failures.push(
        ...blueprintFailures(blueprintSource, {
          webOrigin: DORMANT_WEB_ORIGIN,
          backendOrigin: DORMANT_BACKEND_ORIGIN,
          operatorCidrs: [],
          evidence
        })
      );
    }
    return { ok: failures.length === 0, mode, failures: [...new Set(failures)] };
  }

  addFailure(failures, !approvedTargetsAreExact(approvedTargets, 1), "APPROVED_TARGETS");
  const oidcResult = validateProviderNeutralOidcAdmission({
    mode: "admitted",
    evidence: oidcEvidence,
    input: input.oidc,
    expectedWebOrigin: input.webOrigin
  });
  failures.push(...oidcResult.failures);
  failures.push(...admittedEvidenceFailures(evidence, input, now));

  const targetResult = validateApprovedHostedSyntheticTarget(input, approvedTargets, {
    hostedApproved: "HOSTED_APPROVED",
    environmentLabel: "ENVIRONMENT_LABEL",
    webOrigin: "WEB_ORIGIN",
    backendOrigin: "BACKEND_ORIGIN",
    targetSeparation: "TARGET_SEPARATION",
    approvedTargets: "APPROVED_TARGETS"
  });
  for (const failure of targetResult.failures) addFailure(failures, true, failure.name);

  if (evidenceShapeIsExact(evidence) && operatorCidrsAreSafe(evidence.ingress.operatorCidrs)) {
    failures.push(
      ...blueprintFailures(blueprintSource, {
        webOrigin: targetResult.webUrl?.origin,
        backendOrigin: targetResult.backendUrl?.origin,
        operatorCidrs: evidence.ingress.operatorCidrs,
        evidence
      })
    );
  }
  return { ok: failures.length === 0, mode, failures: [...new Set(failures)] };
}

function trueValue(value) {
  return trim(value).toLowerCase() === "true";
}

function fixedOutput(result) {
  const lines = [
    "CASEPROOF_HOSTED_ADMISSION_PREFLIGHT",
    `MODE=${result.mode.toUpperCase()}`,
    `DECISION=${result.ok ? "PASS" : "BLOCKED"}`
  ];
  if (!result.ok) {
    lines.push(`REASONS=${[...new Set(result.failures)].sort().join(",")}`);
  }
  return lines;
}

export async function main(
  argv = process.argv.slice(2),
  env = process.env,
  options = {}
) {
  const write = options.write ?? ((line) => console.log(line));
  if (
    argv.length !== 1 ||
    !["--expect-dormant", "--require-admitted"].includes(argv[0])
  ) {
    for (const line of fixedOutput({ ok: false, mode: "invalid", failures: ["PREFLIGHT_MODE"] })) {
      write(line);
    }
    return 2;
  }

  let approvedTargets;
  let blueprintSource;
  let evidence;
  let oidcEvidence;
  try {
    const read = options.readFile ?? readFile;
    const targetsPath = options.targetsPath ?? CASEPROOF_HOSTED_TARGETS_PATH;
    const blueprintPath = options.blueprintPath ?? CASEPROOF_HOSTED_BLUEPRINT_PATH;
    const evidencePath = options.evidencePath ?? CASEPROOF_HOSTED_ADMISSION_EVIDENCE_PATH;
    const oidcEvidencePath = options.oidcEvidencePath ?? CASEPROOF_OIDC_ADMISSION_EVIDENCE_PATH;
    approvedTargets = JSON.parse(await read(targetsPath, "utf8"));
    blueprintSource = await read(blueprintPath, "utf8");
    evidence = JSON.parse(await read(evidencePath, "utf8"));
    oidcEvidence = JSON.parse(await read(oidcEvidencePath, "utf8"));
  } catch {
    for (const line of fixedOutput({ ok: false, mode: "invalid", failures: ["PREFLIGHT_INPUT"] })) {
      write(line);
    }
    return 2;
  }

  const mode = argv[0] === "--expect-dormant" ? "dormant" : "admitted";
  const result = validateHostedSyntheticAdmission({
    mode,
    input: {
      hostedApproved: trueValue(env.CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED),
      environmentLabel: trim(env.CASEPROOF_SYNTHETIC_STAGING_LABEL),
      webOrigin: trim(env.CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN),
      backendOrigin: trim(env.CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN),
      providerIds: Object.fromEntries(
        Object.values(PROVIDER_ID_ENV_KEYS).map((key) => [key, trim(env[key])])
      ),
      evidenceBindings: Object.fromEntries(
        Object.values(EVIDENCE_BINDING_ENV_KEYS).map((key) => [key, trim(env[key])])
      ),
      oidc: Object.fromEntries(
        Object.entries(CASEPROOF_OIDC_ADMISSION_ENV_KEYS).map(([key, envKey]) => [key, trim(env[envKey])])
      )
    },
    approvedTargets,
    blueprintSource,
    evidence,
    oidcEvidence,
    now: options.now ?? new Date()
  });
  for (const line of fixedOutput(result)) write(line);
  return result.ok ? 0 : 2;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      console.error("CASEPROOF_HOSTED_ADMISSION_PREFLIGHT\nMODE=INVALID\nDECISION=BLOCKED\nREASONS=PREFLIGHT_INPUT");
      process.exitCode = 2;
    });
}
