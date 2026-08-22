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
    );
}

function admittedEvidence(blueprintSource: string) {
  return {
    ...evidence(),
    status: "admitted",
    providerReady: true,
    reviewedAt: "2026-08-22T12:00:00.000Z",
    blueprintSha256: sha256(blueprintSource),
    ingress: {
      ...evidence().ingress,
      rulesReviewed: true,
      operatorCidrs: ["192.0.2.44/32"]
    },
    auth: {
      ...evidence().auth,
      providerConfigurationSha256: "a".repeat(64)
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
    ["automatic deploy", "    autoDeploy: false", "    autoDeploy: true"]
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

  it.each([
    ["provider hash", (record: ReturnType<typeof admittedEvidence>) => ({ ...record, auth: { ...record.auth, providerConfigurationSha256: null } })],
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
