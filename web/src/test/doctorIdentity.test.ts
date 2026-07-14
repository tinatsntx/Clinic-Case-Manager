import { describe, expect, it } from "vitest";
import { doctorIdentityKey } from "../domain/doctorIdentity";

describe("doctorIdentityKey", () => {
  it("groups punctuation, title, and credential aliases like the iPhone app", () => {
    expect(doctorIdentityKey("Dr. Jane Q. Smith, DDS")).toBe("JANE Q SMITH");
    expect(doctorIdentityKey("Doctor Jane Q Smith DMD")).toBe("JANE Q SMITH");
    expect(doctorIdentityKey(" Provider   Jane Q Smith, PhD ")).toBe("JANE Q SMITH");
  });

  it("uses normalized original text when every token is a dropped title", () => {
    expect(doctorIdentityKey("  Dr.  ")).toBe("DR.");
  });
});
