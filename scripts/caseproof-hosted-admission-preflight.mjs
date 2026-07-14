import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CASEPROOF_HOSTED_TARGETS_PATH,
  isPublicCaseProofAddress,
  validateApprovedHostedSyntheticTarget
} from "./caseproof-hosted-synthetic-target.mjs";

const DORMANT_ENVIRONMENT_LABEL = "caseproof-synthetic-staging";
const DORMANT_WEB_ORIGIN = "https://caseproof-synthetic-staging-web.onrender.com";
const DORMANT_BACKEND_ORIGIN = "https://caseproof-synthetic-staging-backend.onrender.com";
const MAX_OPERATOR_CIDRS = 8;

const REQUIRED_BACKEND_VALUES = Object.freeze({
  NODE_ENV: "staging",
  DEV_AUTH_ENABLED: "false",
  AUTH_MODE: "oidc",
  SYNTHETIC_OIDC_IDP_ENABLED: "true",
  CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
  CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
  CASEPROOF_SYNTHETIC_STAGING_DATABASE_ISOLATION_CONFIRMED: "true",
  CASEPROOF_SYNTHETIC_STAGING_ENABLED: "true",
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
  CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "false",
  AI_EXTRACT_ENABLED: "false"
});

const REQUIRED_BACKEND_AUTH_VALUES = Object.freeze({
  AUTH_MODE: "oidc",
  OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
  OIDC_USER_ID_CLAIM: "sub",
  OIDC_EMAIL_CLAIM: "email",
  OIDC_ROLE_CLAIM: "ccm_role",
  OIDC_MFA_CLAIM: "amr",
  OIDC_REQUIRED_MFA_VALUE: "mfa",
  SYNTHETIC_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web"
});

const REQUIRED_WEB_AUTH_VALUES = Object.freeze({
  VITE_DEV_AUTH_ENABLED: "false",
  VITE_AUTH_MODE: "oidc",
  VITE_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web",
  VITE_OIDC_SCOPE: "openid profile email",
  VITE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api"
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
  const seenKeys = new Set();
  let valid = true;
  if (!block) return { values, valid: false };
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
    }
  }
  return { values, valid };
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
  if (
    occurrenceCount(normalized, "  - name: caseproof-synthetic-staging-postgres\n") !== 1 ||
    occurrenceCount(normalized, "    name: caseproof-synthetic-staging-backend\n") !== 1 ||
    occurrenceCount(normalized, "    name: caseproof-synthetic-staging-web\n") !== 1
  ) {
    return ["BLUEPRINT_RESOURCES"];
  }
  const database = databaseBlock(source);
  const backend = serviceBlock(source, "caseproof-synthetic-staging-backend");
  const web = serviceBlock(source, "caseproof-synthetic-staging-web");
  if (!database || !backend || !web) return ["BLUEPRINT_RESOURCES"];

  const expectedCidrs = expected.operatorCidrs;
  const ingressLists = [ipAllowList(database), ipAllowList(backend), ipAllowList(web)];
  if (ingressLists.some((list) => !sameOrderedValues(list, expectedCidrs))) {
    failures.push("BLUEPRINT_INGRESS");
  }

  if (
    !backend.includes("    autoDeploy: false") ||
    !web.includes("    autoDeploy: false")
  ) {
    failures.push("BLUEPRINT_AUTODEPLOY");
  }

  const backendProjection = envProjection(backend);
  const webProjection = envProjection(web);
  if (!backendProjection.valid || !webProjection.valid) {
    failures.push("BLUEPRINT_ENV");
  }
  const backendEnv = backendProjection.values;
  const webEnv = webProjection.values;
  const originsMatch =
    backendEnv.get("CORS_ORIGIN") === expected.webOrigin &&
    backendEnv.get("OIDC_ISSUER") === `${expected.backendOrigin}/synthetic-oidc` &&
    backendEnv.get("OIDC_JWKS_URL") === `${expected.backendOrigin}/synthetic-oidc/jwks` &&
    backendEnv.get("SYNTHETIC_OIDC_REDIRECT_URI") === `${expected.webOrigin}/auth/callback` &&
    webEnv.get("VITE_API_BASE_URL") === expected.backendOrigin &&
    webEnv.get("VITE_OIDC_AUTHORITY") === `${expected.backendOrigin}/synthetic-oidc` &&
    webEnv.get("VITE_OIDC_REDIRECT_URI") === `${expected.webOrigin}/auth/callback` &&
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
    Object.entries(REQUIRED_BACKEND_VALUES).some(
      ([key, value]) => backendEnv.get(key) !== value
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
  blueprintSource
}) {
  const failures = [];
  if (mode !== "dormant" && mode !== "admitted") {
    return { ok: false, mode: "invalid", failures: ["PREFLIGHT_MODE"] };
  }

  if (mode === "dormant") {
    addFailure(failures, !approvedTargetsAreExact(approvedTargets, 0), "APPROVED_TARGETS");
    addFailure(failures, input.hostedApproved === true, "HOSTED_APPROVED");
    addFailure(failures, input.ingressRulesConfirmed === true, "INGRESS_RULES_CONFIRMED");
    addFailure(
      failures,
      Array.isArray(input.operatorCidrs) && input.operatorCidrs.length > 0,
      "OPERATOR_CIDRS"
    );
    failures.push(
      ...blueprintFailures(blueprintSource, {
        webOrigin: DORMANT_WEB_ORIGIN,
        backendOrigin: DORMANT_BACKEND_ORIGIN,
        operatorCidrs: []
      })
    );
    return { ok: failures.length === 0, mode, failures: [...new Set(failures)] };
  }

  addFailure(failures, !approvedTargetsAreExact(approvedTargets, 1), "APPROVED_TARGETS");
  addFailure(failures, input.ingressRulesConfirmed !== true, "INGRESS_RULES_CONFIRMED");
  addFailure(failures, !operatorCidrsAreSafe(input.operatorCidrs), "OPERATOR_CIDRS");

  const targetResult = validateApprovedHostedSyntheticTarget(input, approvedTargets, {
    hostedApproved: "HOSTED_APPROVED",
    environmentLabel: "ENVIRONMENT_LABEL",
    webOrigin: "WEB_ORIGIN",
    backendOrigin: "BACKEND_ORIGIN",
    targetSeparation: "TARGET_SEPARATION",
    approvedTargets: "APPROVED_TARGETS"
  });
  for (const failure of targetResult.failures) addFailure(failures, true, failure.name);

  if (operatorCidrsAreSafe(input.operatorCidrs)) {
    failures.push(
      ...blueprintFailures(blueprintSource, {
        webOrigin: targetResult.webUrl?.origin,
        backendOrigin: targetResult.backendUrl?.origin,
        operatorCidrs: input.operatorCidrs
      })
    );
  }
  return { ok: failures.length === 0, mode, failures: [...new Set(failures)] };
}

function trueValue(value) {
  return trim(value).toLowerCase() === "true";
}

function parseOperatorCidrs(value) {
  if (!trim(value)) return [];
  const parsed = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new Error("operator_cidrs_not_array");
  return parsed;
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
  let operatorCidrs;
  try {
    const read = options.readFile ?? readFile;
    const targetsPath = options.targetsPath ?? CASEPROOF_HOSTED_TARGETS_PATH;
    const blueprintPath = options.blueprintPath ?? CASEPROOF_HOSTED_BLUEPRINT_PATH;
    approvedTargets = JSON.parse(await read(targetsPath, "utf8"));
    blueprintSource = await read(blueprintPath, "utf8");
    operatorCidrs = parseOperatorCidrs(
      env.CASEPROOF_SYNTHETIC_STAGING_OPERATOR_CIDRS_JSON
    );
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
      ingressRulesConfirmed: trueValue(
        env.CASEPROOF_SYNTHETIC_STAGING_INGRESS_RULES_CONFIRMED
      ),
      environmentLabel: trim(env.CASEPROOF_SYNTHETIC_STAGING_LABEL),
      webOrigin: trim(env.CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN),
      backendOrigin: trim(env.CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN),
      operatorCidrs
    },
    approvedTargets,
    blueprintSource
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
