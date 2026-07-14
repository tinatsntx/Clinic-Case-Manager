import { describe, expect, it } from "vitest";
import {
  DEFAULT_CDL_TURNAROUND_WORKDAYS,
  buildTurnaroundContext,
  caseTypeDisplayLabel,
  configuredWorkdaysForCaseType,
  effectiveWorkdaysForCaseType,
  isAtCdlCase,
  isOpenCdlCase,
  isOverdueAtCdl,
  lateBusinessDays,
  normalizedCaseTypeKey,
  observedTurnaroundWorkdays,
  sanitizeCdlTurnaroundRuleSettings,
  sanitizeTurnaroundWorkdays,
  turnaroundCaseTypeForRecord
} from "../src/reporting/cdlTurnaround";
import type { CDLCaseSyncEnvelope } from "../src/types";

let caseCounter = 0;

function makeCase(
  recordOverrides: Partial<CDLCaseSyncEnvelope["record"]> = {},
  syncOverrides: Partial<CDLCaseSyncEnvelope["sync"]> = {}
): CDLCaseSyncEnvelope {
  caseCounter += 1;
  const id = `00000000-0000-0000-0000-${String(caseCounter).padStart(12, "0")}`;
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-06-01T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider",
      patientIdentifier: "SYNTHETIC, S0000",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "CN-1",
      digitalCase: null,
      deliveryMode: null,
      product: null,
      tooth: null,
      shade: null,
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: null,
      nextWalkoverDate: null,
      sentToCdlAt: "2026-06-01",
      receivedFromCdlAt: null,
      completedAt: null,
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
      needsReview: false,
      ...recordOverrides
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: "2026-06-01T14:00:00.000Z",
      updatedAt: "2026-06-01T14:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "iphone",
      sourceDeviceId: "iphone",
      updatedByUserId: null,
      conflict: null,
      ...syncOverrides
    }
  };
}

describe("backend CDL turnaround - normalization and sanitization", () => {
  it("normalizes case-type keys and labels like the web engine", () => {
    expect(normalizedCaseTypeKey("  Crown / Bridge!! ")).toBe("crown bridge");
    expect(normalizedCaseTypeKey(null)).toBe("unspecified");
    expect(caseTypeDisplayLabel("  Crown   Bridge ")).toBe("Crown Bridge");
    expect(caseTypeDisplayLabel("")).toBe("Unspecified");
  });

  it("matches the iPhone product-aware case classification", () => {
    expect(turnaroundCaseTypeForRecord({ caseType: "RPD", product: "Denture upper and lower partial denture" }))
      .toBe("Denture + RPD Combo");
    expect(turnaroundCaseTypeForRecord({ caseType: "Outgoing", product: "Implant crown" })).toBe("Implant");
    expect(turnaroundCaseTypeForRecord({ caseType: "partial", product: null })).toBe("RPD");
  });

  it("clamps workdays into 1..60 and rounds", () => {
    expect(DEFAULT_CDL_TURNAROUND_WORKDAYS).toBe(11);
    expect(sanitizeTurnaroundWorkdays(0)).toBe(1);
    expect(sanitizeTurnaroundWorkdays(100)).toBe(60);
    expect(sanitizeTurnaroundWorkdays(7.6)).toBe(8);
    expect(sanitizeTurnaroundWorkdays("13")).toBe(13);
    expect(sanitizeTurnaroundWorkdays("junk")).toBe(11);
  });

  it("sanitizes settings objects and normalizes override keys", () => {
    const sanitized = sanitizeCdlTurnaroundRuleSettings({
      defaultWorkdays: 200,
      caseTypeOverrides: { "Full Arch!!": 0, Implant: "x" }
    });
    expect(sanitized.defaultWorkdays).toBe(60);
    expect(sanitized.caseTypeOverrides["full arch"]).toBe(1);
    expect(sanitized.caseTypeOverrides.implant).toBe(11);
    expect(sanitizeCdlTurnaroundRuleSettings(null)).toEqual({ defaultWorkdays: 11, caseTypeOverrides: {} });
    expect(configuredWorkdaysForCaseType("CROWN", { defaultWorkdays: 11, caseTypeOverrides: { crown: 5 } })).toBe(5);
  });
});

describe("backend CDL turnaround - observed turnaround", () => {
  it("counts clinic-local business days from sent to returned with completedAt fallback", () => {
    expect(observedTurnaroundWorkdays({ sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-08", completedAt: null })).toBe(5);
    expect(observedTurnaroundWorkdays({ sentToCdlAt: "2026-06-01", receivedFromCdlAt: null, completedAt: "2026-06-04" })).toBe(3);
  });

  it("returns null for missing or inverted dates", () => {
    expect(observedTurnaroundWorkdays({ sentToCdlAt: null, receivedFromCdlAt: "2026-06-04", completedAt: null })).toBeNull();
    expect(observedTurnaroundWorkdays({ sentToCdlAt: "2026-06-08", receivedFromCdlAt: "2026-06-01", completedAt: null })).toBeNull();
  });
});

describe("backend CDL turnaround - overdue rule", () => {
  it("uses the eleven-workday default and ignores requested return dates", () => {
    const row = makeCase({ requestedReturnDate: "2026-06-03" });
    const context = buildTurnaroundContext([row]);

    expect(isOverdueAtCdl(row, "2026-06-16", context)).toBe(false);
    expect(isOverdueAtCdl(row, "2026-06-17", context)).toBe(true);
  });

  it("matches the iPhone awaiting-return eligibility and as-of timing", () => {
    const context = buildTurnaroundContext([]);
    expect(isOverdueAtCdl(makeCase({ status: "intake" }), "2026-06-17", context)).toBe(true);
    expect(isOverdueAtCdl(makeCase({ status: "rework" }), "2026-06-17", context)).toBe(true);
    expect(isOverdueAtCdl(makeCase({ direction: "Incoming", status: "intake" }), "2026-06-17", context)).toBe(false);
    expect(isOverdueAtCdl(makeCase({ receivedFromCdlAt: "2026-06-02" }), "2026-06-17", context)).toBe(false);
    const receivedLater = makeCase({ receivedFromCdlAt: "2026-06-18" });
    expect(isOverdueAtCdl(receivedLater, "2026-06-17", context)).toBe(true);
    expect(isOverdueAtCdl(receivedLater, "2026-06-18", context)).toBe(false);
    expect(isOverdueAtCdl(makeCase({ status: "completed" }), "2026-06-17", context)).toBe(false);
    expect(isOverdueAtCdl(makeCase({}, { deletedAt: "2026-06-02T00:00:00.000Z" }), "2026-06-17", context)).toBe(false);
    expect(isOverdueAtCdl(makeCase({ sentToCdlAt: null }), "2026-06-17", context)).toBe(false);

    expect(isOpenCdlCase(makeCase({ status: "completed" }))).toBe(false);
    expect(isOpenCdlCase(makeCase({ status: "rework" }))).toBe(true);
    expect(isAtCdlCase(makeCase({ status: "at-CDL" }))).toBe(true);
  });

  it("applies case-type overrides to the overdue rule", () => {
    const row = makeCase({ caseType: "Crown" });
    const context = buildTurnaroundContext([row], { defaultWorkdays: 11, caseTypeOverrides: { crown: 3 } });

    expect(isOverdueAtCdl(row, "2026-06-04", context)).toBe(false);
    expect(isOverdueAtCdl(row, "2026-06-05", context)).toBe(true);
  });

  it("extends the effective rule to the completed-average ceiling", () => {
    const completed = makeCase({
      status: "completed",
      sentToCdlAt: "2026-04-06",
      receivedFromCdlAt: "2026-04-23",
      completedAt: "2026-04-23"
    });
    const open = makeCase({ sentToCdlAt: "2026-04-06" });
    const context = buildTurnaroundContext([completed, open]);

    expect(effectiveWorkdaysForCaseType("Crown", context)).toBe(13);
    expect(context.averageWorkdaysByCaseType.crown).toBe(13);
    expect(context.completedSamplesByCaseType.crown).toBe(1);
    expect(isOverdueAtCdl(open, "2026-04-23", context)).toBe(false);
    expect(isOverdueAtCdl(open, "2026-04-24", context)).toBe(true);
    expect(lateBusinessDays(open, "2026-04-23", context)).toBeNull();
    expect(lateBusinessDays(open, "2026-04-24", context)).toBe(1);
  });

  it("applies adaptive history to the product-aware denture and RPD combination", () => {
    const product = "Denture upper and lower partial denture";
    const completed = makeCase({
      caseType: "RPD",
      product,
      status: "completed",
      sentToCdlAt: "2026-04-06",
      receivedFromCdlAt: "2026-04-24",
      completedAt: "2026-04-24"
    });
    const open = makeCase({ caseType: "RPD", product, sentToCdlAt: "2026-04-06" });
    const unrelatedRpd = makeCase({
      caseType: "RPD",
      product: "Partial denture",
      status: "completed",
      sentToCdlAt: "2026-04-06",
      receivedFromCdlAt: "2026-04-08",
      completedAt: "2026-04-08"
    });
    const context = buildTurnaroundContext([completed, open, unrelatedRpd]);

    expect(effectiveWorkdaysForCaseType("Denture + RPD Combo", context)).toBe(14);
    expect(context.averageWorkdaysByCaseType["denture rpd combo"]).toBe(14);
    expect(context.averageWorkdaysByCaseType.rpd).toBe(2);
    expect(isOverdueAtCdl(open, "2026-04-24", context)).toBe(false);
    expect(isOverdueAtCdl(open, "2026-04-27", context)).toBe(true);
  });

  it("rounds fractional averages up before comparing to the configured rule", () => {
    const fast = makeCase({ status: "completed", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-03" });
    const slow = makeCase({ status: "completed", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-08" });
    const context = buildTurnaroundContext([fast, slow], { defaultWorkdays: 11, caseTypeOverrides: { crown: 3 } });

    expect(context.averageWorkdaysByCaseType.crown).toBe(3.5);
    expect(effectiveWorkdaysForCaseType("Crown", context)).toBe(4);
  });

  it("excludes deleted, unreturned, and other-type rows from averages", () => {
    const counted = makeCase({ status: "completed", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-08" });
    const otherType = makeCase({ caseType: "Bridge", status: "completed", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-15" });
    const unreturned = makeCase({});
    const deleted = makeCase(
      { status: "completed", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-15" },
      { deletedAt: "2026-06-16T00:00:00.000Z" }
    );
    const context = buildTurnaroundContext([counted, otherType, unreturned, deleted]);

    expect(context.averageWorkdaysByCaseType.crown).toBe(5);
    expect(context.completedSamplesByCaseType.crown).toBe(1);
    expect(context.averageWorkdaysByCaseType.bridge).toBe(10);
  });

  it("falls back to configured workdays for unseen case types", () => {
    const context = buildTurnaroundContext([], { defaultWorkdays: 11, caseTypeOverrides: { implant: 20 } });
    expect(effectiveWorkdaysForCaseType("Veneer", context)).toBe(11);
    expect(effectiveWorkdaysForCaseType("Implant", context)).toBe(20);
  });
});

describe("backend CDL turnaround - clinic timezone boundaries", () => {
  it("anchors sent timestamps to the clinic-local day, not the UTC day", () => {
    // 2026-06-02T01:00Z is 20:00 CDT on June 1 in Chicago.
    const row = makeCase({ sentToCdlAt: "2026-06-02T01:00:00.000Z" });

    const chicago = buildTurnaroundContext([row]);
    expect(isOverdueAtCdl(row, "2026-06-16", chicago)).toBe(false);
    expect(isOverdueAtCdl(row, "2026-06-17", chicago)).toBe(true);

    const utc = buildTurnaroundContext([row], undefined, "UTC");
    expect(isOverdueAtCdl(row, "2026-06-17", utc)).toBe(false); // sent counts as June 2 in UTC
    expect(isOverdueAtCdl(row, "2026-06-18", utc)).toBe(true);
  });
});
