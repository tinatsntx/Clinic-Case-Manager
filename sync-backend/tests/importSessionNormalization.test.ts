import { describe, expect, it } from "vitest";
import { normalizeCode } from "../src/services/importSessionService";

describe("import session normalization", () => {
  it("normalizes typical formatted codes by removing hyphens", () => {
    expect(normalizeCode("A1B2-C3D4")).toBe("A1B2C3D4");
    expect(normalizeCode("1234-5678-90AB-CDEF")).toBe("1234567890ABCDEF");
  });

  it("converts all letters to uppercase", () => {
    expect(normalizeCode("a1b2")).toBe("A1B2");
    expect(normalizeCode("xyz-123")).toBe("XYZ123");
  });

  it("removes spaces and unexpected punctuation", () => {
    expect(normalizeCode(" A1B2 C3D4 ")).toBe("A1B2C3D4");
    expect(normalizeCode("A1.B2_C3!D4")).toBe("A1B2C3D4");
  });

  it("returns an empty string if all characters are invalid", () => {
    expect(normalizeCode("---")).toBe("");
    expect(normalizeCode("   ")).toBe("");
    expect(normalizeCode("!@#$%^&*()")).toBe("");
  });

  it("handles empty strings", () => {
    expect(normalizeCode("")).toBe("");
  });

  it("leaves already normalized codes unchanged", () => {
    expect(normalizeCode("A1B2C3D4")).toBe("A1B2C3D4");
    expect(normalizeCode("XYZ123")).toBe("XYZ123");
  });
});
