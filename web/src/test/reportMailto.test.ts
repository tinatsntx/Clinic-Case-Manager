import { describe, expect, it } from "vitest";
import { cdlLateRequestMailSubject, doctorReportMailSubject, mailtoHref } from "../domain/reportMailto";

describe("report mailto links", () => {
  it("builds a mailto href with encoded subject and body and no recipient", () => {
    const href = mailtoHref({ subject: "CCM Report - 2026-06-10", body: "Line one" });
    expect(href).toBe("mailto:?subject=CCM%20Report%20-%202026-06-10&body=Line%20one");
  });

  it("normalizes newlines to CRLF percent-encoding per RFC 6068", () => {
    const href = mailtoHref({ subject: "S", body: "a\nb\r\nc\rd" });
    expect(href).toBe("mailto:?subject=S&body=a%0D%0Ab%0D%0Ac%0D%0Ad");
  });

  it("percent-encodes characters that would break the href", () => {
    const href = mailtoHref({ subject: "A&B?C=D", body: "100% done & verified?" });
    expect(href).toContain("subject=A%26B%3FC%3DD");
    expect(href).toContain("body=100%25%20done%20%26%20verified%3F");
    // Only the structural separators survive unencoded: one ? and one &.
    expect(href.match(/\?/g)).toHaveLength(1);
    expect(href.match(/&/g)).toHaveLength(1);
    expect(href).not.toContain(" ");
  });

  it("encodes an explicit recipient when provided", () => {
    const href = mailtoHref({ subject: "S", body: "B", to: "front.desk@example.invalid" });
    expect(href.startsWith("mailto:front.desk%40example.invalid?")).toBe(true);
  });

  it("formats subjects to match the iPhone mail drafts", () => {
    expect(doctorReportMailSubject("Dr Synthetic", "2026-06-10")).toBe(
      "CCM Daily Case Status Report - Dr Synthetic - 2026-06-10"
    );
    expect(doctorReportMailSubject("   ", "2026-06-10")).toBe("CCM Daily Case Status Report - 2026-06-10");
    expect(cdlLateRequestMailSubject("2026-06-10")).toBe("CDL Late Cases Status Request - 2026-06-10");
  });
});
