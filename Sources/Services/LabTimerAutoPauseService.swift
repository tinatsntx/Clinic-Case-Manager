import Foundation

struct LabTimerAutoPauseResult {
    let pausedEntries: [LabTimerAutoPauseEntry]
    let cutoffDate: Date?

    var pausedRows: [LabWorkLog] {
        pausedEntries.map { $0.row }
    }

    var pausedCount: Int { pausedEntries.count }
}

struct LabTimerAutoPauseEntry {
    let row: LabWorkLog
    let cutoffDate: Date
}

enum LabTimerAutoPauseService {
    static let defaultCutoffMinutesAfterMidnight = (15 * 60) + 15

    static func pauseEligibleRows(
        _ rows: [LabWorkLog],
        referenceDate: Date = Date(),
        cutoffMinutesAfterMidnight: Int = defaultCutoffMinutesAfterMidnight,
        calendar: Calendar = .current,
        actorName: String?
    ) -> LabTimerAutoPauseResult {
        let eligibleRows = rows.compactMap { row -> (LabWorkLog, Date)? in
            guard let cutoff = cutoffDateToApply(
                for: row,
                referenceDate: referenceDate,
                cutoffMinutesAfterMidnight: cutoffMinutesAfterMidnight,
                calendar: calendar
            ) else {
                return nil
            }
            return (row, cutoff)
        }
        guard !eligibleRows.isEmpty else {
            return LabTimerAutoPauseResult(pausedEntries: [], cutoffDate: nil)
        }

        let appliedCutoff = eligibleRows.map { $0.1 }.min()
        for (row, cutoff) in eligibleRows {
            row.updateStatus(.onHold, actorName: actorName, timestamp: cutoff)
        }

        return LabTimerAutoPauseResult(
            pausedEntries: eligibleRows.map { LabTimerAutoPauseEntry(row: $0.0, cutoffDate: $0.1) },
            cutoffDate: appliedCutoff
        )
    }

    static func cutoffDateToApply(
        for row: LabWorkLog,
        referenceDate: Date,
        cutoffMinutesAfterMidnight: Int = defaultCutoffMinutesAfterMidnight,
        calendar: Calendar = .current
    ) -> Date? {
        guard row.isTimerRunning, !row.isArchived, let startedAt = row.startedAt else { return nil }
        let activeSegmentStart = inferredActiveSegmentStart(for: row, startedAt: startedAt)
        let cutoff = nextCutoff(afterOrOn: activeSegmentStart, cutoffMinutesAfterMidnight: cutoffMinutesAfterMidnight, calendar: calendar)
        guard referenceDate >= cutoff else { return nil }
        return cutoff
    }

    static func nextCutoffDate(
        after referenceDate: Date,
        cutoffMinutesAfterMidnight: Int = defaultCutoffMinutesAfterMidnight,
        calendar: Calendar = .current
    ) -> Date {
        let todayCutoff = cutoffDate(on: referenceDate, cutoffMinutesAfterMidnight: cutoffMinutesAfterMidnight, calendar: calendar)
        if referenceDate < todayCutoff {
            return todayCutoff
        }
        return calendar.date(byAdding: .day, value: 1, to: todayCutoff) ?? referenceDate.addingTimeInterval(24 * 60 * 60)
    }

    static func cutoffDate(
        on date: Date,
        cutoffMinutesAfterMidnight: Int = defaultCutoffMinutesAfterMidnight,
        calendar: Calendar = .current
    ) -> Date {
        let safeMinutes = max(0, min(cutoffMinutesAfterMidnight, (24 * 60) - 1))
        let startOfDay = calendar.startOfDay(for: date)
        return calendar.date(byAdding: .minute, value: safeMinutes, to: startOfDay) ?? date
    }

    private static func nextCutoff(
        afterOrOn date: Date,
        cutoffMinutesAfterMidnight: Int,
        calendar: Calendar
    ) -> Date {
        let sameDayCutoff = cutoffDate(on: date, cutoffMinutesAfterMidnight: cutoffMinutesAfterMidnight, calendar: calendar)
        if date <= sameDayCutoff {
            return sameDayCutoff
        }
        return calendar.date(byAdding: .day, value: 1, to: sameDayCutoff) ?? date.addingTimeInterval(24 * 60 * 60)
    }

    private static func inferredActiveSegmentStart(for row: LabWorkLog, startedAt: Date) -> Date {
        if (row.pausedDurationSeconds ?? 0) > 0, row.updatedAt > startedAt {
            return row.updatedAt
        }
        return startedAt
    }
}
