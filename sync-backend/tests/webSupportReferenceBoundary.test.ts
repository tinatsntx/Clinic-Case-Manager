import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The web desk keeps its own copy of the closed failure-code list and the request ID
// pattern (WEB-13) so free text never reaches a staff support reference. These checks
// fail when either side changes without the other.
function readRepoFile(path: string): string {
  return readFileSync(resolve(__dirname, "..", "..", path), "utf8").replace(/\r\n/g, "\n");
}

describe("web support reference boundary", () => {
  it("mirrors the backend failure-code list exactly", () => {
    const backend = readRepoFile("sync-backend/src/observability/failureCodes.ts");
    const web = readRepoFile("web/src/api/client.ts");
    const backendCodes = [...backend.matchAll(/^ {2}([a-z_]+): \{ component:/gmu)].map((match) => match[1]).sort();
    const webBlock = /const supportFailureCodes = new Set\(\[([\s\S]*?)\]\);/u.exec(web)?.[1] ?? "";
    const webCodes = [...webBlock.matchAll(/"([a-z_]+)"/gu)].map((match) => match[1]).sort();

    expect(backendCodes.length).toBeGreaterThan(0);
    expect(webCodes).toEqual(backendCodes);
  });

  it("mirrors the backend request ID pattern exactly", () => {
    const backend = readRepoFile("sync-backend/src/observability/requestContext.ts");
    const web = readRepoFile("web/src/api/client.ts");
    const backendPattern = /^const uuid = (\/.+\/[a-z]*);$/mu.exec(backend)?.[1];
    const webPattern = /^const requestIdPattern = (\/.+\/[a-z]*);$/mu.exec(web)?.[1];

    expect(backendPattern).toBeDefined();
    expect(webPattern).toBe(backendPattern);
  });
});
