import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const requireScript = createRequire(import.meta.url);
const { cursorVersion, logIsClean, logProblems, releaseRejectedMigration, sameReceipts, upgradeMatches } = requireScript(
  resolve(process.cwd(), "../scripts/web-sync-ci-version-matrix.cjs")
);

const receipt = (version: number, filename = `${String(version).padStart(3, "0")}_fictional.sql`) => ({
  version,
  filename,
  checksum_sha256: "a".repeat(64),
  applied_at: "2026-11-28 00:00:00+00",
  receipt_xid: String(version + 1000)
});

describe("clinic API version matrix", () => {
  it("requires the full receipt identity, including the original apply time and inserting transaction", () => {
    const original = [receipt(1), receipt(2)];
    expect(sameReceipts(original, structuredClone(original))).toBe(true);
    expect(sameReceipts(original, original.slice(1))).toBe(false);
    for (const change of [
      { version: 3 },
      { filename: "001_other.sql" },
      { checksum_sha256: "b".repeat(64) },
      { applied_at: "2026-11-28 01:00:00+00" },
      { receipt_xid: "999" }
    ]) {
      expect(sameReceipts(original, [{ ...original[0], ...change }, original[1]])).toBe(false);
    }
  });

  it("requires the 42 old receipts, every candidate file and the update trigger migration", () => {
    const baseline = Array.from({ length: 42 }, (_, index) => receipt(index + 1));
    const suffix = [receipt(43), receipt(48, "048_cdl_case_sync_xid_update_trigger.sql"), receipt(49)];
    const upgraded = [...baseline, ...suffix];
    const files = upgraded.map((row) => row.filename);
    expect(upgradeMatches(baseline, upgraded, files)).toBe(true);
    expect(upgradeMatches(baseline.slice(1), upgraded, files)).toBe(false);
    expect(upgradeMatches(baseline, upgraded.slice(0, -1), files)).toBe(false);
    expect(upgradeMatches(baseline, [...baseline, suffix[0], suffix[2]], files.filter((name) => !name.startsWith("048"))))
      .toBe(false);
    expect(upgradeMatches(baseline, [...baseline, suffix[1], suffix[0], suffix[2]], files)).toBe(false);
    expect(upgradeMatches(baseline, [{ ...baseline[0], receipt_xid: "999" }, ...upgraded.slice(1)], files)).toBe(false);
  });

  it("recognizes the archived CLI refusal and fails on other exit paths", () => {
    const refusal = {
      status: 1, signal: null,
      stderr: "Applied migration 043_cdl_case_soft_restore_audit_action.sql is missing from this release.\r\n"
    };
    expect(releaseRejectedMigration(refusal)).toBe(true);
    for (const change of [
      { status: 0 },
      { signal: "SIGTERM" },
      { error: new Error("spawn failure") },
      { stderr: "Applied migration 043_cdl_case_soft_restore_audit_action.sql has changed." }
    ]) {
      expect(releaseRejectedMigration({ ...refusal, ...change })).toBe(false);
    }
  });

  it("reads the wire version from the issued cursor and rejects an unreadable payload", () => {
    const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    expect(cursorVersion(encoded({ v: 1 }))).toBe(1);
    expect(cursorVersion(encoded({ v: 3 }))).toBe(3);
    expect(cursorVersion(encoded(null))).toBeUndefined();
    expect(cursorVersion("invalid")).toBeUndefined();
    expect(cursorVersion(null)).toBeUndefined();
  });

  it("requires INFO pairs for exercised requests and catches sensitive output", () => {
    const id = "00000000-0000-4000-8000-00000c1c0137";
    const casePath = `/v1/cdl-cases/${id}`;
    const request = { method: "GET", path: casePath, status: 200 };
    const token = "fictional-ci-secret";
    const log = (url: string) => [
      { level: 30, reqId: "one", msg: "incoming request", req: { method: "GET", url } },
      { level: 30, reqId: "one", msg: "request completed", res: { statusCode: 200 } }
    ].map((entry) => JSON.stringify(entry)).join("\n");
    expect(logIsClean(log(casePath), [request], token)).toBe(true);
    expect(logIsClean(log("/v1/cdl-cases/:id"), [request], token)).toBe(true);
    const session = "/v1/imports/iphone-backup/sessions/81b265d4-9ac7-4b6c-ae6f-95c86c566281";
    const issuedSession = { ...request, path: session };
    expect(logIsClean(log(session), [issuedSession], token)).toBe(true);
    expect(logIsClean(log("/v1/imports/iphone-backup/sessions/:id"), [issuedSession], token)).toBe(true);
    expect(logIsClean(log(casePath), [issuedSession], token)).toBe(false);
    expect(logIsClean("", [request], token)).toBe(false);
    expect(logIsClean(log(casePath), [request, request], token)).toBe(false);
    expect(logIsClean(log(casePath), [{ ...request, status: 400 }], token)).toBe(false);
    expect(logIsClean(`${log(casePath)}\n${token}`, [request], token)).toBe(false);
    expect(logIsClean(`${log(casePath)}\nLOGSENTINEL`, [request], token)).toBe(false);
    expect(logProblems(log(casePath), [request], token)).toEqual([]);
    expect(logProblems(log(casePath), [{ ...request, status: 400 }], token)).toEqual(["unlogged:GET /v1/cdl-cases/:id 400"]);
    expect(logProblems(`${log(casePath)}\nLOGSENTINEL`, [request], token)).toEqual(["pattern:fixture sentinel marker"]);
    expect(logProblems(log(casePath), [], token)).toEqual(["no_requests"]);
  });
});
