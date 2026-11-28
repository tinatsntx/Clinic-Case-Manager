import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pendingReviewReasonSchema } from "../src/validation/pendingReview";

// The iPhone keeps its own copy of the closed failure-code list and the request ID pattern
// (IP-14), and projects its pending-review reasons to the backend. These checks fail when
// either side changes without the other.
function readRepoFile(path: string): string {
  return readFileSync(resolve(__dirname, "..", "..", path), "utf8").replace(/\r\n/g, "\n");
}

describe("iPhone support reference and review-reason boundary", () => {
  it("mirrors the backend failure-code list exactly", () => {
    const backend = readRepoFile("sync-backend/src/observability/failureCodes.ts");
    const swift = readRepoFile("Sources/Services/WebCDLSyncClient.swift");
    const backendCodes = [...backend.matchAll(/^ {2}([a-z_]+): \{ component:/gmu)].map((match) => match[1]).sort();
    const swiftBlock = /private static let failureCodes: Set<String> = \[([\s\S]*?)\]/u.exec(swift)?.[1] ?? "";
    const swiftCodes = [...swiftBlock.matchAll(/"([a-z_]+)"/gu)].map((match) => match[1]).sort();

    expect(backendCodes.length).toBeGreaterThan(0);
    expect(swiftCodes).toEqual(backendCodes);
  });

  it("mirrors the backend request ID pattern exactly", () => {
    const backend = readRepoFile("sync-backend/src/observability/requestContext.ts");
    const swift = readRepoFile("Sources/Services/WebCDLSyncClient.swift");
    const backendPattern = /^const uuid = \/(.+)\/[a-z]*;$/mu.exec(backend)?.[1];
    const swiftPattern = /private static let requestIdPattern =\s*#"(.+)"#/u.exec(swift)?.[1];

    expect(backendPattern).toBeDefined();
    expect(swiftPattern).toBe(backendPattern);
  });

  it("accepts the restore rebaseline review reasons the iPhone emits", () => {
    for (const reason of ["rebaseline_version_needs_review", "server_missing_after_rebaseline", "server_restored"]) {
      expect(pendingReviewReasonSchema.safeParse(reason).success).toBe(true);
    }
  });
});
