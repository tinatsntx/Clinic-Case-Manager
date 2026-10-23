import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

type PreflightModule = typeof import("../../scripts/caseproof-hosted-admission-preflight.mjs");

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const webOrigin = "https://caseproof-synthetic-staging-web.onrender.com";
const backendOrigin = "https://caseproof-synthetic-staging-backend.onrender.com";
const environmentLabel = "caseproof-synthetic-staging";
const safeCidrs = ["8.8.8.8/32", "9.9.9.9/32"];
const today = new Date().toISOString().slice(0, 10);
const providerIds = {
  CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID: "render-workspace-synthetic-staging",
  CASEPROOF_HOSTED_PROVIDER_PROJECT_ID: "render-project-synthetic-staging",
  CASEPROOF_HOSTED_PROVIDER_ENVIRONMENT_ID: "render-environment-synthetic-staging",
  CASEPROOF_HOSTED_PROVIDER_DATABASE_RESOURCE_ID: "render-database-synthetic-staging",
  CASEPROOF_HOSTED_PROVIDER_BACKEND_RESOURCE_ID: "render-backend-synthetic-staging",
  CASEPROOF_HOSTED_PROVIDER_WEB_RESOURCE_ID: "render-web-synthetic-staging"
};
const configurationEvidenceSha256 = sha256("owner-held-render-configuration-evidence-v1");
const supportEvidenceSha256 = sha256("owner-held-support-evidence-v1");
const ingressCapabilityEvidenceSha256 = sha256(
  "owner-held-render-scale-ip-allowlist-capability-evidence-v1"
);
const ownerHeldEvidenceLabel = "caseproof-synthetic-ops-evidence-v1";
const oidcInput = {
  issuer: "https://identity.example.invalid/tenant/v2.0",
  audience: "ccm-caseproof-synthetic-staging-api",
  jwksUrl: "https://identity.example.invalid/tenant/discovery/keys",
  webAuthority: "https://identity.example.invalid/tenant/v2.0",
  clientId: "caseproof-synthetic-staging-web",
  redirectUri: `${webOrigin}/auth/callback`,
  mfaRequiredValue: "mfa",
  configurationEvidenceSha256: sha256("owner-held-external-oidc-configuration-v1")
};
const evidenceBindings = {
  CASEPROOF_HOSTED_CONFIGURATION_EVIDENCE_SHA256: configurationEvidenceSha256,
  CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256: supportEvidenceSha256,
  CASEPROOF_HOSTED_INGRESS_CAPABILITY_EVIDENCE_SHA256:
    ingressCapabilityEvidenceSha256,
  CASEPROOF_HOSTED_OWNER_HELD_EVIDENCE_LABEL: ownerHeldEvidenceLabel
};

async function loadPreflight(): Promise<PreflightModule> {
  return import("../../scripts/caseproof-hosted-admission-preflight.mjs") as Promise<PreflightModule>;
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function ipAllowList(cidrs: readonly string[]): string {
  return cidrs.length === 0
    ? "    ipAllowList: []"
    : [
        "    ipAllowList:",
        ...cidrs.flatMap((cidr, index) => [
          `      - source: ${cidr}`,
          `        description: approved operator egress ${index + 1}`
        ])
      ].join("\n");
}

function blueprint(options: {
  cidrs?: readonly string[];
  web?: string;
  backend?: string;
  backendOverrides?: Readonly<Record<string, string>>;
  backendExtra?: Readonly<Record<string, string>>;
  databaseName?: string;
  databaseBindingName?: string;
  databasePlan?: string;
  backendPlan?: string;
  webPlan?: string;
  region?: string;
  autoDeploy?: string;
  autoDeployTrigger?: string;
} = {}): string {
  const cidrs = options.cidrs ?? [];
  const currentWeb = options.web ?? webOrigin;
  const currentBackend = options.backend ?? backendOrigin;
  const backendValues: Record<string, string> = {
    NODE_ENV: "staging",
    PORT: "8788",
    DEV_AUTH_ENABLED: "false",
    AUTH_MODE: "oidc",
    CORS_ORIGIN: currentWeb,
    OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
    OIDC_USER_ID_CLAIM: "sub",
    OIDC_EMAIL_CLAIM: "email",
    OIDC_ROLE_CLAIM: "ccm_role",
    OIDC_MFA_CLAIM: "amr",
    OIDC_REQUIRED_MFA_VALUE: "mfa",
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
    REQUEST_BODY_LIMIT_BYTES: "5242880",
    ...options.backendOverrides,
    ...options.backendExtra
  };
  const backendEnv = Object.entries(backendValues)
    .map(([key, value]) => `      - key: ${key}\n        value: ${value}`)
    .join("\n");
  const backendExternalEnv = ["OIDC_ISSUER", "OIDC_JWKS_URL"]
    .map((key) => `      - key: ${key}\n        sync: false`)
    .join("\n");
  const autoDeployTrigger = options.autoDeployTrigger
    ? `\n    autoDeployTrigger: ${options.autoDeployTrigger}`
    : "";

  return `databases:
  - name: caseproof-synthetic-staging-postgres
    databaseName: ${options.databaseName ?? "caseproof_synthetic_staging"}
    user: caseproof_synthetic_staging
    plan: ${options.databasePlan ?? "free"}
    region: ${options.region ?? "oregon"}
${ipAllowList(cidrs)}

services:
  - type: web
    name: caseproof-synthetic-staging-backend
    runtime: docker
    rootDir: sync-backend
    plan: ${options.backendPlan ?? "free"}
    region: ${options.region ?? "oregon"}
    autoDeploy: ${options.autoDeploy ?? "false"}${autoDeployTrigger}
    healthCheckPath: /health
${ipAllowList(cidrs)}
    envVars:
      - key: DATABASE_URL
        fromDatabase:
          name: ${options.databaseBindingName ?? "caseproof-synthetic-staging-postgres"}
          property: connectionString
${backendEnv}
${backendExternalEnv}

  - type: web
    name: caseproof-synthetic-staging-web
    runtime: static
    rootDir: web
    plan: ${options.webPlan ?? "free"}
    autoDeploy: ${options.autoDeploy ?? "false"}${autoDeployTrigger}
${ipAllowList(cidrs)}
    staticPublishPath: dist
    headers:
      - path: /*
        name: Content-Security-Policy
        value: default-src 'self'; connect-src 'self' ${currentBackend}
    envVars:
      - key: NODE_VERSION
        value: 20
      - key: VITE_API_BASE_URL
        value: ${currentBackend}
      - key: VITE_DEV_AUTH_ENABLED
        value: false
      - key: VITE_AUTH_MODE
        value: oidc
      - key: VITE_OIDC_AUTHORITY
        sync: false
      - key: VITE_OIDC_CLIENT_ID
        sync: false
      - key: VITE_OIDC_REDIRECT_URI
        value: ${currentWeb}/auth/callback
      - key: VITE_OIDC_SCOPE
        value: openid profile email
      - key: VITE_OIDC_AUDIENCE
        value: ccm-caseproof-synthetic-staging-api
`;
}

function approvedTargets(web = webOrigin, backend = backendOrigin) {
  return {
    contractVersion: 1,
    targets: [{ environmentLabel, webOrigin: web, backendOrigin: backend }]
  };
}

function reviewedEvidence(blueprintSource = blueprint({ cidrs: safeCidrs })) {
  const blueprintHash = sha256(blueprintSource.replace(/\r\n/gu, "\n"));
  return {
    contractVersion: 1,
    status: "reviewed",
    provider: "render",
    environmentLabel,
    webOrigin,
    backendOrigin,
    blueprintSha256: blueprintHash,
    workspacePlan: "scale",
    region: "oregon",
    providerIdentity: {
      workspaceIdSha256: sha256(providerIds.CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID),
      projectIdSha256: sha256(providerIds.CASEPROOF_HOSTED_PROVIDER_PROJECT_ID),
      environmentIdSha256: sha256(providerIds.CASEPROOF_HOSTED_PROVIDER_ENVIRONMENT_ID),
      configurationEvidenceSha256
    },
    resources: {
      database: {
        name: "caseproof-synthetic-staging-postgres",
        plan: "free",
        resourceIdSha256: sha256(providerIds.CASEPROOF_HOSTED_PROVIDER_DATABASE_RESOURCE_ID)
      },
      backend: {
        name: "caseproof-synthetic-staging-backend",
        plan: "free",
        resourceIdSha256: sha256(providerIds.CASEPROOF_HOSTED_PROVIDER_BACKEND_RESOURCE_ID)
      },
      web: {
        name: "caseproof-synthetic-staging-web",
        plan: "free",
        resourceIdSha256: sha256(providerIds.CASEPROOF_HOSTED_PROVIDER_WEB_RESOURCE_ID)
      }
    },
    ingress: {
      control: "cidr_allowlist",
      defaultDeny: true,
      scope: "database_backend_web",
      rulesSupported: true,
      rulesApplied: true,
      operatorCidrs: [...safeCidrs],
      capabilityEvidenceSha256: ingressCapabilityEvidenceSha256
    },
    operations: {
      monitorOwnerRole: "synthetic-monitor-owner",
      supportOwnerRole: "synthetic-support-owner",
      rollbackOwnerRole: "synthetic-rollback-owner",
      resumeAuthorityRole: "synthetic-resume-authority",
      evidenceOwnerRole: "synthetic-evidence-owner",
      ownerHeldEvidenceLabel,
      supportEvidenceSha256
    },
    reviewedAt: today
  };
}

function reviewedOidcEvidence() {
  return {
    contractVersion: 1,
    status: "reviewed",
    dataBoundary: "synthetic_only",
    auth: {
      mode: "oidc",
      devAuthEnabled: false,
      syntheticIdpEnabled: false,
      issuerSha256: sha256(oidcInput.issuer),
      audienceSha256: sha256(oidcInput.audience),
      jwksUrlSha256: sha256(oidcInput.jwksUrl),
      webAuthoritySha256: sha256(oidcInput.webAuthority),
      clientIdSha256: sha256(oidcInput.clientId),
      redirectUriSha256: sha256(oidcInput.redirectUri),
      subjectClaim: "sub",
      emailClaim: "email",
      roleClaim: "ccm_role",
      roleShape: "exactly_one_scalar",
      allowedRoles: ["viewer", "operator", "admin"],
      mfaClaim: "amr",
      mfaRequiredValueSha256: sha256(oidcInput.mfaRequiredValue),
      configurationEvidenceSha256: oidcInput.configurationEvidenceSha256
    }
  };
}

function admittedInput(overrides: Record<string, unknown> = {}) {
  return {
    hostedApproved: true,
    environmentLabel,
    webOrigin,
    backendOrigin,
    providerIds: { ...providerIds },
    evidenceBindings: {
      CASEPROOF_HOSTED_BLUEPRINT_SHA256: sha256(
        blueprint({ cidrs: safeCidrs }).replace(/\r\n/gu, "\n")
      ),
      ...evidenceBindings
    },
    oidc: { ...oidcInput },
    ...overrides
  };
}

function admittedCandidate(overrides: Record<string, unknown> = {}) {
  return {
    mode: "admitted" as const,
    input: admittedInput(),
    approvedTargets: approvedTargets(),
    blueprintSource: blueprint({ cidrs: safeCidrs }),
    evidence: reviewedEvidence(),
    oidcEvidence: reviewedOidcEvidence(),
    now: new Date(`${today}T12:00:00.000Z`),
    ...overrides
  };
}

describe("CaseProof hosted admission preflight", () => {
  it("proves the committed hosted blueprint, evidence, and target registry remain dormant", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const result = validateHostedSyntheticAdmission({
      mode: "dormant",
      approvedTargets: JSON.parse(
        readFileSync(
          resolve(repoRoot, "deploy/caseproof-runtime-monitor-approved-targets.json"),
          "utf8"
        )
      ),
      blueprintSource: readFileSync(
        resolve(repoRoot, "deploy/render/web-sync-caseproof-synthetic-staging.yaml"),
        "utf8"
      ),
      evidence: JSON.parse(
        readFileSync(resolve(repoRoot, "deploy/caseproof-hosted-admission-evidence.json"), "utf8")
      ),
      oidcEvidence: JSON.parse(
        readFileSync(resolve(repoRoot, "deploy/caseproof-oidc-admission-evidence.json"), "utf8")
      )
    });

    expect(result).toEqual({ ok: true, mode: "dormant", failures: [] });
  });

  it("accepts only an exact reviewed target with provider identity and matching Blueprint", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    expect(validateHostedSyntheticAdmission(admittedCandidate())).toEqual({
      ok: true,
      mode: "admitted",
      failures: []
    });
  });

  it.each([
    ["empty", []],
    ["wildcard", ["0.0.0.0/0"]],
    ["private", ["10.0.0.1/32"]],
    ["documentation range", ["203.0.113.8/32"]],
    ["too broad", ["8.8.8.0/16"]],
    ["non-canonical network", ["8.8.8.255/24"]],
    ["IPv6 not yet admitted", ["2001:4860:4860::8888/128"]],
    ["duplicate", ["8.8.8.8/32", "8.8.8.8/32"]],
    ["unsorted", ["9.9.9.9/32", "8.8.8.8/32"]]
  ])("rejects %s operator CIDRs in committed evidence", async (_label, operatorCidrs) => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const evidence = reviewedEvidence();
    evidence.ingress.operatorCidrs = operatorCidrs;
    const result = validateHostedSyntheticAdmission(
      admittedCandidate({ evidence, blueprintSource: blueprint({ cidrs: operatorCidrs }) })
    );

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("ADMISSION_EVIDENCE");
  });

  it("rejects unsupported plans, unproved ingress, missing ownership, and stale review", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const cases = [
      (() => {
        const evidence = reviewedEvidence();
        evidence.workspacePlan = "individual";
        return evidence;
      })(),
      (() => {
        const evidence = reviewedEvidence();
        evidence.resources.database.plan = "invented-database-plan";
        return evidence;
      })(),
      (() => {
        const evidence = reviewedEvidence();
        evidence.resources.backend.plan = "invented-service-plan";
        return evidence;
      })(),
      (() => {
        const evidence = reviewedEvidence();
        evidence.resources.web.plan = "invented-service-plan";
        return evidence;
      })(),
      (() => {
        const evidence = reviewedEvidence();
        evidence.ingress.rulesSupported = false;
        return evidence;
      })(),
      (() => {
        const evidence = reviewedEvidence();
        evidence.ingress.rulesApplied = false;
        return evidence;
      })(),
      (() => {
        const evidence = reviewedEvidence();
        evidence.ingress.capabilityEvidenceSha256 = null as unknown as string;
        return evidence;
      })(),
      (() => {
        const evidence = reviewedEvidence();
        evidence.operations.supportOwnerRole = "unassigned";
        return evidence;
      })(),
      (() => {
        const evidence = reviewedEvidence();
        evidence.reviewedAt = "2020-01-01";
        return evidence;
      })(),
      (() => {
        const evidence = reviewedEvidence();
        evidence.reviewedAt = `${today.slice(0, 8)}00`;
        return evidence;
      })()
    ];

    for (const evidence of cases) {
      const result = validateHostedSyntheticAdmission(admittedCandidate({ evidence }));
      expect(result.ok).toBe(false);
      expect(result.failures).toContain("ADMISSION_EVIDENCE");
    }
  });

  it("rejects missing or mismatched raw provider identities without rendering them", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const result = validateHostedSyntheticAdmission(
      admittedCandidate({
        input: admittedInput({
          providerIds: {
            ...providerIds,
            CASEPROOF_HOSTED_PROVIDER_BACKEND_RESOURCE_ID: "wrong-backend-resource"
          }
        })
      })
    );

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("PROVIDER_IDENTITY");
  });

  it("binds the Blueprint and owner-held evidence to protected inputs", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const validBindings = admittedInput().evidenceBindings as Record<string, string>;
    const mutations = {
      CASEPROOF_HOSTED_BLUEPRINT_SHA256: "0".repeat(64),
      CASEPROOF_HOSTED_CONFIGURATION_EVIDENCE_SHA256: "1".repeat(64),
      CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256: "2".repeat(64),
      CASEPROOF_HOSTED_INGRESS_CAPABILITY_EVIDENCE_SHA256: "3".repeat(64),
      CASEPROOF_HOSTED_OWNER_HELD_EVIDENCE_LABEL: "wrong-label"
    };

    for (const [key, value] of Object.entries(mutations)) {
      const result = validateHostedSyntheticAdmission(
        admittedCandidate({
          input: admittedInput({ evidenceBindings: { ...validBindings, [key]: value } })
        })
      );
      expect(result.ok).toBe(false);
      expect(result.failures).toContain("EVIDENCE_BINDING");
    }
  });

  it("rejects unreviewed Blueprint content outside the parsed field subset", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const source = blueprint({ cidrs: safeCidrs });
    const weakenedCsp = source.replace(
      "default-src 'self'; connect-src",
      "default-src https://unreviewed.invalid; connect-src"
    );
    const changedBuild = source.replace(
      "    staticPublishPath: dist",
      "    buildCommand: npm run unreviewed-build\n    staticPublishPath: dist"
    );

    for (const blueprintSource of [weakenedCsp, changedBuild]) {
      const result = validateHostedSyntheticAdmission(admittedCandidate({ blueprintSource }));
      expect(result.ok).toBe(false);
      expect(result.failures).toContain("BLUEPRINT_FINGERPRINT");
    }
  });

  it("rejects target, ingress, database, auth, runtime, and auto-deploy drift", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const cases = [
      validateHostedSyntheticAdmission(
        admittedCandidate({ approvedTargets: { contractVersion: 1, targets: [] } })
      ),
      validateHostedSyntheticAdmission(
        admittedCandidate({ blueprintSource: blueprint({ cidrs: ["8.8.8.8/32"] }) })
      ),
      validateHostedSyntheticAdmission(
        admittedCandidate({ blueprintSource: blueprint({ cidrs: safeCidrs, databaseBindingName: "other-db" }) })
      ),
      validateHostedSyntheticAdmission(
        admittedCandidate({
          blueprintSource: blueprint({
            cidrs: safeCidrs,
            backendOverrides: { OIDC_REQUIRED_MFA_VALUE: "optional" }
          })
        })
      ),
      validateHostedSyntheticAdmission(
        admittedCandidate({
          blueprintSource: blueprint({
            cidrs: safeCidrs,
            backendOverrides: { OIDC_AUTH_DIAGNOSTICS_ENABLED: "true" }
          })
        })
      ),
      validateHostedSyntheticAdmission(
        admittedCandidate({
          blueprintSource: blueprint({
            cidrs: safeCidrs,
            backendOverrides: { CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "true" }
          })
        })
      ),
      validateHostedSyntheticAdmission(
        admittedCandidate({ blueprintSource: blueprint({ cidrs: safeCidrs, autoDeploy: "true" }) })
      ),
      validateHostedSyntheticAdmission(
        admittedCandidate({
          blueprintSource: blueprint({ cidrs: safeCidrs, autoDeployTrigger: "commit" })
        })
      ),
      validateHostedSyntheticAdmission(
        admittedCandidate({
          blueprintSource: blueprint({
            cidrs: safeCidrs,
            backendExtra: { UNREVIEWED_RUNTIME_FLAG: "true" }
          })
        })
      )
    ];

    expect(cases[0].failures).toContain("APPROVED_TARGETS");
    expect(cases[1].failures).toContain("BLUEPRINT_INGRESS");
    expect(cases[2].failures).toContain("BLUEPRINT_DATABASE");
    expect(cases[3].failures).toContain("BLUEPRINT_AUTH");
    expect(cases[4].failures).toContain("BLUEPRINT_RUNTIME");
    expect(cases[5].failures).toContain("BLUEPRINT_RUNTIME");
    expect(cases[6].failures).toContain("BLUEPRINT_AUTODEPLOY");
    expect(cases[7].failures).toContain("BLUEPRINT_AUTODEPLOY");
    expect(cases[8].failures).toContain("BLUEPRINT_ENV");
    expect(cases.every((result) => !result.ok)).toBe(true);
  });

  it("rejects duplicate resources and environment keys", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const duplicateResource = `${blueprint({ cidrs: safeCidrs })}\n  - type: web\n    name: caseproof-synthetic-staging-web\n`;
    const duplicateEnv = blueprint({ cidrs: safeCidrs }).replace(
      "      - key: AUTH_MODE\n        value: oidc",
      "      - key: AUTH_MODE\n        value: oidc\n      - key: AUTH_MODE\n        value: oidc"
    );

    const resourceResult = validateHostedSyntheticAdmission(
      admittedCandidate({ blueprintSource: duplicateResource })
    );
    const envResult = validateHostedSyntheticAdmission(
      admittedCandidate({ blueprintSource: duplicateEnv })
    );

    expect(resourceResult.failures).toContain("BLUEPRINT_RESOURCES");
    expect(envResult.failures).toContain("BLUEPRINT_ENV");
  });

  it("emits fixed metadata-only output and makes no network or process calls", async () => {
    const { main } = await loadPreflight();
    const output: string[] = [];
    const code = await main(["--expect-dormant"], {}, { write: (line: string) => output.push(line) });

    expect(code).toBe(0);
    expect(output).toEqual([
      "CASEPROOF_HOSTED_ADMISSION_PREFLIGHT",
      "MODE=DORMANT",
      "DECISION=PASS"
    ]);
    const source = readFileSync(
      resolve(repoRoot, "scripts/caseproof-hosted-admission-preflight.mjs"),
      "utf8"
    );
    expect(source).not.toMatch(/node:https|node:http|child_process|globalThis\.fetch|\bfetch\s*\(/u);
    expect(source).not.toMatch(/Bearer|access[_-]?token|client[_-]?secret/iu);
    expect(source).not.toContain("CASEPROOF_HOSTED_ADMISSION_BLUEPRINT_PATH");
    expect(source).not.toContain("CASEPROOF_HOSTED_ADMISSION_EVIDENCE_PATH_OVERRIDE");
  });

  it("runs admitted mode through main with fixed sanitized output", async () => {
    const { main } = await loadPreflight();
    const output: string[] = [];
    const files = new Map([
      ["targets", JSON.stringify(approvedTargets())],
      ["blueprint", blueprint({ cidrs: safeCidrs })],
      ["evidence", JSON.stringify(reviewedEvidence())],
      ["oidc-evidence", JSON.stringify(reviewedOidcEvidence())]
    ]);
    const code = await main(
      ["--require-admitted"],
      {
        CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
        CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
        CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN: webOrigin,
        CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN: backendOrigin,
        ...providerIds,
        CASEPROOF_HOSTED_BLUEPRINT_SHA256: sha256(
          blueprint({ cidrs: safeCidrs }).replace(/\r\n/gu, "\n")
        ),
        CASEPROOF_HOSTED_OIDC_ISSUER: oidcInput.issuer,
        CASEPROOF_HOSTED_OIDC_AUDIENCE: oidcInput.audience,
        CASEPROOF_HOSTED_OIDC_JWKS_URL: oidcInput.jwksUrl,
        CASEPROOF_HOSTED_OIDC_WEB_AUTHORITY: oidcInput.webAuthority,
        CASEPROOF_HOSTED_OIDC_CLIENT_ID: oidcInput.clientId,
        CASEPROOF_HOSTED_OIDC_REDIRECT_URI: oidcInput.redirectUri,
        CASEPROOF_HOSTED_OIDC_MFA_REQUIRED_VALUE: oidcInput.mfaRequiredValue,
        CASEPROOF_HOSTED_OIDC_CONFIGURATION_EVIDENCE_SHA256:
          oidcInput.configurationEvidenceSha256,
        ...evidenceBindings
      },
      {
        targetsPath: "targets",
        blueprintPath: "blueprint",
        evidencePath: "evidence",
        oidcEvidencePath: "oidc-evidence",
        now: new Date(`${today}T12:00:00.000Z`),
        readFile: async (path: string) => files.get(path) ?? "",
        write: (line: string) => output.push(line)
      }
    );

    expect(code).toBe(0);
    expect(output).toEqual([
      "CASEPROOF_HOSTED_ADMISSION_PREFLIGHT",
      "MODE=ADMITTED",
      "DECISION=PASS"
    ]);
    expect(output.join("\n")).not.toContain(webOrigin);
    expect(output.join("\n")).not.toContain(safeCidrs[0]);
    expect(output.join("\n")).not.toContain(providerIds.CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID);
  });

  it("keeps dormant CI and a protected manual admitted gate", () => {
    const ci = readFileSync(resolve(repoRoot, ".github/workflows/web-sync-ci.yml"), "utf8");
    const admitted = readFileSync(
      resolve(repoRoot, ".github/workflows/caseproof-hosted-admission.yml"),
      "utf8"
    );
    expect(ci).toContain("Validate dormant CaseProof hosted admission");
    expect(ci).toContain(
      "node scripts/caseproof-hosted-admission-preflight.mjs --expect-dormant"
    );
    expect(admitted).toContain("workflow_dispatch:");
    expect(admitted).not.toMatch(/\bpush:|\bpull_request:|\bschedule:/u);
    expect(admitted).toContain("environment: caseproof-synthetic-staging-admission");
    expect(admitted).toContain("if: github.ref == 'refs/heads/main'");
    expect(admitted).toContain("persist-credentials: false");
    expect(admitted).toContain("actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5 # v4");
    expect(admitted).toContain("actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4");
    expect(admitted).not.toMatch(/actions\/(checkout|setup-node)@v\d/iu);
    expect(admitted).toContain(
      "node scripts/caseproof-hosted-admission-preflight.mjs --require-admitted"
    );
    expect(admitted).not.toMatch(/\bcurl\b|\bwget\b|render\s|gh\s|fetch\s*\(/iu);
  });
});
