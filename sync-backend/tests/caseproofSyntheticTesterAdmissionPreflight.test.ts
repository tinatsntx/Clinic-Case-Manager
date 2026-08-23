import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  main,
  validateAdmittedSyntheticTesterAdmission,
  validateDormantSyntheticTesterAdmission,
  validateHealthOnlySyntheticTesterAdmission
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
const acceptedAssetManifestSha256 = "719f1d4ff262dc5c765fede44ee5bd1e1b614d89710dbc1d9baa3041c46084d0";
const admissionNow = Date.parse("2026-08-22T13:00:00.000Z");
const acceptanceSigningKey = "synthetic-admission-signing-key-at-least-32-characters";
const expectedSubjectSha256 = "1".repeat(64);
const expectedEmailSha256 = "2".repeat(64);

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

function healthOnlyBlueprint() {
  return source()
    .replaceAll(
      "    ipAllowList: []\n",
      "    ipAllowList:\n      - source: 192.0.2.44/32\n        description: Reviewed evaluator\n"
    );
}

function admittedBlueprint() {
  return healthOnlyBlueprint()
    .replaceAll(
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
    .replace(
      "connect-src 'self' https://caseproof-synthetic-tester-backend.onrender.com;",
      `connect-src 'self' https://caseproof-synthetic-tester-backend.onrender.com ${admittedProviderOrigin};`
    );
}

function withReviewedCidrs(blueprintSource: string, cidrs: string[]) {
  const exactBlock = "    ipAllowList:\n      - source: 192.0.2.44/32\n        description: Reviewed evaluator\n";
  const replacement = `    ipAllowList:\n${cidrs.map((cidr) => `      - source: ${cidr}\n        description: Reviewed evaluator\n`).join("")}`;
  return blueprintSource.replaceAll(exactBlock, replacement);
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
  const assetAcceptanceReceipt = {
    receiptId: "33333333-3333-4333-8333-333333333333",
    recordedAt: "2026-08-22T11:00:00.000Z",
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    assetManifestSha256: acceptedAssetManifestSha256,
    assetCount: 20,
    acceptableCount: 20,
    outcome: "accepted",
    ownerAttested: true,
    scope: "synthetic_assets_only"
  };
  const unsignedAssetAcceptance = {
    status: "accepted",
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    assetManifestSha256: acceptedAssetManifestSha256,
    receipt: assetAcceptanceReceipt,
    receiptSha256: sha256(JSON.stringify(assetAcceptanceReceipt))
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
    },
    assetAcceptance: {
      ...unsignedAssetAcceptance,
      signatureHmacSha256: createHmac("sha256", acceptanceSigningKey)
        .update(JSON.stringify(unsignedAssetAcceptance), "utf8")
        .digest("hex")
    }
  };
}

function healthOnlyEvidence(blueprintSource: string) {
  return {
    ...admittedEvidence(blueprintSource),
    status: "health_only",
    assetAcceptance: evidence().assetAcceptance
  };
}

function protectedConfiguration(record: ReturnType<typeof admittedEvidence>) {
  const provider = record.auth.providerConfiguration;
  return {
    OIDC_ISSUER: provider.issuer,
    OIDC_JWKS_URL: provider.jwksUrl,
    VITE_OIDC_AUTHORITY: provider.authority,
    CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID: provider.clientId,
    VITE_OIDC_CLIENT_ID: provider.clientId,
    CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT_SHA256: expectedSubjectSha256,
    CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL_SHA256: expectedEmailSha256,
    CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY: acceptanceSigningKey,
    CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256:
      record.assetAcceptance.assetManifestSha256,
    CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256:
      record.assetAcceptance.receiptSha256,
    CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON:
      JSON.stringify(record.assetAcceptance)
  };
}

function admittedValidation(input: { blueprintSource: string; evidence: ReturnType<typeof admittedEvidence> }) {
  return validateAdmittedSyntheticTesterAdmission({
    ...input,
    protectedConfiguration: protectedConfiguration(input.evidence),
    now: admissionNow
  });
}

function healthOnlyValidation(input: { blueprintSource: string; evidence: ReturnType<typeof healthOnlyEvidence> }) {
  return validateHealthOnlySyntheticTesterAdmission({ ...input, now: admissionNow });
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

  it("pins a dedicated private vision proxy and excludes every extraction credential", () => {
    const blueprint = source();
    expect(blueprint).toContain("  - type: pserv\n    name: caseproof-synthetic-tester-vision-proxy");
    expect(blueprint).toContain("          property: hostport");
    expect(blueprint).toContain("      - key: AI_IMPORT_FALLBACK_ENABLED\n        value: \"false\"");
    expect(blueprint).not.toContain("clinic-case-manager-ai-proxy.onrender.com");
    expect(blueprint).not.toContain("      - key: AI_PROXY_BEARER_TOKEN\n");
  });

  it.each([
    ["shared public proxy", (value: string) => value.replace(
      "      - key: AI_PROXY_URL\n        fromService:\n          type: pserv\n          name: caseproof-synthetic-tester-vision-proxy\n          property: hostport",
      "      - key: AI_PROXY_URL\n        value: https://clinic-case-manager-ai-proxy.onrender.com"
    )],
    ["public proxy service", (value: string) => value.replace(
      "  - type: pserv\n    name: caseproof-synthetic-tester-vision-proxy",
      "  - type: web\n    name: caseproof-synthetic-tester-vision-proxy"
    )],
    ["enabled extraction fallback", (value: string) => value.replace(
      "      - key: AI_IMPORT_FALLBACK_ENABLED\n        value: \"false\"",
      "      - key: AI_IMPORT_FALLBACK_ENABLED\n        value: \"true\""
    )],
    ["extraction bearer", (value: string) => value.replace(
      "      - key: CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN\n        sync: false\n      - key: OPENAI_API_KEY",
      "      - key: AI_PROXY_BEARER_TOKEN\n        sync: false\n      - key: CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN\n        sync: false\n      - key: OPENAI_API_KEY"
    )]
  ])("rejects %s in the isolated proxy topology", (_label, mutate) => {
    const blueprintSource = mutate(source());
    expect(validateDormantSyntheticTesterAdmission({
      blueprintSource,
      evidence: reboundEvidence(blueprintSource)
    }).failures).toContain("BLUEPRINT_RESOURCES");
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
    expect(admittedValidation({
      blueprintSource,
      evidence: admittedEvidence(blueprintSource)
    })).toEqual({ ok: true, mode: "admitted", failures: [] });
    expect(validateDormantSyntheticTesterAdmission({
      blueprintSource,
      evidence: admittedEvidence(blueprintSource)
    }).ok).toBe(false);
  });

  it("requires admitted tester access to be bound to the exact accepted asset manifest receipt", () => {
    const blueprintSource = admittedBlueprint();
    const record = admittedEvidence(blueprintSource);
    for (const assetAcceptance of [
      evidence().assetAcceptance,
      { ...record.assetAcceptance, assetManifestSha256: "a".repeat(64) },
      { ...record.assetAcceptance, receiptSha256: null },
      { ...record.assetAcceptance, receiptSha256: "4".repeat(64) },
      { ...record.assetAcceptance, receipt: { ...record.assetAcceptance.receipt, acceptableCount: 19 } },
      { ...record.assetAcceptance, status: "needs_revision" }
    ]) {
      expect(admittedValidation({
        blueprintSource,
        evidence: { ...record, assetAcceptance }
      }).failures).toContain("ADMISSION_EVIDENCE");
    }
  });

  it("requires a real acceptance HMAC and exact protected identity configuration", () => {
    const blueprintSource = admittedBlueprint();
    const record = admittedEvidence(blueprintSource);
    expect(validateAdmittedSyntheticTesterAdmission({
      blueprintSource,
      evidence: record,
      now: admissionNow
    }).failures).toContain("PROTECTED_CONFIGURATION");

    const forged = {
      ...record,
      assetAcceptance: { ...record.assetAcceptance, signatureHmacSha256: "c".repeat(64) }
    };
    expect(validateAdmittedSyntheticTesterAdmission({
      blueprintSource,
      evidence: forged,
      protectedConfiguration: protectedConfiguration(forged),
      now: admissionNow
    }).failures).toContain("PROTECTED_CONFIGURATION");

    expect(validateAdmittedSyntheticTesterAdmission({
      blueprintSource,
      evidence: record,
      protectedConfiguration: {
        ...protectedConfiguration(record),
        CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID: "other-client"
      },
      now: admissionNow
    }).failures).toContain("PROTECTED_CONFIGURATION");
  });

  it.each([
    ["future", "2026-08-23T13:06:00.000Z"],
    ["stale", "2026-08-21T12:59:59.000Z"]
  ])("rejects %s provider and review evidence", (_label, timestamp) => {
    const blueprintSource = healthOnlyBlueprint();
    const record = healthOnlyEvidence(blueprintSource);
    const providerCapability = { ...record.ingress.providerCapability, verifiedAt: timestamp };
    const drifted = {
      ...record,
      reviewedAt: timestamp,
      ingress: {
        ...record.ingress,
        providerCapability,
        providerCapabilitySha256: sha256(JSON.stringify(providerCapability))
      }
    };
    expect(validateHealthOnlySyntheticTesterAdmission({
      blueprintSource,
      evidence: drifted,
      now: admissionNow
    }).failures).toContain("ADMISSION_EVIDENCE");
  });

  it("validates a reviewed restricted health-only transition before activation", () => {
    const blueprintSource = healthOnlyBlueprint();
    const record = healthOnlyEvidence(blueprintSource);
    expect(healthOnlyValidation({
      blueprintSource,
      evidence: record
    })).toEqual({ ok: true, mode: "health_only", failures: [] });
    expect(validateDormantSyntheticTesterAdmission({ blueprintSource, evidence: record }).ok).toBe(false);
    expect(validateAdmittedSyntheticTesterAdmission({ blueprintSource, evidence: record }).ok).toBe(false);
  });

  it("keeps every tester activation flag off in health-only mode", () => {
    for (const [before, after] of [
      [
        "      - key: CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"false\"",
        "      - key: CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"true\""
      ],
      [
        "      - key: CASEPROOF_SYNTHETIC_TESTER_ENABLED\n        value: \"false\"",
        "      - key: CASEPROOF_SYNTHETIC_TESTER_ENABLED\n        value: \"true\""
      ],
      [
        "      - key: VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"false\"",
        "      - key: VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED\n        value: \"true\""
      ]
    ] as const) {
      const blueprintSource = healthOnlyBlueprint().replace(before, after);
      expect(healthOnlyValidation({
        blueprintSource,
        evidence: healthOnlyEvidence(blueprintSource)
      }).failures).toContain("BLUEPRINT_RESOURCES");
    }
  });

  it("keeps provider browser connections closed in health-only mode", () => {
    const blueprintSource = healthOnlyBlueprint().replace(
      "connect-src 'self' https://caseproof-synthetic-tester-backend.onrender.com;",
      `connect-src 'self' https://caseproof-synthetic-tester-backend.onrender.com ${admittedProviderOrigin};`
    );
    expect(healthOnlyValidation({
      blueprintSource,
      evidence: healthOnlyEvidence(blueprintSource)
    }).failures).toContain("BLUEPRINT_CSP");
  });

  it("rejects admitted ingress that is not applied identically to both services", () => {
    const exact = admittedBlueprint();
    const block = "    ipAllowList:\n      - source: 192.0.2.44/32\n        description: Reviewed evaluator\n";
    const lastBlock = exact.lastIndexOf(block);
    const blueprintSource = `${exact.slice(0, lastBlock)}    ipAllowList:\n${exact.slice(lastBlock + block.length)}`;
    expect(admittedValidation({
      blueprintSource,
      evidence: admittedEvidence(blueprintSource)
    }).failures).toContain("BLUEPRINT_RESOURCES");
  });

  it("rejects IPv6 ingress because the Render adapter supports IPv4 CIDRs only", () => {
    const blueprintSource = admittedBlueprint().replaceAll("192.0.2.44/32", "2001:db8::44/128");
    const record = admittedEvidence(blueprintSource);
    expect(admittedValidation({
      blueprintSource,
      evidence: {
        ...record,
        ingress: { ...record.ingress, operatorCidrs: ["2001:db8::44/128"] }
      }
    }).failures).toContain("ADMISSION_EVIDENCE");
  });

  it.each(["0.0.0.0/0", "192.0.2.44/0"])("rejects unrestricted IPv4 ingress %s in every reviewed state", (cidr) => {
    for (const [blueprintSource, validate, record] of [
      [admittedBlueprint().replaceAll("192.0.2.44/32", cidr), admittedValidation, admittedEvidence],
      [healthOnlyBlueprint().replaceAll("192.0.2.44/32", cidr), healthOnlyValidation, healthOnlyEvidence]
    ] as const) {
      const evidenceRecord = record(blueprintSource);
      const result = validate({
        blueprintSource,
        evidence: {
          ...evidenceRecord,
          ingress: { ...evidenceRecord.ingress, operatorCidrs: [cidr] }
        }
      });
      expect(result.failures).toContain("ADMISSION_EVIDENCE");
    }
  });

  it.each([
    ["one broad range", ["192.0.2.0/24"]],
    ["two ranges covering all IPv4", ["0.0.0.0/1", "128.0.0.0/1"]]
  ])("rejects %s beyond the bounded operator address budget", (_label, cidrs) => {
    for (const [blueprintSource, validate, record] of [
      [withReviewedCidrs(admittedBlueprint(), cidrs), admittedValidation, admittedEvidence],
      [withReviewedCidrs(healthOnlyBlueprint(), cidrs), healthOnlyValidation, healthOnlyEvidence]
    ] as const) {
      const evidenceRecord = record(blueprintSource);
      const result = validate({
        blueprintSource,
        evidence: {
          ...evidenceRecord,
          ingress: { ...evidenceRecord.ingress, operatorCidrs: cidrs }
        }
      });
      expect(result.failures).toContain("ADMISSION_EVIDENCE");
    }
  });

  it("accepts exactly eight CIDRs and 32 reviewed addresses", () => {
    const cidrs = Array.from({ length: 8 }, (_value, index) => `192.0.2.${index * 4}/30`);
    for (const [blueprintSource, validate, record] of [
      [withReviewedCidrs(admittedBlueprint(), cidrs), admittedValidation, admittedEvidence],
      [withReviewedCidrs(healthOnlyBlueprint(), cidrs), healthOnlyValidation, healthOnlyEvidence]
    ] as const) {
      const evidenceRecord = record(blueprintSource);
      expect(validate({
        blueprintSource,
        evidence: {
          ...evidenceRecord,
          ingress: { ...evidenceRecord.ingress, operatorCidrs: cidrs }
        }
      })).toEqual({ ok: true, mode: evidenceRecord.status, failures: [] });
    }
  });

  it.each([
    ["33 addresses", ["192.0.2.0/27", "198.51.100.1/32"]],
    ["nine CIDRs", Array.from({ length: 9 }, (_value, index) => `192.0.2.${index}/32`)]
  ])("rejects the reviewed ingress boundary at %s", (_label, cidrs) => {
    for (const [blueprintSource, validate, record] of [
      [withReviewedCidrs(admittedBlueprint(), cidrs), admittedValidation, admittedEvidence],
      [withReviewedCidrs(healthOnlyBlueprint(), cidrs), healthOnlyValidation, healthOnlyEvidence]
    ] as const) {
      const evidenceRecord = record(blueprintSource);
      expect(validate({
        blueprintSource,
        evidence: {
          ...evidenceRecord,
          ingress: { ...evidenceRecord.ingress, operatorCidrs: cidrs }
        }
      }).failures).toContain("ADMISSION_EVIDENCE");
    }
  });

  it.each([
    ["missing provider source", (value: string) => value.replace(` ${admittedProviderOrigin};`, ";")],
    ["mismatched provider source", (value: string) => value.replace(admittedProviderOrigin, "https://other.identity.example")],
    ["wildcard provider source", (value: string) => value.replace(admittedProviderOrigin, "https://*.identity.example")],
    ["duplicate connect directive", (value: string) => value.replace("; frame-src", "; connect-src 'self'; frame-src")]
  ])("rejects admitted CSP with %s", (_label, mutate) => {
    const blueprintSource = mutate(admittedBlueprint());
    expect(admittedValidation({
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
    expect(admittedValidation({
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
    expect(admittedValidation({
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
      env: protectedConfiguration(admittedEvidence(blueprintSource)),
      now: admissionNow,
      write: (line: string) => output.push(line)
    });
    expect(code).toBe(0);
    expect(output).toEqual([
      "CASEPROOF_SYNTHETIC_TESTER_ADMISSION",
      "MODE=ADMITTED",
      "DECISION=PASS"
    ]);
  });

  it("emits health-only CLI output only for the reviewed transition pair", async () => {
    const blueprintSource = healthOnlyBlueprint();
    const evidenceSource = JSON.stringify(healthOnlyEvidence(blueprintSource));
    const output: string[] = [];
    const code = await main(["--expect-health-only"], {
      blueprintPath: "blueprint",
      evidencePath: "evidence",
      readFile: async (path: string) => path === "blueprint" ? blueprintSource : evidenceSource,
      now: admissionNow,
      write: (line: string) => output.push(line)
    });
    expect(code).toBe(0);
    expect(output).toEqual([
      "CASEPROOF_SYNTHETIC_TESTER_ADMISSION",
      "MODE=HEALTH_ONLY",
      "DECISION=PASS"
    ]);
  });

  it("supports explicit receipt paths for exact-SHA predecessor validation", async () => {
    const blueprintSource = healthOnlyBlueprint();
    const evidenceSource = JSON.stringify(healthOnlyEvidence(blueprintSource));
    const output: string[] = [];
    const code = await main([
      "--expect-health-only",
      "--blueprint-path", "receipt-blueprint",
      "--evidence-path", "receipt-evidence"
    ], {
      readFile: async (path: string) => path === "receipt-blueprint" ? blueprintSource : evidenceSource,
      now: admissionNow,
      write: (line: string) => output.push(line)
    });
    expect(code).toBe(0);
    expect(output).toContain("MODE=HEALTH_ONLY");
    expect(output).toContain("DECISION=PASS");
  });

  it("keeps isolated-tester admission manual, protected, exact-main, and side-effect free", () => {
    const workflow = readFileSync(
      resolve(repoRoot, ".github/workflows/caseproof-isolated-tester-admission.yml"),
      "utf8"
    );
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("deployed_sha:");
    expect(workflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(workflow).toContain("environment: caseproof-isolated-tester-admission");
    expect(workflow).toContain("CASEPROOF_ISOLATED_TESTER_ADMISSION_APPROVED");
    expect(workflow).toContain("CASEPROOF_ISOLATED_TESTER_HEALTH_ONLY_SHA");
    expect(workflow).toContain("CASEPROOF_ISOLATED_TESTER_HEALTH_ONLY_RUNTIME_REVIEW");
    expect(workflow).toContain("health-and-route-absence-reviewed");
    expect(workflow).toContain("git merge-base --is-ancestor");
    expect(workflow).toContain("git show");
    expect(workflow).toContain("fetch-depth: 0");
    expect(workflow).toContain("fixture-only-reviewed");
    expect(workflow).toContain("npm ci --prefix sync-backend --ignore-scripts");
    expect(workflow).toContain("--expect-health-only");
    expect(workflow).toContain("git merge-base --is-ancestor \"${DEPLOYED_SHA}\" \"${GITHUB_SHA}\"");
    expect(workflow).toContain("git show \"${DEPLOYED_SHA}:deploy/render/web-sync-caseproof-synthetic-tester.yaml\"");
    expect(workflow).toContain("--expected-commit \"${DEPLOYED_SHA}\"");
    expect(workflow).toContain("--blueprint-path \"${receipt_dir}/blueprint.yaml\"");
    expect(workflow).toContain("--evidence-path \"${receipt_dir}/evidence.json\"");
    expect(workflow).not.toContain("--expected-commit \"${GITHUB_SHA}\"");
    expect(workflow).toContain("--expect-admitted");
    for (const protectedName of [
      "OIDC_ISSUER",
      "OIDC_JWKS_URL",
      "VITE_OIDC_AUTHORITY",
      "VITE_OIDC_CLIENT_ID",
      "CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID",
      "CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT_SHA256",
      "CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL_SHA256",
      "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY",
      "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256",
      "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256",
      "CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON"
    ]) {
      expect(workflow).toContain(`secrets.${protectedName}`);
    }
    expect(workflow).toContain("persist-credentials: false");
    expect(workflow).toContain("actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5");
    expect(workflow).toContain("actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020");
    expect(workflow).not.toMatch(/^\s*push:/mu);
    expect(workflow).not.toMatch(/render deploy|trigger_deploy|update_environment_variables|curl\s+-X\s+(?:POST|PUT|PATCH|DELETE)/iu);
    expect(workflow).not.toMatch(/(?:echo|printf)[^\n]*secrets\./iu);
  });
});
