import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

function adjacentPath(relativePath) {
  try {
    return fileURLToPath(new URL(relativePath, import.meta.url));
  } catch {
    return resolve(process.cwd(), relativePath);
  }
}

export const TESTER_BLUEPRINT_PATH = adjacentPath(
  "../deploy/render/web-sync-caseproof-synthetic-tester.yaml"
);
export const TESTER_EVIDENCE_PATH = adjacentPath(
  "../deploy/caseproof-synthetic-tester-admission-evidence.json"
);

const EXPECTED = Object.freeze({
  environmentLabel: "caseproof-synthetic-tester",
  webOrigin: "https://caseproof-synthetic-tester-web.onrender.com",
  backendOrigin: "https://caseproof-synthetic-tester-backend.onrender.com"
});

const REQUIRED_PAIRS = Object.freeze({
  NODE_ENV: "production",
  DEV_AUTH_ENABLED: "false",
  AUTH_MODE: "oidc",
  CORS_ORIGIN: EXPECTED.webOrigin,
  OIDC_AUDIENCE: "ccm-caseproof-synthetic-tester-api",
  OIDC_USER_ID_CLAIM: "sub",
  OIDC_EMAIL_CLAIM: "email",
  OIDC_ROLE_CLAIM: "ccm_role",
  OIDC_MFA_CLAIM: "amr",
  OIDC_REQUIRED_MFA_VALUE: "mfa",
  OIDC_AUTH_DIAGNOSTICS_ENABLED: "false",
  SYNTHETIC_OIDC_IDP_ENABLED: "false",
  RUN_MIGRATIONS_ON_START: "false",
  SEED_SYNTHETIC_DATA: "false",
  CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED: "true",
  CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TESTER_ENABLED: "false",
  AI_PROXY_URL: "https://clinic-case-manager-ai-proxy.onrender.com",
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
  CASEPROOF_ACCOUNTS_ENABLED: "false",
  CASEPROOF_LAB_DIRECTORY_ENABLED: "false",
  CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "false",
  CASEPROOF_PACKET_READINESS_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "false",
  CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED: "false",
  CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "false",
  CASEPROOF_SYNTHETIC_STAGING_ENABLED: "false",
  CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "false",
  AI_EXTRACT_ENABLED: "false",
  VITE_API_BASE_URL: EXPECTED.backendOrigin,
  VITE_DEV_AUTH_ENABLED: "false",
  VITE_AUTH_MODE: "oidc",
  VITE_CASEPROOF_BROWSER_DEMO_ENABLED: "false",
  VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "false",
  VITE_CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED: "true",
  VITE_OIDC_REDIRECT_URI: `${EXPECTED.webOrigin}/auth/callback`,
  VITE_OIDC_SCOPE: "openid profile email",
  VITE_OIDC_AUDIENCE: "ccm-caseproof-synthetic-tester-api"
});

function normalized(source) {
  return typeof source === "string" ? source.replace(/\r\n/gu, "\n") : "";
}

function sha256(source) {
  return createHash("sha256").update(normalized(source), "utf8").digest("hex");
}

function count(source, fragment) {
  return normalized(source).split(fragment).length - 1;
}

function hasExactEnvPair(source, key, value) {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const pattern = new RegExp(
    `^      - key: ${key}\\n        value: (?:"${escaped}"|${escaped})$`,
    "gmu"
  );
  return [...normalized(source).matchAll(pattern)].length === 1;
}

function exactEvidence(evidence, blueprintSource) {
  return Boolean(
    evidence &&
      Object.keys(evidence).sort().join(",") ===
        [
          "auth",
          "backendOrigin",
          "blueprintSha256",
          "contractVersion",
          "dataBoundary",
          "environmentLabel",
          "ingress",
          "provider",
          "providerReady",
          "reviewedAt",
          "status",
          "webOrigin"
        ].sort().join(",") &&
      evidence.contractVersion === 1 &&
      evidence.status === "dormant" &&
      evidence.dataBoundary === "synthetic_fixture_only" &&
      evidence.environmentLabel === EXPECTED.environmentLabel &&
      evidence.webOrigin === EXPECTED.webOrigin &&
      evidence.backendOrigin === EXPECTED.backendOrigin &&
      evidence.blueprintSha256 === sha256(blueprintSource) &&
      evidence.provider === "render" &&
      evidence.providerReady === false &&
      evidence.reviewedAt === null &&
      JSON.stringify(evidence.ingress) ===
        JSON.stringify({
          control: "cidr_allowlist",
          defaultDeny: true,
          scope: "backend_web",
          rulesReviewed: false,
          operatorCidrs: []
        }) &&
      JSON.stringify(evidence.auth) ===
        JSON.stringify({
          mode: "oidc",
          devAuthEnabled: false,
          syntheticIdpEnabled: false,
          roleClaim: "ccm_role",
          roleShape: "exactly_one_scalar",
          allowedRoles: ["caseproof_tester"],
          mfaClaim: "amr",
          mfaRequiredValue: "mfa",
          providerConfigurationSha256: null
        })
  );
}

function validRestrictedCidr(value) {
  if (typeof value !== "string" || value === "0.0.0.0/0" || value === "::/0") return false;
  const [address, prefixText, extra] = value.split("/");
  const family = isIP(address);
  const prefix = Number(prefixText);
  return !extra && (family === 4 || family === 6) && Number.isInteger(prefix) &&
    prefix >= 0 && prefix <= (family === 4 ? 32 : 128);
}

function exactAdmittedEvidence(evidence, blueprintSource) {
  const providerHash = evidence?.auth?.providerConfigurationSha256;
  const cidrs = evidence?.ingress?.operatorCidrs;
  return Boolean(
    evidence &&
      Object.keys(evidence).sort().join(",") ===
        [
          "auth",
          "backendOrigin",
          "blueprintSha256",
          "contractVersion",
          "dataBoundary",
          "environmentLabel",
          "ingress",
          "provider",
          "providerReady",
          "reviewedAt",
          "status",
          "webOrigin"
        ].sort().join(",") &&
      evidence.contractVersion === 1 &&
      evidence.status === "admitted" &&
      evidence.dataBoundary === "synthetic_fixture_only" &&
      evidence.environmentLabel === EXPECTED.environmentLabel &&
      evidence.webOrigin === EXPECTED.webOrigin &&
      evidence.backendOrigin === EXPECTED.backendOrigin &&
      evidence.blueprintSha256 === sha256(blueprintSource) &&
      evidence.provider === "render" &&
      evidence.providerReady === true &&
      typeof evidence.reviewedAt === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(evidence.reviewedAt) &&
      !Number.isNaN(Date.parse(evidence.reviewedAt)) &&
      Array.isArray(cidrs) &&
      cidrs.length > 0 &&
      new Set(cidrs).size === cidrs.length &&
      cidrs.every(validRestrictedCidr) &&
      JSON.stringify(evidence.ingress) ===
        JSON.stringify({
          control: "cidr_allowlist",
          defaultDeny: true,
          scope: "backend_web",
          rulesReviewed: true,
          operatorCidrs: cidrs
        }) &&
      typeof providerHash === "string" &&
      /^[a-f0-9]{64}$/u.test(providerHash) &&
      JSON.stringify(evidence.auth) ===
        JSON.stringify({
          mode: "oidc",
          devAuthEnabled: false,
          syntheticIdpEnabled: false,
          roleClaim: "ccm_role",
          roleShape: "exactly_one_scalar",
          allowedRoles: ["caseproof_tester"],
          mfaClaim: "amr",
          mfaRequiredValue: "mfa",
          providerConfigurationSha256: providerHash
        })
  );
}

function protectedInputsAreExact(blueprintSource) {
  return [
    "OIDC_ISSUER",
    "OIDC_JWKS_URL",
    "CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN",
    "VITE_OIDC_AUTHORITY",
    "VITE_OIDC_CLIENT_ID"
  ].every((key) => count(blueprintSource, `      - key: ${key}\n        sync: false\n`) === 1);
}

function serviceAllowlistSources(blueprintSource, serviceName) {
  const source = normalized(blueprintSource);
  const marker = `    name: ${serviceName}\n`;
  const start = source.indexOf(marker);
  if (start < 0) return [];
  const next = source.indexOf("\n  - type: ", start + marker.length);
  const section = source.slice(start, next < 0 ? source.length : next);
  return [...section.matchAll(/^      - source: (.+)$/gmu)].map((match) => match[1]);
}

export function validateDormantSyntheticTesterAdmission({ blueprintSource, evidence }) {
  const failures = [];
  if (!exactEvidence(evidence, blueprintSource)) failures.push("ADMISSION_EVIDENCE");
  if (
    count(blueprintSource, "    name: caseproof-synthetic-tester-backend\n") !== 1 ||
    count(blueprintSource, "    name: caseproof-synthetic-tester-web\n") !== 1 ||
    count(blueprintSource, "  - name: caseproof-synthetic-tester-db\n") !== 0 ||
    count(blueprintSource, "    ipAllowList: []\n") !== 2 ||
    count(blueprintSource, "    autoDeploy: false\n") !== 2
  ) {
    failures.push("BLUEPRINT_RESOURCES");
  }
  if (Object.entries(REQUIRED_PAIRS).some(([key, value]) => !hasExactEnvPair(blueprintSource, key, value))) {
    failures.push("BLUEPRINT_RUNTIME");
  }
  for (const key of [
    "OIDC_ISSUER",
    "OIDC_JWKS_URL",
    "CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN",
    "VITE_OIDC_AUTHORITY",
    "VITE_OIDC_CLIENT_ID"
  ]) {
    if (count(blueprintSource, `      - key: ${key}\n        sync: false\n`) !== 1) {
      failures.push("BLUEPRINT_SECRETS");
      break;
    }
  }
  if (
    normalized(blueprintSource).includes("      - key: DATABASE_URL\n") ||
    normalized(blueprintSource).includes("fromDatabase:") ||
    normalized(blueprintSource).includes("autoDeploy: true") ||
    normalized(blueprintSource).includes("0.0.0.0/0")
  ) {
    failures.push("BLUEPRINT_BOUNDARY");
  }
  const unique = [...new Set(failures)].sort();
  return { ok: unique.length === 0, mode: "dormant", failures: unique };
}

export function validateAdmittedSyntheticTesterAdmission({ blueprintSource, evidence }) {
  const failures = [];
  if (!exactAdmittedEvidence(evidence, blueprintSource)) failures.push("ADMISSION_EVIDENCE");
  const cidrs = Array.isArray(evidence?.ingress?.operatorCidrs) ? evidence.ingress.operatorCidrs : [];
  const backendAllowlist = serviceAllowlistSources(
    blueprintSource,
    "caseproof-synthetic-tester-backend"
  );
  const webAllowlist = serviceAllowlistSources(
    blueprintSource,
    "caseproof-synthetic-tester-web"
  );
  if (
    count(blueprintSource, "    name: caseproof-synthetic-tester-backend\n") !== 1 ||
    count(blueprintSource, "    name: caseproof-synthetic-tester-web\n") !== 1 ||
    count(blueprintSource, "  - name: caseproof-synthetic-tester-db\n") !== 0 ||
    count(blueprintSource, "    ipAllowList:\n") !== 2 ||
    count(blueprintSource, "    ipAllowList: []\n") !== 0 ||
    count(blueprintSource, "    autoDeploy: false\n") !== 2 ||
    JSON.stringify(backendAllowlist) !== JSON.stringify(cidrs) ||
    JSON.stringify(webAllowlist) !== JSON.stringify(cidrs)
  ) {
    failures.push("BLUEPRINT_RESOURCES");
  }
  const admittedPairs = {
    ...REQUIRED_PAIRS,
    CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true",
    CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
    VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true"
  };
  if (Object.entries(admittedPairs).some(([key, value]) => !hasExactEnvPair(blueprintSource, key, value))) {
    failures.push("BLUEPRINT_RUNTIME");
  }
  if (!protectedInputsAreExact(blueprintSource)) failures.push("BLUEPRINT_SECRETS");
  if (
    normalized(blueprintSource).includes("      - key: DATABASE_URL\n") ||
    normalized(blueprintSource).includes("fromDatabase:") ||
    normalized(blueprintSource).includes("autoDeploy: true") ||
    normalized(blueprintSource).includes("0.0.0.0/0") ||
    normalized(blueprintSource).includes("::/0")
  ) {
    failures.push("BLUEPRINT_BOUNDARY");
  }
  const unique = [...new Set(failures)].sort();
  return { ok: unique.length === 0, mode: "admitted", failures: unique };
}

export async function main(argv = process.argv.slice(2), options = {}) {
  const write = options.write ?? ((line) => console.log(line));
  if (argv.length !== 1 || !["--expect-dormant", "--expect-admitted"].includes(argv[0])) {
    write("CASEPROOF_SYNTHETIC_TESTER_ADMISSION");
    write("MODE=INVALID");
    write("DECISION=BLOCKED");
    write("REASONS=PREFLIGHT_MODE");
    return 2;
  }
  try {
    const read = options.readFile ?? readFile;
    const blueprintSource = await read(options.blueprintPath ?? TESTER_BLUEPRINT_PATH, "utf8");
    const evidence = JSON.parse(await read(options.evidencePath ?? TESTER_EVIDENCE_PATH, "utf8"));
    const result = argv[0] === "--expect-admitted"
      ? validateAdmittedSyntheticTesterAdmission({ blueprintSource, evidence })
      : validateDormantSyntheticTesterAdmission({ blueprintSource, evidence });
    write("CASEPROOF_SYNTHETIC_TESTER_ADMISSION");
    write(`MODE=${result.mode.toUpperCase()}`);
    write(`DECISION=${result.ok ? "PASS" : "BLOCKED"}`);
    if (!result.ok) write(`REASONS=${result.failures.join(",")}`);
    return result.ok ? 0 : 1;
  } catch {
    write("CASEPROOF_SYNTHETIC_TESTER_ADMISSION");
    write("MODE=INVALID");
    write("DECISION=BLOCKED");
    write("REASONS=PREFLIGHT_INPUT");
    return 2;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = await main();
}
