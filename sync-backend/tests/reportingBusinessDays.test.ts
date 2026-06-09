import { describe, expect, it } from "vitest";
import {
  DEFAULT_CLINIC_TIME_ZONE,
  addBusinessDays,
  addDays,
  clinicDayKey,
  clinicDayKeyFromIso,
  dayKey,
  elapsedBusinessDays,
  isBusinessDay,
  nextBusinessDayAfter,
  nextBusinessDayOnOrAfter,
  parseDayKey
} from "../src/reporting/businessDays";

// Calendar anchors (clinic-local): Mon 2026-06-01 .. Fri 2026-06-05 are clean
// weekdays; Juneteenth is Fri 2026-06-19; Independence Day Sat 2026-07-04 is
// observed Fri 2026-07-03; Thanksgiving is Thu 2026-11-26.

describe("reporting business days - day keys", () => {
  it("parses and formats valid day keys", () => {
    expect(parseDayKey("2026-06-09")).toEqual({ year: 2026, month: 6, day: 9 });
    expect(dayKey({ year: 2026, month: 6, day: 9 })).toBe("2026-06-09");
  });

  it("rejects malformed or impossible day keys", () => {
    expect(parseDayKey("2026-6-9")).toBeNull();
    expect(parseDayKey("2026-13-01")).toBeNull();
    expect(parseDayKey("2026-02-30")).toBeNull();
    expect(parseDayKey("junk")).toBeNull();
  });

  it("addDays crosses month boundaries without timezone drift", () => {
    expect(addDays("2026-06-30", 1)).toBe("2026-07-01");
    expect(addDays("2026-06-01", -1)).toBe("2026-05-31");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("reporting business days - clinic timezone conversion", () => {
  it("uses America/Chicago as the default clinic timezone", () => {
    expect(DEFAULT_CLINIC_TIME_ZONE).toBe("America/Chicago");
  });

  it("maps late-evening UTC instants to the previous clinic-local day", () => {
    // 2026-06-09T03:00Z is 22:00 CDT on June 8 in Chicago.
    expect(clinicDayKey(new Date("2026-06-09T03:00:00.000Z"))).toBe("2026-06-08");
    expect(clinicDayKey(new Date("2026-06-09T13:00:00.000Z"))).toBe("2026-06-09");
    expect(clinicDayKey(new Date("2026-06-09T03:00:00.000Z"), "UTC")).toBe("2026-06-09");
  });

  it("handles winter standard time offsets", () => {
    // 2026-01-15T05:59Z is 23:59 CST on January 14 in Chicago.
    expect(clinicDayKey(new Date("2026-01-15T05:59:00.000Z"))).toBe("2026-01-14");
    expect(clinicDayKey(new Date("2026-01-15T06:00:00.000Z"))).toBe("2026-01-15");
  });

  it("passes through plain date strings and rejects junk in clinicDayKeyFromIso", () => {
    expect(clinicDayKeyFromIso("2026-06-09")).toBe("2026-06-09");
    expect(clinicDayKeyFromIso("2026-06-09T03:00:00.000Z")).toBe("2026-06-08");
    expect(clinicDayKeyFromIso("2026-13-40")).toBeNull();
    expect(clinicDayKeyFromIso("not-a-date")).toBeNull();
    expect(clinicDayKeyFromIso(null)).toBeNull();
    expect(clinicDayKeyFromIso(undefined)).toBeNull();
  });
});

describe("reporting business days - calendar rules", () => {
  it("treats weekends as non-business days", () => {
    expect(isBusinessDay("2026-06-08")).toBe(true); // Monday
    expect(isBusinessDay("2026-06-06")).toBe(false); // Saturday
    expect(isBusinessDay("2026-06-07")).toBe(false); // Sunday
  });

  it("treats observed federal holidays as non-business days", () => {
    expect(isBusinessDay("2026-06-19")).toBe(false); // Juneteenth (Friday)
    expect(isBusinessDay("2026-07-03")).toBe(false); // Independence Day observed
    expect(isBusinessDay("2026-07-04")).toBe(false); // Saturday anyway
    expect(isBusinessDay("2026-11-26")).toBe(false); // Thanksgiving
    expect(isBusinessDay("2026-11-25")).toBe(true); // Wednesday before
    expect(isBusinessDay("2027-01-01")).toBe(false); // next-year New Year inside the 2026 horizon
  });

  it("rolls forward to the next business day", () => {
    expect(nextBusinessDayOnOrAfter("2026-06-08")).toBe("2026-06-08");
    expect(nextBusinessDayOnOrAfter("2026-06-06")).toBe("2026-06-08");
    expect(nextBusinessDayAfter("2026-06-05")).toBe("2026-06-08");
    expect(nextBusinessDayAfter("2026-06-18")).toBe("2026-06-22"); // skips Juneteenth + weekend
  });
});

describe("reporting business days - arithmetic", () => {
  it("adds business days skipping weekends and holidays", () => {
    expect(addBusinessDays("2026-06-01", 5)).toBe("2026-06-08");
    expect(addBusinessDays("2026-06-01", 0)).toBe("2026-06-01");
    expect(addBusinessDays("2026-06-06", 0)).toBe("2026-06-08"); // Saturday rolls to Monday
    expect(addBusinessDays("2026-07-02", 1)).toBe("2026-07-06"); // skips observed holiday + weekend
    expect(addBusinessDays("2026-06-01", -3)).toBe("2026-06-01"); // negative clamps to start
  });

  it("counts elapsed business days excluding weekends and holidays", () => {
    expect(elapsedBusinessDays("2026-06-01", "2026-06-08")).toBe(5);
    expect(elapsedBusinessDays("2026-06-05", "2026-06-08")).toBe(1);
    expect(elapsedBusinessDays("2026-06-01", "2026-06-01")).toBe(0);
    expect(elapsedBusinessDays("2026-06-08", "2026-06-01")).toBe(0);
    expect(elapsedBusinessDays("2026-07-02", "2026-07-06")).toBe(1);
    expect(elapsedBusinessDays("2026-11-23", "2026-11-30")).toBe(4); // Thanksgiving removed
  });

  it("matches the web engine on the 11-workday overdue anchor", () => {
    // Mirrors web/src/test/cdlCaseMetrics.test.ts: sent Mon 2026-06-01,
    // 11 workdays elapse by Wed 2026-06-17 (overdue), not by Tue 2026-06-16.
    expect(elapsedBusinessDays("2026-06-01", "2026-06-16")).toBe(11);
    expect(elapsedBusinessDays("2026-06-01", "2026-06-17")).toBe(12);
  });

  it("throws on invalid day keys instead of guessing", () => {
    expect(() => addDays("junk", 1)).toThrow(RangeError);
    expect(() => isBusinessDay("2026-02-30")).toThrow(RangeError);
    expect(() => elapsedBusinessDays("junk", "2026-06-08")).toThrow(RangeError);
  });
});
