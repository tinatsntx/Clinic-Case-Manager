import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  main,
  validateAdmittedSyntheticTesterAdmission,
  validateDormantSyntheticTesterAdmission
} from "../../scripts/caseproof-synthetic-tester-admission-preflight.mjs";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const blueprintPath = resolve(
  repoRoot,
  "deploy/render/web-sync-caseproof-synthetic-tester.yaml"
);
const evidencePath = resolve(
  repoRoot,
  "deploy/caseproof-synthetic-tester-admission-evidence.json"
);
const admittedProviderOrigin = "https://login.identity.example";

function source() {
  return readFileSync(blueprintPath, "utf8");
}

function evidence() {
  return JSON.parse(readFileSync(evidencePath, "utf8"));
}

function sha256(value: string) {
  return createHash("sha256")
    .update(value.replace(/\r\n/gu, "\n"), "utf8")
    .digest("hex");
}

function reboundEvidence(blueprintSource: string) {
  return { ...evidence(), blueprintSha256: sha256(blueprintSource) };
}

function admittedBlueprint() {
  return source()
    .replace(
      "      - key: CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"false\"",
      "      - key: CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"true\""
    )
    .replace(
      "      - key: CASEPROOF_SYNTHETIC_TESTER_ENABLED\n        value: \"false\"",
      "      - key: CASEPROOF_SYNTHETIC_TESTER_ENABLED\n        value: \"true\""
    )
    .replace(
      "      - key: VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"false\"",
      "      - key: VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"true\""
    )
    .replaceAll(
      "    ipAllowList: []\n",
      "    ipAllowList:\n      - source: 192.0.2.44/32\n        description: Reviewed evaluator\n"
    )
    .replace(
      "connect-src 'self' https://caseproof-synthetic-tester-backend.onrender.com;",
      `connect-src 'self' https://caseproof-synthetic-tester-backend.onrender.com ${admittedProviderOrigin};`
    );
}

function admittedEvidence(blueprintSource: string) {
  const providerConfiguration = {
    issuer: `${admittedProviderOrigin}/tenant/v2.0`,
    jwksUrl: `${admittedProviderOrigin}/tenant/discovery/v2.0/keys`,
    authority: `${admittedProviderOrigin}/tenant`,
    clientId: "caseproof-synthetic-tester-client",
    redirectUri: "https://caseproof-synthetic-tester-web.onrender.com/auth/callback",
    audience: "ccm-caseproof-synthetic-tester-api",
    emailClaim: "email",
    roleClaim: "ccm_role",
    roleValue: "caseproof_tester",
    mfaClaim: "amr",
    mfaValue: "mfa"
  };
  const providerCapability = {
    provider: "render",
    workspaceTier: "scale_or_enterprise",
    inboundIpRulesSupported: true,
    backendRulesApplied: true,
    webRulesApplied: true,
    verifiedAt: "2026-08-22T12:00:00.000Z"
  };
  return {
    ...evidence(),
    status: "admitted",
    providerReady: true,
    reviewedAt: "2026-08-22T12:00:00.000Z",
    blueprintSha256: sha256(blueprintSource),
    ingress: {
      ...evidence().ingress,
      rulesReviewed: true,
      operatorCidrs: ["192.0.2.44/32"],
      providerCapability,
      providerCapabilitySha256: sha256(JSON.stringify(providerCapability))
    },
    auth: {
      ...evidence().auth,
      providerOrigin: admittedProviderOrigin,
      providerConfiguration,
      providerConfigurationSha256: sha256(JSON.stringify(providerConfiguration))
    }
  };
}

describe("isolated CaseProof synthetic tester admission", () => {
  it("keeps the committed tester target dormant and deny-all", () => {
    expect(
      validateDormantSyntheticTesterAdmission({
        blueprintSource: source(),
        evidence: evidence()
      })
    ).toEqual({ ok: true, mode: "dormant", failures: [] });
  });

  it.each([
    ["clinic route flag", "      - key: PATIENT_SYNC_ENABLED\n        value: \"false\"", "      - key: PATIENT_SYNC_ENABLED\n        value: \"true\""],
    ["seed", "      - key: SEED_SYNTHETIC_DATA\n        value: \"false\"", "      - key: SEED_SYNTHETIC_DATA\n        value: \"true\""],
    ["migration", "      - key: RUN_MIGRATIONS_ON_START\n        value: \"false\"", "      - key: RUN_MIGRATIONS_ON_START\n        value: \"true\""],
    ["backend activation", "      - key: CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"false\"", "      - key: CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"true\""],
    ["tester activation", "      - key: CASEPROOF_SYNTHETIC_TESTER_ENABLED\n        value: \"false\"", "      - key: CASEPROOF_SYNTHETIC_TESTER_ENABLED\n        value: \"true\""],
    ["web activation", "      - key: VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"false\"", "      - key: VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"true\""],
    ["browser demo", "      - key: VITE_CASEPROOF_BROWSER_DEMO_ENABLED\n        value: \"false\"", "      - key: VITE_CASEPROOF_BROWSER_DEMO_ENABLED\n        value: \"true\""],
    ["automatic deploy", "    autoDeploy: false", "    autoDeploy: true"],
    ["web build command", "    buildCommand: npm ci &&", "    buildCommand: npm install &&"],
    ["security header", "        value: no-referrer", "        value: unsafe-url"]
  ])("rejects %s drift", (_label, before, after) => {
    const mutated = source().replace(before, after);
    const result = validateDormantSyntheticTesterAdmission({
      blueprintSource: mutated,
      evidence: reboundEvidence(mutated)
    });
    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([expect.stringMatching(/^BLUEPRINT_/u)])
    );
  });

  it("rejects adding a database dependency to the fixture-only host", () => {
    const mutated = source().replace(
      "      - key: DEV_AUTH_ENABLED\n",
      "      - key: DATABASE_URL\n        value: postgres://shared.invalid/ccm\n      - key: DEV_AUTH_ENABLED\n"
    );
    const result = validateDormantSyntheticTesterAdmission({
      blueprintSource: mutated,
      evidence: reboundEvidence(mutated)
    });
    expect(result.ok).toBe(false);
    expect(result.failures).toContain("BLUEPRINT_BOUNDARY");
  });

  it.each([
    ["a duplicate runtime flag", (value: string) => value.replace(
      "      - key: PATIENT_SYNC_ENABLED\n        value: \"false\"",
      "      - key: PATIENT_SYNC_ENABLED\n        value: \"false\"\n      - key: PATIENT_SYNC_ENABLED\n        value: \"true\""
    )],
    ["an extra worker service", (value: string) => `${value}\n  - type: worker\n    name: unsafe-worker\n    runtime: node\n`],
    ["a top-level database", (value: string) => `${value}\ndatabases:\n  - name: unsafe-db\n    plan: starter\n`]
  ])("rejects %s even when evidence is rebound", (_label, mutate) => {
    const mutated = mutate(source());
    const result = validateDormantSyntheticTesterAdmission({
      blueprintSource: mutated,
      evidence: reboundEvidence(mutated)
    });
    expect(result.ok).toBe(false);
    expect(result.failures).toContain("BLUEPRINT_RESOURCES");
  });

  it("keeps dormant browser connections limited to self and the isolated backend", () => {
    const mutated = source().replace(
      "connect-src 'self' https://caseproof-synthetic-tester-backend.onrender.com;",
      "connect-src 'self' https://caseproof-synthetic-tester-backend.onrender.com https://login.identity.example;"
    );
    expect(validateDormantSyntheticTesterAdmission({
      blueprintSource: mutated,
      evidence: reboundEvidence(mutated)
    }).failures).toContain("BLUEPRINT_CSP");
  });

  it("rejects reviewed, provider-ready, or role-broadened evidence", () => {
    for (const mutation of [
      { status: "reviewed" },
      { providerReady: true },
      { reviewedAt: "2026-08-22" },
      { auth: { ...evidence().auth, allowedRoles: ["caseproof_tester", "admin"] } },
      { ingress: { ...evidence().ingress, operatorCidrs: ["0.0.0.0/0"] } }
    ]) {
      const result = validateDormantSyntheticTesterAdmission({
        blueprintSource: source(),
        evidence: { ...evidence(), ...mutation }
      });
      expect(result.ok).toBe(false);
      expect(result.failures).toContain("ADMISSION_EVIDENCE");
    }
  });

  it("emits fixed metadata-only CLI output", async () => {
    const output: string[] = [];
    const code = await main(["--expect-dormant"], {
      blueprintPath,
      evidencePath,
      write: (line: string) => output.push(line)
    });
    expect(code).toBe(0);
    expect(output).toEqual([
      "CASEPROOF_SYNTHETIC_TESTER_ADMISSION",
      "MODE=DORMANT",
      "DECISION=PASS"
    ]);
  });

  it("validates an exact reviewed admitted configuration separately from dormant state", () => {
    const blueprintSource = admittedBlueprint();
    expect(validateAdmittedSyntheticTesterAdmission({
      blueprintSource,
      evidence: admittedEvidence(blueprintSource)
    })).toEqual({ ok: true, mode: "admitted", failures: [] });
    expect(validateDormantSyntheticTesterAdmission({
      blueprintSource,
      evidence: admittedEvidence(blueprintSource)
    }).ok).toBe(false);
  });

  it("rejects admitted ingress that is not applied identically to both services", () => {
    const exact = admittedBlueprint();
    const block = "    ipAllowList:\n      - source: 192.0.2.44/32\n        description: Reviewed evaluator\n";
    const lastBlock = exact.lastIndexOf(block);
    const blueprintSource = `${exact.slice(0, lastBlock)}    ipAllowList:\n${exact.slice(lastBlock + block.length)}`;
    expect(validateAdmittedSyntheticTesterAdmission({
      blueprintSource,
      evidence: admittedEvidence(blueprintSource)
    }).failures).toContain("BLUEPRINT_RESOURCES");
  });

  it("rejects IPv6 ingress because the Render adapter supports IPv4 CIDRs only", () => {
    const blueprintSource = admittedBlueprint().replaceAll("192.0.2.44/32", "2001:db8::44/128");
    const record = admittedEvidence(blueprintSource);
    expect(validateAdmittedSyntheticTesterAdmission({
      blueprintSource,
      evidence: {
        ...record,
        ingress: { ...record.ingress, operatorCidrs: ["2001:db8::44/128"] }
      }
    }).failures).toContain("ADMISSION_EVIDENCE");
  });

  it.each([
    ["missing provider source", (value: string) => value.replace(` ${admittedProviderOrigin};`, ";")],
    ["mismatched provider source", (value: string) => value.replace(admittedProviderOrigin, "https://other.identity.example")],
    ["wildcard provider source", (value: string) => value.replace(admittedProviderOrigin, "https://*.identity.example")],
    ["duplicate connect directive", (value: string) => value.replace("; frame-src", "; connect-src 'self'; frame-src")]
  ])("rejects admitted CSP with %s", (_label, mutate) => {
    const blueprintSource = mutate(admittedBlueprint());
    expect(validateAdmittedSyntheticTesterAdmission({
      blueprintSource,
      evidence: admittedEvidence(blueprintSource)
    }).failures).toContain("BLUEPRINT_CSP");
  });

  it.each([
    "http://login.identity.example",
    "https://login.identity.example/tenant",
    "https://login.identity.example?tenant=caseproof",
    "https://*.identity.example"
  ])("rejects noncanonical provider origin %s", (providerOrigin) => {
    const blueprintSource = admittedBlueprint();
    const record = admittedEvidence(blueprintSource);
    expect(validateAdmittedSyntheticTesterAdmission({
      blueprintSource,
      evidence: { ...record, auth: { ...record.auth, providerOrigin } }
    }).failures).toEqual(expect.arrayContaining(["ADMISSION_EVIDENCE", "BLUEPRINT_CSP"]));
  });

  it.each([
    ["provider hash", (record: ReturnType<typeof admittedEvidence>) => ({ ...record, auth: { ...record.auth, providerConfigurationSha256: null } })],
    ["fabricated provider hash", (record: ReturnType<typeof admittedEvidence>) => ({ ...record, auth: { ...record.auth, providerConfigurationSha256: "a".repeat(64) } })],
    ["provider audience drift", (record: ReturnType<typeof admittedEvidence>) => ({ ...record, auth: { ...record.auth, providerConfiguration: { ...record.auth.providerConfiguration, audience: "wrong-audience" } } })],
    ["provider capability hash", (record: ReturnType<typeof admittedEvidence>) => ({ ...record, ingress: { ...record.ingress, providerCapabilitySha256: "b".repeat(64) } })],
    ["unsupported provider tier", (record: ReturnType<typeof admittedEvidence>) => ({ ...record, ingress: { ...record.ingress, providerCapability: { ...record.ingress.providerCapability, workspaceTier: "starter" } } })],
    ["review timestamp", (record: ReturnType<typeof admittedEvidence>) => ({ ...record, reviewedAt: "not-reviewed" })],
    ["broad ingress", (record: ReturnType<typeof admittedEvidence>) => ({ ...record, ingress: { ...record.ingress, operatorCidrs: ["0.0.0.0/0"] } })]
  ])("rejects admitted evidence with invalid %s", (_label, mutate) => {
    const blueprintSource = admittedBlueprint();
    expect(validateAdmittedSyntheticTesterAdmission({
      blueprintSource,
      evidence: mutate(admittedEvidence(blueprintSource))
    }).ok).toBe(false);
  });

  it("emits admitted CLI output only for an admitted Blueprint and evidence pair", async () => {
    const blueprintSource = admittedBlueprint();
    const evidenceSource = JSON.stringify(admittedEvidence(blueprintSource));
    const output: string[] = [];
    const code = await main(["--expect-admitted"], {
      blueprintPath: "blueprint",
      evidencePath: "evidence",
      readFile: async (path: string) => path === "blueprint" ? blueprintSource : evidenceSource,
      write: (line: string) => output.push(line)
    });
    expect(code).toBe(0);
    expect(output).toEqual([
      "CASEPROOF_SYNTHETIC_TESTER_ADMISSION",
      "MODE=ADMITTED",
      "DECISION=PASS"
    ]);
  });
});
