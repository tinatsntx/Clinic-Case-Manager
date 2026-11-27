import { describe, expect, it } from "vitest";
import { improvementBuildVersionFrom } from "./contracts";

describe("improvementBuildVersionFrom", () => {
  it("keeps a build commit the improvement event contract accepts", () => {
    expect(improvementBuildVersionFrom("a1b2c3d4")).toBe("a1b2c3d4");
    expect(improvementBuildVersionFrom("2026.11.27-1")).toBe("2026.11.27-1");
  });

  it("falls back to web.local for labels the contract would reject, so tracking is not silently dropped", () => {
    // Synthetic staging and the local compose stack build with these labels (no digit).
    expect(improvementBuildVersionFrom("ccm-caseproof-synthetic-staging")).toBe("web.local");
    expect(improvementBuildVersionFrom("local")).toBe("web.local");
    expect(improvementBuildVersionFrom("")).toBe("web.local");
    expect(improvementBuildVersionFrom(undefined)).toBe("web.local");
    expect(improvementBuildVersionFrom("has spaces 1")).toBe("web.local");
  });
});
