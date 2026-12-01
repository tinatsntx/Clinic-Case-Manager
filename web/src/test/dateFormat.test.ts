import { describe, expect, it } from "vitest";
import { clinicDateTimeInput } from "../domain/clinicTime";
import { dueComparisonTime, formatDisplayDate } from "../utils/dateFormat";

describe("date formatting", () => {
  it("formats date-only values without shifting the local day", () => {
    expect(
      formatDisplayDate("2026-06-30", {
        locale: "en-US",
        dateOnly: { month: "short", day: "numeric" },
        dateTime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
      })
    ).toBe("Jun 30");
  });

  it("displays stored instants in clinic time across midnight", () => {
    expect(formatDisplayDate("2026-12-04T05:30:00.000Z", {
      locale: "en-US",
      dateTime: { dateStyle: "medium", timeStyle: "short" }
    })).toBe("Dec 3, 2026, 11:30 PM");
  });

  it("compares date-only due dates at the end of the clinic day", () => {
    const due = dueComparisonTime("2026-06-30");

    expect(due).not.toBeNull();
    const [hour, minute] = clinicDateTimeInput(new Date(due ?? 0).toISOString()).slice(11).split(":").map(Number);
    expect(hour).toBe(23);
    expect(minute).toBe(59);
    expect(new Date(due ?? 0).toISOString()).toBe("2026-07-01T04:59:59.999Z");
  });
});
