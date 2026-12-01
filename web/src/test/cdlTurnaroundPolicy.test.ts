import { describe, expect, it } from "vitest";
import {
  CDL_TURNAROUND_SETTINGS_STORAGE_KEY,
  DEFAULT_CDL_TURNAROUND_WORKDAYS,
  averageTurnaroundForCaseType,
  caseTypeDisplayLabel,
  caseTypeTurnaroundStats,
  defaultCdlTurnaroundRuleSettings,
  earliestFeasibleReturnDate,
  effectiveTurnaroundWorkdaysForCase,
  loadCdlTurnaroundRuleSettings,
  normalizedCaseTypeKey,
  observedTurnaroundForCase,
  requestedReturnFeasibility,
  sanitizeCdlTurnaroundRuleSettings,
  sanitizeTurnaroundWorkdays,
  saveCdlTurnaroundRuleSettings,
  turnaroundWorkdaysForCaseType,
  type CdlTurnaroundRuleSettings
} from "../domain/cdlTurnaroundPolicy";
import type { CDLCaseSyncEnvelope } from "../types";

// Calendar anchor used throughout: Mon 2026-06-01 .. Thu 2026-06-18 is a clean
// run of weekdays with no holiday (Juneteenth lands on Fri 2026-06-19). Plain
// `YYYY-MM-DD` strings are parsed as local midnight, so expected business-day
// math is timezone-stable.

function makeCase(
  recordOverrides: Partial<CDLCaseSyncEnvelope["record"]> = {},
  syncOverrides: Partial<CDLCaseSyncEnvelope["sync"]> = {}
): CDLCaseSyncEnvelope {
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: "00000000-0000-0000-0000-000000000201",
      caseDate: "2026-06-01",
      direction: "Outgoing",
      status: "completed",
      providerName: "Synthetic Provider",
      patientIdentifier: "SYNTHETIC, S0000",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId: "CN-1",
      digitalCase: false,
      deliveryMode: "walk-over",
      product: "Crown",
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
      stableId: "00000000-0000-0000-0000-000000000201",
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

// Completed Crown rows whose observed turnaround averages exactly 4 workdays
// (5 and 3), used to exercise the average/effective/stats paths.
function crownHistoryAveraging4(): CDLCaseSyncEnvelope[] {
  return [
    makeCase({ caseType: "Crown", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-08" }), // 5 workdays
    makeCase({ caseType: "Crown", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-04" }) // 3 workdays
  ];
}

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    }
  } as Storage;
}

describe("CDL turnaround policy - normalization helpers", () => {
  it("normalizes case-type keys and labels", () => {
    expect(normalizedCaseTypeKey("  Crown / Bridge!! ")).toBe("crown bridge");
    expect(normalizedCaseTypeKey(null)).toBe("unspecified");
    expect(normalizedCaseTypeKey("")).toBe("unspecified");
    expect(caseTypeDisplayLabel("  Crown   Bridge ")).toBe("Crown Bridge");
    expect(caseTypeDisplayLabel(null)).toBe("Unspecified");
    expect(caseTypeDisplayLabel("")).toBe("Unspecified");
  });
});

describe("CDL turnaround policy - configured workdays", () => {
  it("returns the global default when there is no override", () => {
    expect(DEFAULT_CDL_TURNAROUND_WORKDAYS).toBe(11);
    expect(turnaroundWorkdaysForCaseType("Crown")).toBe(11);
    expect(defaultCdlTurnaroundRuleSettings().defaultWorkdays).toBe(11);
  });

  it("applies a case-type override regardless of label punctuation/casing", () => {
    const settings: CdlTurnaroundRuleSettings = {
      defaultWorkdays: 11,
      caseTypeOverrides: { crown: 5 },
      caseTypeLabels: { crown: "Crown" }
    };
    expect(turnaroundWorkdaysForCaseType("Crown", settings)).toBe(5);
    expect(turnaroundWorkdaysForCaseType("CROWN", settings)).toBe(5);
    expect(turnaroundWorkdaysForCaseType("Bridge", settings)).toBe(11);
  });
});

describe("CDL turnaround policy - observed turnaround", () => {
  it("counts business days between sent and returned", () => {
    expect(
      observedTurnaroundForCase(makeCase({ sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-08" }))
    ).toBe(5);
  });

  it("falls back to completedAt when receivedFromCdlAt is null", () => {
    expect(
      observedTurnaroundForCase(makeCase({ sentToCdlAt: "2026-06-01", receivedFromCdlAt: null, completedAt: "2026-06-04" }))
    ).toBe(3);
  });

  it("returns null for missing or inverted dates", () => {
    expect(observedTurnaroundForCase(makeCase({ sentToCdlAt: null, receivedFromCdlAt: "2026-06-04" }))).toBeNull();
    expect(observedTurnaroundForCase(makeCase({ sentToCdlAt: "2026-06-04", receivedFromCdlAt: null, completedAt: null }))).toBeNull();
    expect(observedTurnaroundForCase(makeCase({ sentToCdlAt: "2026-06-08", receivedFromCdlAt: "2026-06-01" }))).toBeNull();
  });
});

describe("CDL turnaround policy - average by case type", () => {
  it("averages only matching, non-deleted, returned rows", () => {
    const cases = [
      ...crownHistoryAveraging4(),
      makeCase({ caseType: "Bridge", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-09" }), // other type
      makeCase({ caseType: "Crown", sentToCdlAt: "2026-06-01", receivedFromCdlAt: null, status: "at-CDL" }), // not returned
      makeCase({ caseType: "Crown", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-15" }, { deletedAt: "2026-06-16T00:00:00.000Z" }) // deleted
    ];
    expect(averageTurnaroundForCaseType("Crown", cases)).toEqual({ averageWorkdays: 4, completedCases: 2 });
  });

  it("reports null average when there are no completed samples", () => {
    expect(averageTurnaroundForCaseType("Implant", crownHistoryAveraging4())).toEqual({
      averageWorkdays: null,
      completedCases: 0
    });
  });
});

describe("CDL turnaround policy - effective workdays", () => {
  it("keeps the configured rule when the observed average is shorter", () => {
    const result = effectiveTurnaroundWorkdaysForCase({ caseType: "Crown" }, defaultCdlTurnaroundRuleSettings(), crownHistoryAveraging4());
    expect(result).toEqual({ configuredWorkdays: 11, effectiveWorkdays: 11, averageWorkdays: 4, completedCases: 2 });
  });

  it("lengthens to the ceiling of the average when observed work runs longer than the configured rule", () => {
    const settings: CdlTurnaroundRuleSettings = {
      defaultWorkdays: 11,
      caseTypeOverrides: { crown: 3 },
      caseTypeLabels: { crown: "Crown" }
    };
    const result = effectiveTurnaroundWorkdaysForCase({ caseType: "Crown" }, settings, crownHistoryAveraging4());
    expect(result).toEqual({ configuredWorkdays: 3, effectiveWorkdays: 4, averageWorkdays: 4, completedCases: 2 });
  });

  it("rounds a fractional average up before comparing to the configured rule", () => {
    const settings: CdlTurnaroundRuleSettings = {
      defaultWorkdays: 11,
      caseTypeOverrides: { crown: 3 },
      caseTypeLabels: { crown: "Crown" }
    };
    // observed 5 and 2 -> average 3.5 -> ceil 4 -> effective max(3, 4) = 4
    const cases = [
      makeCase({ caseType: "Crown", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-08" }),
      makeCase({ caseType: "Crown", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-03" })
    ];
    const result = effectiveTurnaroundWorkdaysForCase({ caseType: "Crown" }, settings, cases);
    expect(result.averageWorkdays).toBe(3.5);
    expect(result.effectiveWorkdays).toBe(4);
    expect(result.configuredWorkdays).toBe(3);
  });
});

describe("CDL turnaround policy - earliest feasible return date", () => {
  it("adds the effective workdays to the sent date", () => {
    const earliest = earliestFeasibleReturnDate(
      { caseDate: "2026-06-01", sentToCdlAt: "2026-06-01", caseType: "Crown" },
      defaultCdlTurnaroundRuleSettings(),
      []
    );
    expect(earliest?.getTime()).toBe(new Date("2026-06-16T00:00:00-05:00").getTime());
  });

  it("returns null when there is no start date", () => {
    expect(
      earliestFeasibleReturnDate({ caseDate: "", sentToCdlAt: null, caseType: "Crown" }, defaultCdlTurnaroundRuleSettings(), [])
    ).toBeNull();
  });
});

describe("CDL turnaround policy - requested return feasibility warning", () => {
  it("flags a requested date earlier than the configured rule can support", () => {
    const settings = defaultCdlTurnaroundRuleSettings(); // 11 workdays, no history -> earliest 2026-06-16
    const record = { caseDate: "2026-06-01", sentToCdlAt: "2026-06-01", caseType: "Crown" } as const;

    const tooSoon = requestedReturnFeasibility({ ...record, requestedReturnDate: "2026-06-15" }, settings, []);
    expect(tooSoon?.feasible).toBe(false);
    expect(tooSoon?.effectiveWorkdays).toBe(11);
    expect(tooSoon?.averageWorkdays).toBeNull();
    expect(tooSoon?.completedCases).toBe(0);
    expect(tooSoon?.caseType).toBe("Crown");
    expect(tooSoon?.caseTypeKey).toBe("crown");
    expect(tooSoon?.earliestFeasibleDate.getTime()).toBe(new Date("2026-06-16T00:00:00-05:00").getTime());

    const exactBoundary = requestedReturnFeasibility({ ...record, requestedReturnDate: "2026-06-16" }, settings, []);
    expect(exactBoundary?.feasible).toBe(true);

    const comfortable = requestedReturnFeasibility({ ...record, requestedReturnDate: "2026-06-17" }, settings, []);
    expect(comfortable?.feasible).toBe(true);
  });

  it("uses the observed average to widen the feasible window", () => {
    // override says 3 workdays, but the observed average (4) pushes the earliest
    // feasible date out to 2026-06-05, so a 2026-06-04 request is unrealistic.
    const settings: CdlTurnaroundRuleSettings = {
      defaultWorkdays: 11,
      caseTypeOverrides: { crown: 3 },
      caseTypeLabels: { crown: "Crown" }
    };
    const record = { caseDate: "2026-06-01", sentToCdlAt: "2026-06-01", caseType: "Crown" } as const;
    const history = crownHistoryAveraging4();

    const tooSoon = requestedReturnFeasibility({ ...record, requestedReturnDate: "2026-06-04" }, settings, history);
    expect(tooSoon?.feasible).toBe(false);
    expect(tooSoon?.effectiveWorkdays).toBe(4);
    expect(tooSoon?.earliestFeasibleDate.getTime()).toBe(new Date("2026-06-05T00:00:00-05:00").getTime());

    const feasible = requestedReturnFeasibility({ ...record, requestedReturnDate: "2026-06-05" }, settings, history);
    expect(feasible?.feasible).toBe(true);
  });

  it("compares bare and clinic-noon targets equally when sent late on a Chicago Friday", () => {
    const settings = { ...defaultCdlTurnaroundRuleSettings(), defaultWorkdays: 1 };
    const record = { caseDate: "2026-03-06", sentToCdlAt: "2026-03-07T05:30:00Z", caseType: "Crown" };

    for (const requestedReturnDate of ["2026-03-09", "2026-03-09T17:00:00Z"]) {
      const result = requestedReturnFeasibility({ ...record, requestedReturnDate }, settings, []);
      expect(result?.earliestFeasibleDate.toISOString()).toBe("2026-03-09T05:00:00.000Z");
      expect(result?.feasible).toBe(true);
    }
    expect(requestedReturnFeasibility({ ...record, requestedReturnDate: "2026-03-08" }, settings, [])?.feasible).toBe(false);
  });

  it("returns null when the requested or start date is missing", () => {
    const settings = defaultCdlTurnaroundRuleSettings();
    expect(requestedReturnFeasibility({ caseDate: "2026-06-01", sentToCdlAt: "2026-06-01", requestedReturnDate: null, caseType: "Crown" }, settings, [])).toBeNull();
    expect(requestedReturnFeasibility({ caseDate: "", sentToCdlAt: null, requestedReturnDate: "2026-06-16", caseType: "Crown" }, settings, [])).toBeNull();
  });
});

describe("CDL turnaround policy - sanitization", () => {
  it("uses the separator-free comparison key for clinic overrides and keeps local matching", () => {
    const settings = { defaultWorkdays: 11, caseTypeOverrides: { "night guard": 75 }, caseTypeLabels: {} };
    expect(turnaroundWorkdaysForCaseType("NightGuard", settings)).toBe(11);
    expect(turnaroundWorkdaysForCaseType("NightGuard", { ...settings, compareClinicOverrideKeys: true })).toBe(75);
    expect(turnaroundWorkdaysForCaseType("NIGHT-GUARD", { ...settings, compareClinicOverrideKeys: true })).toBe(75);
  });

  it("clamps workday counts into the 1..90 range and rounds", () => {
    expect(sanitizeTurnaroundWorkdays(0)).toBe(1);
    expect(sanitizeTurnaroundWorkdays(-5)).toBe(1);
    expect(sanitizeTurnaroundWorkdays(100)).toBe(90);
    expect(sanitizeTurnaroundWorkdays(7.6)).toBe(8);
    expect(sanitizeTurnaroundWorkdays("13")).toBe(13);
    expect(sanitizeTurnaroundWorkdays("not-a-number")).toBe(DEFAULT_CDL_TURNAROUND_WORKDAYS);
    expect(sanitizeTurnaroundWorkdays(undefined, 9)).toBe(9);
  });

  it("normalizes and clamps full settings objects", () => {
    const sanitized = sanitizeCdlTurnaroundRuleSettings({
      defaultWorkdays: 200,
      caseTypeOverrides: { "Full Arch": 0, Implant: "x" },
      caseTypeLabels: { "full arch": "Full Arch", crown: "" }
    });
    expect(sanitized.defaultWorkdays).toBe(90);
    expect(sanitized.caseTypeOverrides["full arch"]).toBe(1);
    expect(sanitized.caseTypeOverrides.implant).toBe(11); // non-numeric override falls back to the default
    expect(sanitized.caseTypeLabels["full arch"]).toBe("Full Arch");
    expect(sanitized.caseTypeLabels.crown).toBeUndefined(); // empty/"Unspecified" labels are dropped
  });

  it("falls back to defaults for non-object input", () => {
    expect(sanitizeCdlTurnaroundRuleSettings(null)).toEqual(defaultCdlTurnaroundRuleSettings());
    expect(sanitizeCdlTurnaroundRuleSettings("nope")).toEqual(defaultCdlTurnaroundRuleSettings());
  });
});

describe("CDL turnaround policy - persistence", () => {
  it("round-trips sanitized settings through storage", () => {
    const storage = memoryStorage();
    saveCdlTurnaroundRuleSettings({ defaultWorkdays: 13, caseTypeOverrides: { Crown: 6 }, caseTypeLabels: { Crown: "Crown" } }, storage);
    expect(JSON.parse(storage.getItem(CDL_TURNAROUND_SETTINGS_STORAGE_KEY) as string).caseTypeOverrides).toEqual({ crown: 6 });
    expect(loadCdlTurnaroundRuleSettings(storage)).toEqual({
      defaultWorkdays: 13,
      caseTypeOverrides: { crown: 6 },
      caseTypeLabels: { crown: "Crown" }
    });
  });

  it("returns defaults for corrupt or empty storage", () => {
    const storage = memoryStorage();
    expect(loadCdlTurnaroundRuleSettings(storage)).toEqual(defaultCdlTurnaroundRuleSettings());
    storage.setItem(CDL_TURNAROUND_SETTINGS_STORAGE_KEY, "{not-json");
    expect(loadCdlTurnaroundRuleSettings(storage)).toEqual(defaultCdlTurnaroundRuleSettings());
  });

  it("treats a null storage as a safe no-op", () => {
    expect(() => saveCdlTurnaroundRuleSettings(defaultCdlTurnaroundRuleSettings(), null)).not.toThrow();
    expect(loadCdlTurnaroundRuleSettings(null)).toEqual(defaultCdlTurnaroundRuleSettings());
  });
});

describe("CDL turnaround policy - case type stats table", () => {
  it("summarizes configured/effective workdays and override flags per case type", () => {
    const settings: CdlTurnaroundRuleSettings = {
      defaultWorkdays: 11,
      caseTypeOverrides: { crown: 3 },
      caseTypeLabels: { crown: "Crown" }
    };
    const cases = [
      ...crownHistoryAveraging4(),
      makeCase({ caseType: "Bridge", sentToCdlAt: "2026-06-01", receivedFromCdlAt: "2026-06-09" }) // 6 workdays
    ];

    const stats = caseTypeTurnaroundStats(cases, settings);
    expect(stats.map((row) => row.caseType)).toEqual(["Bridge", "Crown"]); // sorted by label

    const bridge = stats.find((row) => row.caseTypeKey === "bridge");
    expect(bridge).toMatchObject({
      completedCases: 1,
      averageWorkdays: 6,
      configuredWorkdays: 11,
      effectiveWorkdays: 11,
      hasOverride: false
    });

    const crown = stats.find((row) => row.caseTypeKey === "crown");
    expect(crown).toMatchObject({
      completedCases: 2,
      averageWorkdays: 4,
      configuredWorkdays: 3,
      effectiveWorkdays: 4,
      hasOverride: true
    });
  });

  it("emits a single Unspecified row when there are no cases or overrides", () => {
    const stats = caseTypeTurnaroundStats([], defaultCdlTurnaroundRuleSettings());
    expect(stats).toEqual([
      {
        caseType: "Unspecified",
        caseTypeKey: "unspecified",
        completedCases: 0,
        averageWorkdays: null,
        configuredWorkdays: 11,
        effectiveWorkdays: 11,
        hasOverride: false
      }
    ]);
  });
});
