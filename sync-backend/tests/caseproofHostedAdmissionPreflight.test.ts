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

async function loadPreflight(): Promise<PreflightModule> {
  return import("../../scripts/caseproof-hosted-admission-preflight.mjs") as Promise<PreflightModule>;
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
  autoDeploy?: boolean;
} = {}): string {
  const cidrs = options.cidrs ?? [];
  const currentWeb = options.web ?? webOrigin;
  const currentBackend = options.backend ?? backendOrigin;
  const backendValues: Record<string, string> = {
    NODE_ENV: "staging",
    DEV_AUTH_ENABLED: "false",
    AUTH_MODE: "oidc",
    CORS_ORIGIN: currentWeb,
    OIDC_ISSUER: `${currentBackend}/synthetic-oidc`,
    OIDC_JWKS_URL: `${currentBackend}/synthetic-oidc/jwks`,
    OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
    OIDC_USER_ID_CLAIM: "sub",
    OIDC_EMAIL_CLAIM: "email",
    OIDC_ROLE_CLAIM: "ccm_role",
    OIDC_MFA_CLAIM: "amr",
    OIDC_REQUIRED_MFA_VALUE: "mfa",
    SYNTHETIC_OIDC_IDP_ENABLED: "true",
    SYNTHETIC_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web",
    SYNTHETIC_OIDC_REDIRECT_URI: `${currentWeb}/auth/callback`,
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
    AI_EXTRACT_ENABLED: "false",
    ...options.backendOverrides
  };
  const backendEnv = Object.entries(backendValues)
    .map(([key, value]) => `      - key: ${key}\n        value: ${value}`)
    .join("\n");

  return `databases:
  - name: caseproof-synthetic-staging-postgres
    plan: free
${ipAllowList(cidrs)}

services:
  - type: web
    name: caseproof-synthetic-staging-backend
    plan: free
    autoDeploy: ${options.autoDeploy === false ? "true" : "false"}
${ipAllowList(cidrs)}
    envVars:
${backendEnv}

  - type: web
    name: caseproof-synthetic-staging-web
    plan: free
    autoDeploy: false
${ipAllowList(cidrs)}
    headers:
      - path: /*
        name: Content-Security-Policy
        value: default-src 'self'; connect-src 'self' ${currentBackend}
    envVars:
      - key: VITE_API_BASE_URL
        value: ${currentBackend}
      - key: VITE_DEV_AUTH_ENABLED
        value: false
      - key: VITE_AUTH_MODE
        value: oidc
      - key: VITE_OIDC_AUTHORITY
        value: ${currentBackend}/synthetic-oidc
      - key: VITE_OIDC_CLIENT_ID
        value: ccm-caseproof-synthetic-staging-web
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

function admittedInput(overrides: Record<string, unknown> = {}) {
  return {
    hostedApproved: true,
    ingressRulesConfirmed: true,
    environmentLabel,
    webOrigin,
    backendOrigin,
    operatorCidrs: safeCidrs,
    ...overrides
  };
}

describe("CaseProof hosted admission preflight", () => {
  it("proves the committed hosted blueprint and target registry remain dormant", async () => {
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
      )
    });

    expect(result).toEqual({ ok: true, mode: "dormant", failures: [] });
  });

  it("accepts one exact reviewed target with matching restricted ingress and origin wiring", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    expect(
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput(),
        approvedTargets: approvedTargets(),
        blueprintSource: blueprint({ cidrs: safeCidrs })
      })
    ).toEqual({ ok: true, mode: "admitted", failures: [] });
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
  ])("rejects %s operator CIDRs", async (_label, operatorCidrs) => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const result = validateHostedSyntheticAdmission({
      mode: "admitted",
      input: admittedInput({ operatorCidrs }),
      approvedTargets: approvedTargets(),
      blueprintSource: blueprint({ cidrs: operatorCidrs })
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toContain("OPERATOR_CIDRS");
  });

  it("rejects target, ingress confirmation, and blueprint boundary mismatches", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const cases = [
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput(),
        approvedTargets: { contractVersion: 1, targets: [] },
        blueprintSource: blueprint({ cidrs: safeCidrs })
      }),
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput({ ingressRulesConfirmed: false }),
        approvedTargets: approvedTargets(),
        blueprintSource: blueprint({ cidrs: safeCidrs })
      }),
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput(),
        approvedTargets: approvedTargets(),
        blueprintSource: blueprint({ cidrs: ["8.8.8.8/32"] })
      }),
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput(),
        approvedTargets: approvedTargets(),
        blueprintSource: blueprint({
          cidrs: safeCidrs,
          backendOverrides: { OIDC_REQUIRED_MFA_VALUE: "optional" }
        })
      }),
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput(),
        approvedTargets: approvedTargets(),
        blueprintSource: blueprint({
          cidrs: safeCidrs,
          backendOverrides: { OIDC_AUDIENCE: "wrong-audience" }
        })
      }),
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput(),
        approvedTargets: approvedTargets(),
        blueprintSource: blueprint({
          cidrs: safeCidrs,
          backendOverrides: { OIDC_ROLE_CLAIM: "roles" }
        })
      }),
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput(),
        approvedTargets: approvedTargets(),
        blueprintSource: blueprint({
          cidrs: safeCidrs,
          backendOverrides: { CASEPROOF_SYNTHETIC_STAGING_PROFILE: "exact_local" }
        })
      }),
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput(),
        approvedTargets: approvedTargets(),
        blueprintSource: blueprint({ cidrs: safeCidrs, autoDeploy: false })
      }),
      validateHostedSyntheticAdmission({
        mode: "admitted",
        input: admittedInput(),
        approvedTargets: approvedTargets(),
        blueprintSource: blueprint({
          cidrs: safeCidrs,
          backendOverrides: { CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "true" }
        })
      })
    ];

    expect(cases.every((result) => !result.ok)).toBe(true);
    expect(cases[0].failures).toContain("APPROVED_TARGETS");
    expect(cases[1].failures).toContain("INGRESS_RULES_CONFIRMED");
    expect(cases[2].failures).toContain("BLUEPRINT_INGRESS");
    expect(cases[3].failures).toContain("BLUEPRINT_AUTH");
    expect(cases[4].failures).toContain("BLUEPRINT_AUTH");
    expect(cases[5].failures).toContain("BLUEPRINT_AUTH");
    expect(cases[6].failures).toContain("BLUEPRINT_RUNTIME");
    expect(cases[7].failures).toContain("BLUEPRINT_AUTODEPLOY");
    expect(cases[8].failures).toContain("BLUEPRINT_RUNTIME");
  });

  it("rejects duplicate resources and environment keys", async () => {
    const { validateHostedSyntheticAdmission } = await loadPreflight();
    const duplicateResource = `${blueprint({ cidrs: safeCidrs })}\n  - type: web\n    name: caseproof-synthetic-staging-web\n`;
    const duplicateEnv = blueprint({ cidrs: safeCidrs }).replace(
      "      - key: AUTH_MODE\n        value: oidc",
      "      - key: AUTH_MODE\n        value: oidc\n      - key: AUTH_MODE\n        value: oidc"
    );

    const resourceResult = validateHostedSyntheticAdmission({
      mode: "admitted",
      input: admittedInput(),
      approvedTargets: approvedTargets(),
      blueprintSource: duplicateResource
    });
    const envResult = validateHostedSyntheticAdmission({
      mode: "admitted",
      input: admittedInput(),
      approvedTargets: approvedTargets(),
      blueprintSource: duplicateEnv
    });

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
    expect(source).not.toMatch(/Bearer|access[_-]?token|client[_-]?secret|database[_-]?url/iu);
    expect(source).not.toContain("CASEPROOF_HOSTED_ADMISSION_BLUEPRINT_PATH");
  });

  it("runs admitted mode through main with fixed sanitized output", async () => {
    const { main } = await loadPreflight();
    const output: string[] = [];
    const files = new Map([
      ["targets", JSON.stringify(approvedTargets())],
      ["blueprint", blueprint({ cidrs: safeCidrs })]
    ]);
    const code = await main(
      ["--require-admitted"],
      {
        CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
        CASEPROOF_SYNTHETIC_STAGING_INGRESS_RULES_CONFIRMED: "true",
        CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
        CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN: webOrigin,
        CASEPROOF_SYNTHETIC_STAGING_BACKEND_ORIGIN: backendOrigin,
        CASEPROOF_SYNTHETIC_STAGING_OPERATOR_CIDRS_JSON: JSON.stringify(safeCidrs)
      },
      {
        targetsPath: "targets",
        blueprintPath: "blueprint",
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
  });

  it("runs the dormant admission check in Web Sync CI", () => {
    const workflow = readFileSync(resolve(repoRoot, ".github/workflows/web-sync-ci.yml"), "utf8");
    expect(workflow).toContain("Validate dormant CaseProof hosted admission");
    expect(workflow).toContain(
      "node scripts/caseproof-hosted-admission-preflight.mjs --expect-dormant"
    );
  });
});
