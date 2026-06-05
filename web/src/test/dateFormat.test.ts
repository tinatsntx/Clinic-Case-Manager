import { describe, expect, it } from "vitest";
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

  it("compares date-only due dates at the end of the local day", () => {
    const due = dueComparisonTime("2026-06-30");

    expect(due).not.toBeNull();
    expect(new Date(due ?? 0).getHours()).toBe(23);
    expect(new Date(due ?? 0).getMinutes()).toBe(59);
  });
});
