import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  main,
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
});
