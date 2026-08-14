import { describe, expect, it } from "vitest";
import { pathForRoute, routeFromLocation } from "./routes";

describe("URL routes", () => {
  it.each([
    ["/", "", { name: "dashboard" }],
    ["/cases", "?filter=overdue", { name: "cases", filter: "overdue" }],
    ["/cases/new", "", { name: "new" }],
    ["/cases/case-123", "", { name: "detail", id: "case-123" }],
    ["/cases/case-123/edit", "", { name: "edit", id: "case-123" }],
    ["/caseproof", "", { name: "caseproof", view: "home" }],
    ["/caseproof/trial", "", { name: "caseproof", view: "trial" }],
    ["/caseproof/internal-test", "", { name: "caseproof", view: "internal-test" }],
    ["/caseproof/reference", "", { name: "caseproof", view: "reference" }],
    ["/privacy", "", { name: "privacy" }]
  ])("parses %s", (pathname, search, expected) => {
    expect(routeFromLocation(pathname, search)).toEqual(expected);
  });

  it("falls back to the dashboard for an unknown route", () => {
    expect(routeFromLocation("/does-not-exist")).toEqual({ name: "dashboard" });
  });

  it("serializes deep links without losing route state", () => {
    expect(pathForRoute({ name: "detail", id: "case 123" })).toBe("/cases/case%20123");
    expect(pathForRoute({ name: "patients", selectedPatientId: "patient/1" })).toBe(
      "/patients?patient=patient%2F1"
    );
    expect(pathForRoute({ name: "caseproof", view: "reference" })).toBe("/caseproof/reference");
    expect(pathForRoute({ name: "caseproof", view: "internal-test" })).toBe(
      "/caseproof/internal-test"
    );
  });
});
