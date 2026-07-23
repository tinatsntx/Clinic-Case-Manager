import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const blueprintPath = resolve(repoRoot, "deploy/render/web-sync-caseproof-synthetic-staging.yaml");

type EnvEntry = {
  key: string;
  value?: string;
  sync?: string;
  fromDatabaseName?: string;
  fromDatabaseProperty?: string;
};

function readBlueprint(): string {
  return readFileSync(blueprintPath, "utf8");
}

function blockForService(source: string, name: string): string {
  const start = source.indexOf(`  - type: web\n    name: ${name}\n`);
  expect(start, `${name} service should exist`).toBeGreaterThanOrEqual(0);
  const afterStart = source.slice(start);
  const nextService = afterStart.search(/\n  - type: web\n/u);
  return nextService === -1 ? afterStart : afterStart.slice(0, nextService);
}

function envEntries(serviceBlock: string): Map<string, EnvEntry> {
  const envStart = serviceBlock.indexOf("\n    envVars:\n");
  expect(envStart, "service should define envVars").toBeGreaterThanOrEqual(0);
  const envSource = serviceBlock.slice(envStart + "\n    envVars:\n".length);
  const lines = envSource.split(/\r?\n/u);
  const entries = new Map<string, EnvEntry>();
  let current: EnvEntry | undefined;

  for (const line of lines) {
    const keyMatch = line.match(/^      - key: ([A-Z0-9_]+)$/u);
    if (keyMatch) {
      current = { key: keyMatch[1] };
      entries.set(current.key, current);
      continue;
    }
    if (!current) {
      continue;
    }
    const valueMatch = line.match(/^        value: (.+)$/u);
    const syncMatch = line.match(/^        sync: (.+)$/u);
    const databaseNameMatch = line.match(/^          name: (.+)$/u);
    const databasePropertyMatch = line.match(/^          property: (.+)$/u);
    if (valueMatch) current.value = valueMatch[1].trim();
    if (syncMatch) current.sync = syncMatch[1].trim();
    if (databaseNameMatch) current.fromDatabaseName = databaseNameMatch[1].trim();
    if (databasePropertyMatch) current.fromDatabaseProperty = databasePropertyMatch[1].trim();
  }

  return entries;
}

function expectValue(entries: Map<string, EnvEntry>, key: string, value: string): void {
  expect(entries.get(key)?.value, key).toBe(value);
}

describe("dormant hosted CaseProof synthetic Render Blueprint", () => {
  it("keeps the Blueprint synthetic-only, dormant, and independently named", () => {
    const source = readBlueprint();
    const resourceNames = [
      ...Array.from(source.matchAll(/^  - name: ([a-z0-9-]+)$/gmu), (match) => match[1]),
      ...Array.from(source.matchAll(/^    name: ([a-z0-9-]+)$/gmu), (match) => match[1])
    ];

    for (const name of [
      "caseproof-synthetic-staging-postgres",
      "caseproof-synthetic-staging-backend",
      "caseproof-synthetic-staging-web"
    ]) {
      expect(resourceNames).toContain(name);
      expect(name).toContain("caseproof-synthetic-staging");
    }
    expect(new Set(resourceNames).size).toBe(resourceNames.length);
    expect(source.match(/plan: free/g)).toHaveLength(3);
    expect(source.match(/autoDeploy: false/g)).toHaveLength(2);
    expect(source.match(/ipAllowList: \[\]/g)).toHaveLength(3);
    expect(source.toLowerCase()).toContain("dormant");
    expect(source.toLowerCase()).toContain("public ingress is also deny-all");
    expect(source.toLowerCase()).toContain("explicitly approved cidrs");
    for (const phrase of ["synthetic-only", "no phi", "no production", "no sending", "no uploads", "no public sharing", "no ai", "explicit protected action"]) {
      expect(source.toLowerCase()).toContain(phrase);
    }
    expect(source).not.toMatch(/(?:\bcurl\b|\brender\s+api\b|\bdeploy\s+--\b)/iu);
  });

  it("pins the isolated database and hosted backend posture", () => {
    const source = readBlueprint();
    const database = source.match(/  - name: caseproof-synthetic-staging-postgres[\s\S]*?(?=\nservices:)/u)?.[0] ?? "";
    const backend = envEntries(blockForService(source, "caseproof-synthetic-staging-backend"));

    expect(database).toContain("databaseName: caseproof_synthetic_staging");
    expect(database).toContain("user: caseproof_synthetic_staging");
    expectValue(backend, "NODE_ENV", "staging");
    expectValue(backend, "PORT", '"8788"');
    expectValue(backend, "DEV_AUTH_ENABLED", '"false"');
    expectValue(backend, "AUTH_MODE", "oidc");
    expectValue(backend, "SYNTHETIC_OIDC_IDP_ENABLED", '"true"');
    expectValue(backend, "SYNTHETIC_OIDC_CLIENT_ID", "ccm-caseproof-synthetic-staging-web");
    expectValue(backend, "OIDC_AUDIENCE", "ccm-caseproof-synthetic-staging-api");
    expectValue(backend, "OIDC_MFA_CLAIM", "amr");
    expectValue(backend, "OIDC_REQUIRED_MFA_VALUE", "mfa");
    expectValue(backend, "CASEPROOF_SYNTHETIC_STAGING_ENABLED", '"true"');
    expectValue(backend, "CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED", '"false"');
    expectValue(backend, "CASEPROOF_SYNTHETIC_STAGING_PROFILE", "hosted_synthetic");
    expectValue(backend, "CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED", '"true"');
    expectValue(backend, "CASEPROOF_SYNTHETIC_STAGING_DATABASE_ISOLATION_CONFIRMED", '"true"');
    expectValue(backend, "CASEPROOF_ACCOUNTS_ENABLED", '"true"');
    expectValue(backend, "CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED", '"true"');
    expectValue(backend, "CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED", '"true"');
    expectValue(backend, "CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED", '"true"');
    expectValue(backend, "SEED_SYNTHETIC_DATA", '"true"');
    expect(backend.get("DATABASE_URL")).toMatchObject({
      fromDatabaseName: "caseproof-synthetic-staging-postgres",
      fromDatabaseProperty: "connectionString"
    });
  });

  it("pins one coherent non-secret origin set and the monorepo publish path", () => {
    const source = readBlueprint();
    const webBlock = blockForService(source, "caseproof-synthetic-staging-web");
    const backend = envEntries(blockForService(source, "caseproof-synthetic-staging-backend"));
    const web = envEntries(webBlock);

    expectValue(backend, "CORS_ORIGIN", "https://caseproof-synthetic-staging-web.onrender.com");
    expectValue(
      backend,
      "OIDC_ISSUER",
      "https://caseproof-synthetic-staging-backend.onrender.com/synthetic-oidc"
    );
    expectValue(
      backend,
      "OIDC_JWKS_URL",
      "https://caseproof-synthetic-staging-backend.onrender.com/synthetic-oidc/jwks"
    );
    expectValue(
      backend,
      "SYNTHETIC_OIDC_REDIRECT_URI",
      "https://caseproof-synthetic-staging-web.onrender.com/auth/callback"
    );
    expectValue(
      web,
      "VITE_API_BASE_URL",
      "https://caseproof-synthetic-staging-backend.onrender.com"
    );
    expectValue(
      web,
      "VITE_OIDC_AUTHORITY",
      "https://caseproof-synthetic-staging-backend.onrender.com/synthetic-oidc"
    );
    expectValue(
      web,
      "VITE_OIDC_REDIRECT_URI",
      "https://caseproof-synthetic-staging-web.onrender.com/auth/callback"
    );
    expect(webBlock).toContain("rootDir: web");
    expect(webBlock).toContain("staticPublishPath: dist");
    expect(webBlock).not.toContain("staticPublishPath: web/dist");
    expect(source).toContain(
      "connect-src 'self' https://caseproof-synthetic-staging-backend.onrender.com"
    );
    expect(source).not.toMatch(/__CASEPROOF_[A-Z0-9_]+__/u);
    expect(source).not.toMatch(/cliniccasemanager\.app|microsoftonline\.com|prod-rehearsal|phi-production/iu);
  });

  it("keeps every established risky runtime feature explicitly false", () => {
    const backend = envEntries(blockForService(readBlueprint(), "caseproof-synthetic-staging-backend"));
    const disabledFlags = [
      "IPHONE_BACKUP_IMPORT_ENABLED",
      "IPHONE_IMPORT_SESSION_ENABLED",
      "IPHONE_BIDIRECTIONAL_SYNC_ENABLED",
      "LAB_WORKLOG_SYNC_ENABLED",
      "LAB_WORKLOG_IMPORT_ENABLED",
      "LAB_WORKLOG_IMPORT_SESSION_ENABLED",
      "EXECUTIVE_REPORT_API_ENABLED",
      "BACKEND_EXPORT_ENABLED",
      "DOCTOR_CONTACT_SYNC_ENABLED",
      "PENDING_REVIEW_SYNC_ENABLED",
      "PATIENT_SYNC_ENABLED",
      "TASK_ITEM_SYNC_ENABLED",
      "OPERATIONAL_ASSET_SYNC_ENABLED",
      "CASEPROOF_EXTERNAL_EXCHANGE_ENABLED",
      "AI_EXTRACT_ENABLED",
      "OIDC_AUTH_DIAGNOSTICS_ENABLED"
    ];

    for (const key of disabledFlags) {
      expectValue(backend, key, '"false"');
    }
    expectValue(backend, "CASEPROOF_LAB_DIRECTORY_ENABLED", '"true"');
  });

  it("keeps static web OIDC/trial settings non-secret and synthetic", () => {
    const web = envEntries(blockForService(readBlueprint(), "caseproof-synthetic-staging-web"));

    expectValue(web, "VITE_DEV_AUTH_ENABLED", '"false"');
    expectValue(web, "VITE_AUTH_MODE", "oidc");
    expectValue(web, "VITE_OIDC_CLIENT_ID", "ccm-caseproof-synthetic-staging-web");
    expectValue(web, "VITE_OIDC_AUDIENCE", "ccm-caseproof-synthetic-staging-api");
    for (const unsupportedClientGate of [
      "VITE_CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED",
      "VITE_CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED",
      "VITE_CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED",
      "VITE_CASEPROOF_SYNTHETIC_STAGING_ENABLED"
    ]) {
      expect(web.has(unsupportedClientGate), unsupportedClientGate).toBe(false);
    }
    expect(readBlueprint()).toContain("name: Content-Security-Policy");
    expect(readBlueprint()).not.toMatch(/(?:OPENAI_API_KEY|AI_PROXY_BEARER_TOKEN|SYNC_API_TOKEN|PASSWORD|SECRET)\n\s+value:/iu);
  });

  it("is a static, side-effect-free guard", () => {
    const testSource = readFileSync(resolve(repoRoot, "sync-backend/tests/caseproofHostedSyntheticRenderBlueprint.test.ts"), "utf8");
    expect(testSource).not.toMatch(/from\s+["']\.\.\/src\//u);
    expect(testSource).toMatch(/^import \{ readFileSync \} from "node:fs";/mu);
    expect(testSource).toMatch(/^import \{ resolve \} from "node:path";/mu);
  });
});
