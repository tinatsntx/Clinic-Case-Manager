import { describe, expect, it } from "vitest";
import {
  addBusinessDays,
  addDays,
  elapsedBusinessDays,
  nextBusinessDayAfter,
  nextBusinessDayOnOrAfter,
  parseDate,
  startOfLocalDay
} from "../domain/businessDays";

// 2026 calendar anchors used below (all local time):
//   Mon 2026-06-01 .. Fri 2026-06-05, weekend 06-06/06-07, Mon 2026-06-08.
//   Juneteenth Fri 2026-06-19 is a holiday.
//   Independence Day Sat 2026-07-04 is observed on Fri 2026-07-03.
//   Thanksgiving is Thu 2026-11-26.
function at(year: number, month1: number, day: number): Date {
  return new Date(year, month1 - 1, day);
}

describe("businessDays - parseDate", () => {
  it("parses plain YYYY-MM-DD as local midnight", () => {
    expect(parseDate("2026-06-01")?.getTime()).toBe(at(2026, 6, 1).getTime());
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
  it("startOfLocalDay strips the time component", () => {
    expect(startOfLocalDay(new Date(2026, 5, 1, 18, 45, 30)).getTime()).toBe(at(2026, 6, 1).getTime());
  });

  it("addDays crosses month boundaries", () => {
    expect(addDays(at(2026, 6, 30), 1).getTime()).toBe(at(2026, 7, 1).getTime());
    expect(addDays(at(2026, 6, 1), -1).getTime()).toBe(at(2026, 5, 31).getTime());
  });
});

describe("businessDays - next business day", () => {
  it("nextBusinessDayOnOrAfter keeps a weekday and rolls weekends forward", () => {
    expect(nextBusinessDayOnOrAfter(at(2026, 6, 8)).getTime()).toBe(at(2026, 6, 8).getTime()); // Mon -> same
    expect(nextBusinessDayOnOrAfter(at(2026, 6, 6)).getTime()).toBe(at(2026, 6, 8).getTime()); // Sat -> Mon
    expect(nextBusinessDayOnOrAfter(at(2026, 6, 7)).getTime()).toBe(at(2026, 6, 8).getTime()); // Sun -> Mon
  });

  it("nextBusinessDayAfter always advances at least one day", () => {
    expect(nextBusinessDayAfter(at(2026, 6, 8)).getTime()).toBe(at(2026, 6, 9).getTime()); // Mon -> Tue
    expect(nextBusinessDayAfter(at(2026, 6, 5)).getTime()).toBe(at(2026, 6, 8).getTime()); // Fri -> Mon
  });

  it("rolls past Juneteenth (Fri 2026-06-19) and the weekend to Mon 2026-06-22", () => {
    expect(nextBusinessDayOnOrAfter(at(2026, 6, 19)).getTime()).toBe(at(2026, 6, 22).getTime());
    expect(nextBusinessDayAfter(at(2026, 6, 18)).getTime()).toBe(at(2026, 6, 22).getTime());
  });

  it("treats an observed holiday (Independence Day observed Fri 2026-07-03) as non-business", () => {
    expect(nextBusinessDayOnOrAfter(at(2026, 7, 3)).getTime()).toBe(at(2026, 7, 6).getTime()); // Fri(observed) -> Mon
    expect(nextBusinessDayOnOrAfter(at(2026, 7, 2)).getTime()).toBe(at(2026, 7, 2).getTime()); // Thu stays
  });
});

describe("businessDays - addBusinessDays", () => {
  it("returns the start (rolled to a business day) for a zero or negative count", () => {
    expect(addBusinessDays(at(2026, 6, 1), 0).getTime()).toBe(at(2026, 6, 1).getTime());
    expect(addBusinessDays(at(2026, 6, 1), -3).getTime()).toBe(at(2026, 6, 1).getTime());
    expect(addBusinessDays(at(2026, 6, 6), 0).getTime()).toBe(at(2026, 6, 8).getTime()); // Sat rolled to Mon
  });

  it("counts weekdays and skips weekends", () => {
    expect(addBusinessDays(at(2026, 6, 1), 5).getTime()).toBe(at(2026, 6, 8).getTime()); // Mon + 5bd
    expect(addBusinessDays(at(2026, 6, 5), 1).getTime()).toBe(at(2026, 6, 8).getTime()); // Fri + 1bd -> Mon
    expect(addBusinessDays(at(2026, 6, 6), 1).getTime()).toBe(at(2026, 6, 9).getTime()); // Sat -> Mon, +1bd -> Tue
  });

  it("skips an observed holiday while counting", () => {
    expect(addBusinessDays(at(2026, 7, 2), 1).getTime()).toBe(at(2026, 7, 6).getTime()); // Thu, +1bd skips Fri(observed)+weekend
  });
});

describe("businessDays - elapsedBusinessDays", () => {
  it("returns 0 for same-day or reversed ranges", () => {
    expect(elapsedBusinessDays(at(2026, 6, 1), at(2026, 6, 1))).toBe(0);
    expect(elapsedBusinessDays(at(2026, 6, 8), at(2026, 6, 1))).toBe(0);
  });

  it("counts weekdays between dates and excludes weekends", () => {
    expect(elapsedBusinessDays(at(2026, 6, 1), at(2026, 6, 8))).toBe(5); // Mon..Mon
    expect(elapsedBusinessDays(at(2026, 6, 5), at(2026, 6, 8))).toBe(1); // Fri..Mon (weekend only)
  });

  it("subtracts observed federal holidays from the elapsed count", () => {
    expect(elapsedBusinessDays(at(2026, 7, 2), at(2026, 7, 6))).toBe(1); // Independence Day observed Fri 07-03
    expect(elapsedBusinessDays(at(2026, 11, 23), at(2026, 11, 30))).toBe(4); // Thanksgiving Thu 11-26 removed (would be 5)
  });
});
