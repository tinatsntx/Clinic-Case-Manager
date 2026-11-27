import Foundation

enum CDLLateCaseFollowUpService {
    static func recordResponse(
        on row: CDLCaseLog,
        responseSummary: String?,
        promisedReturnDate: Date?,
        followUpAfterDate: Date?,
        recordedAt: Date = Date()
    ) {
        row.cdlFollowUpResponseSummary = responseSummary
        row.cdlPromisedReturnDate = promisedReturnDate
        row.cdlFollowUpAfterDate = followUpAfterDate
        normalizeFollowUpFields(on: row)
        if row.cdlFollowUpResponseSummary != nil
            || row.cdlPromisedReturnDate != nil
            || row.cdlFollowUpAfterDate != nil {
            row.cdlFollowUpRecordedAt = recordedAt
        }
    }

    static func nextRequestEligibleDate(for row: CDLCaseLog, calendar: Calendar = defaultCalendar()) -> Date? {
        nextRequestEligibleDate(
            promisedReturnDate: row.cdlPromisedReturnDate, followUpAfterDate: row.cdlFollowUpAfterDate, calendar: calendar
        )
    }

    private static func nextRequestEligibleDate(
        promisedReturnDate: Date?, followUpAfterDate: Date?, calendar: Calendar
    ) -> Date? {
        if let followUpAfterDate {
            return BusinessDayCalendar.nextBusinessDay(onOrAfter: followUpAfterDate, calendar: calendar)
        }

        if let promisedReturnDate {
            return firstBusinessDay(after: promisedReturnDate, calendar: calendar)
        }

        return nil
    }

    static func isOnFollowUpHold(row: CDLCaseLog, asOf: Date, calendar: Calendar = defaultCalendar()) -> Bool {
        guard let eligibleDate = nextRequestEligibleDate(for: row, calendar: calendar) else {
            return false
        }
        return calendar.startOfDay(for: asOf) < calendar.startOfDay(for: eligibleDate)
    }

    static func shouldIncludeInLateRequest(
        row: CDLCaseLog,
        lateBusinessDays: Int?,
        asOf: Date,
        calendar: Calendar = defaultCalendar()
    ) -> Bool {
        guard (lateBusinessDays ?? 0) > 0 else { return false }
        return !isOnFollowUpHold(row: row, asOf: asOf, calendar: calendar)
    }

    static func normalizeFollowUpFields(on row: CDLCaseLog) {
        row.cdlFollowUpResponseSummary = CDLCaseLog.trimmedValue(row.cdlFollowUpResponseSummary)

        let hasFollowUpValue = row.cdlFollowUpResponseSummary != nil
            || row.cdlPromisedReturnDate != nil
            || row.cdlFollowUpAfterDate != nil

        if hasFollowUpValue {
            row.cdlFollowUpRecordedAt = row.cdlFollowUpRecordedAt ?? Date()
        } else {
            row.cdlFollowUpRecordedAt = nil
        }
    }

    static func followUpStatusLabel(for row: CDLCaseLog, asOf: Date, calendar: Calendar = defaultCalendar()) -> String? {
        followUpStatusLabel(
            promisedReturnDate: row.cdlPromisedReturnDate, followUpAfterDate: row.cdlFollowUpAfterDate,
            asOf: asOf, calendar: calendar
        )
    }

    static func followUpStatusLabel(
        promisedReturnDate: Date?, followUpAfterDate: Date?, asOf: Date, calendar: Calendar = defaultCalendar()
    ) -> String? {
        guard let eligibleDate = nextRequestEligibleDate(
            promisedReturnDate: promisedReturnDate, followUpAfterDate: followUpAfterDate, calendar: calendar
        ) else { return nil }
        let label = DoctorDailyReportService.dayLabel(eligibleDate, timeZone: calendar.timeZone)
        return calendar.startOfDay(for: asOf) < calendar.startOfDay(for: eligibleDate)
            ? "Held until \(label)"
            : "Ready to recheck"
    }

    private static func firstBusinessDay(after date: Date, calendar: Calendar) -> Date {
        let nextCalendarDay = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: date))
            ?? calendar.startOfDay(for: date)
        return BusinessDayCalendar.nextBusinessDay(onOrAfter: nextCalendarDay, calendar: calendar)
    }

    static func defaultCalendar() -> Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = DoctorDailyReportService.defaultTimeZone
        return calendar
    }
}
