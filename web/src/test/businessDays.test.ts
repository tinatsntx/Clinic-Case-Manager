import { describe, expect, it } from "vitest";
import {
  addBusinessDays,
  addDays,
  elapsedBusinessDays,
  nextBusinessDayAfter,
  nextBusinessDayOnOrAfter
} from "../domain/businessDays";
import { clinicDayKey, endOfClinicDay, parseDate, startOfClinicDay } from "../domain/clinicTime";

// 2026 calendar anchors used below (clinic day keys):
//   Mon 2026-06-01 .. Fri 2026-06-05, weekend 06-06/06-07, Mon 2026-06-08.
//   Juneteenth Fri 2026-06-19 is a holiday.
//   Independence Day Sat 2026-07-04 is observed on Fri 2026-07-03.
//   Thanksgiving is Thu 2026-11-26.
describe("businessDays - parseDate", () => {
  it("parses plain YYYY-MM-DD as Chicago midnight", () => {
    expect(parseDate("2026-06-01")?.toISOString()).toBe("2026-06-01T05:00:00.000Z");
  });

  it("parses ISO date-time strings and rejects junk/empty/null", () => {
    expect(parseDate("2026-06-15T13:00:00.000Z")).not.toBeNull();
    expect(parseDate("not-a-date")).toBeNull();
    expect(parseDate("")).toBeNull();
    expect(parseDate(null)).toBeNull();
    expect(parseDate(undefined)).toBeNull();
  });
});

describe("businessDays - day helpers", () => {
  it("finds the Chicago midnight of the given instant's clinic day", () => {
    const instant = new Date("2026-06-01T18:45:30-05:00");
    expect(startOfClinicDay(clinicDayKey(instant)).toISOString()).toBe("2026-06-01T05:00:00.000Z");
  });

  it("addDays crosses month boundaries", () => {
    expect(addDays("2026-06-30", 1)).toBe("2026-07-01");
    expect(addDays("2026-06-01", -1)).toBe("2026-05-31");
  });
});

describe("businessDays - next business day", () => {
  it("nextBusinessDayOnOrAfter keeps a weekday and rolls weekends forward", () => {
    expect(nextBusinessDayOnOrAfter("2026-06-08")).toBe("2026-06-08"); // Mon -> same
    expect(nextBusinessDayOnOrAfter("2026-06-06")).toBe("2026-06-08"); // Sat -> Mon
    expect(nextBusinessDayOnOrAfter("2026-06-07")).toBe("2026-06-08"); // Sun -> Mon
  });

  it("nextBusinessDayAfter always advances at least one day", () => {
    expect(nextBusinessDayAfter("2026-06-08")).toBe("2026-06-09"); // Mon -> Tue
    expect(nextBusinessDayAfter("2026-06-05")).toBe("2026-06-08"); // Fri -> Mon
  });

  it("rolls past Juneteenth (Fri 2026-06-19) and the weekend to Mon 2026-06-22", () => {
    expect(nextBusinessDayOnOrAfter("2026-06-19")).toBe("2026-06-22");
    expect(nextBusinessDayAfter("2026-06-18")).toBe("2026-06-22");
  });

  it("treats an observed holiday (Independence Day observed Fri 2026-07-03) as non-business", () => {
    expect(nextBusinessDayOnOrAfter("2026-07-03")).toBe("2026-07-06"); // Fri(observed) -> Mon
    expect(nextBusinessDayOnOrAfter("2026-07-02")).toBe("2026-07-02"); // Thu stays
  });
});

describe("businessDays - addBusinessDays", () => {
  it("returns the start (rolled to a business day) for a zero or negative count", () => {
    expect(addBusinessDays("2026-06-01", 0)).toBe("2026-06-01");
    expect(addBusinessDays("2026-06-01", -3)).toBe("2026-06-01");
    expect(addBusinessDays("2026-06-06", 0)).toBe("2026-06-08"); // Sat rolled to Mon
  });

  it("counts weekdays and skips weekends", () => {
    expect(addBusinessDays("2026-06-01", 5)).toBe("2026-06-08"); // Mon + 5bd
    expect(addBusinessDays("2026-06-05", 1)).toBe("2026-06-08"); // Fri + 1bd -> Mon
    expect(addBusinessDays("2026-06-06", 1)).toBe("2026-06-09"); // Sat -> Mon, +1bd -> Tue
  });

  it("skips an observed holiday while counting", () => {
    expect(addBusinessDays("2026-07-02", 1)).toBe("2026-07-06"); // Thu, +1bd skips Fri(observed)+weekend
  });
});

describe("businessDays - elapsedBusinessDays", () => {
  it("returns 0 for same-day or reversed ranges", () => {
    expect(elapsedBusinessDays("2026-06-01", "2026-06-01")).toBe(0);
    expect(elapsedBusinessDays("2026-06-08", "2026-06-01")).toBe(0);
  });

  it("counts weekdays between dates and excludes weekends", () => {
    expect(elapsedBusinessDays("2026-06-01", "2026-06-08")).toBe(5); // Mon..Mon
    expect(elapsedBusinessDays("2026-06-05", "2026-06-08")).toBe(1); // Fri..Mon (weekend only)
  });

  it("subtracts observed federal holidays from the elapsed count", () => {
    expect(elapsedBusinessDays("2026-07-02", "2026-07-06")).toBe(1); // Independence Day observed Fri 07-03
    expect(elapsedBusinessDays("2026-11-23", "2026-11-30")).toBe(4); // Thanksgiving Thu 11-26 removed (would be 5)
  });
});

it("uses the 23-hour Chicago spring transition day and rolls across it to Monday", () => {
  const fridayEvening = clinicDayKey("2026-03-07T05:30:00Z");
  const sundayEvening = clinicDayKey("2026-03-09T04:30:00Z");

  expect(fridayEvening).toBe("2026-03-06");
  expect(sundayEvening).toBe("2026-03-08");
  expect(startOfClinicDay(sundayEvening).toISOString()).toBe("2026-03-08T06:00:00.000Z");
  expect(endOfClinicDay(sundayEvening).toISOString()).toBe("2026-03-09T04:59:59.999Z");
  expect(nextBusinessDayAfter(fridayEvening)).toBe("2026-03-09");
  expect(elapsedBusinessDays(fridayEvening, sundayEvening)).toBe(0);
  expect(elapsedBusinessDays(fridayEvening, "2026-03-09")).toBe(1);
});
