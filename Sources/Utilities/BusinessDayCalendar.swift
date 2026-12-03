import Foundation

enum BusinessDayCalendar {
    private static let cacheLock = NSLock()
    private static var holidayCache: [String: Set<Date>] = [:]

    static func isBusinessDay(_ date: Date, calendar: Calendar = .current) -> Bool {
        if calendar.isDateInWeekend(date) {
            return false
        }
        let day = calendar.startOfDay(for: date)
        let year = calendar.component(.year, from: day)
        return !holidays(in: year, calendar: calendar).contains(day)
            && !holidays(in: year - 1, calendar: calendar).contains(day)
            && !holidays(in: year + 1, calendar: calendar).contains(day)
    }

    // Counts elapsed business days after the start day through the end day.
    // Same-day values are 0. Friday -> Monday returns 1.
    static func elapsedBusinessDays(from start: Date, to end: Date, calendar: Calendar = .current) -> Int {
        let startDay = calendar.startOfDay(for: start)
        let endDay = calendar.startOfDay(for: end)
        guard endDay >= startDay else { return 0 }
        guard startDay != endDay else { return 0 }

        let totalDays = calendar.dateComponents([.day], from: startDay, to: endDay).day ?? 0
        guard totalDays > 0 else { return 0 }

        let fullWeeks = totalDays / 7
        let remainingDays = totalDays % 7
        var count = fullWeeks * 5

        let remainderStart = calendar.date(byAdding: .day, value: fullWeeks * 7, to: startDay) ?? startDay
        if remainingDays > 0 {
            for offset in 1...remainingDays {
                guard let day = calendar.date(byAdding: .day, value: offset, to: remainderStart) else { continue }
                if !calendar.isDateInWeekend(day) {
                    count += 1
                }
            }
        }

        let holidayCount = holidaysBetween(
            startExclusive: startDay,
            endInclusive: endDay,
            calendar: calendar
        )
        return max(0, count - holidayCount)
    }

    static func nextBusinessDay(onOrAfter date: Date, calendar: Calendar = .current) -> Date {
        var cursor = calendar.startOfDay(for: date)
        while !isBusinessDay(cursor, calendar: calendar) {
            guard let next = calendar.date(byAdding: .day, value: 1, to: cursor) else { break }
            cursor = next
        }
        return cursor
    }

    static func addingBusinessDays(_ count: Int, to date: Date, calendar: Calendar = .current) -> Date {
        let normalizedCount = max(0, count)
        var cursor = nextBusinessDay(onOrAfter: date, calendar: calendar)
        guard normalizedCount > 0 else { return cursor }

        var added = 0
        while added < normalizedCount {
            guard let next = calendar.date(byAdding: .day, value: 1, to: cursor) else { break }
            cursor = next
            if isBusinessDay(cursor, calendar: calendar) {
                added += 1
            }
        }

        return nextBusinessDay(onOrAfter: cursor, calendar: calendar)
    }

    private static func holidaysBetween(
        startExclusive: Date,
        endInclusive: Date,
        calendar: Calendar
    ) -> Int {
        let startYear = calendar.component(.year, from: startExclusive)
        let endYear = calendar.component(.year, from: endInclusive)
        guard startYear <= endYear else { return 0 }

        if startYear == endYear {
            var count = 0
            for holiday in holidays(in: startYear, calendar: calendar) {
                if holiday > startExclusive
                    && holiday <= endInclusive
                    && !calendar.isDateInWeekend(holiday) {
                    count += 1
                }
            }
            return count
        }

        var dates = Set<Date>()
        for year in startYear...endYear {
            dates.formUnion(holidays(in: year, calendar: calendar))
        }

        var count = 0
        for holiday in dates {
            if holiday > startExclusive
                && holiday <= endInclusive
                && !calendar.isDateInWeekend(holiday) {
                count += 1
            }
        }
        return count
    }

    private static func holidays(in year: Int, calendar: Calendar) -> Set<Date> {
        let cacheKey = "\(year)|\(calendar.identifier)|\(calendar.timeZone.identifier)"
        cacheLock.lock()
        if let cached = holidayCache[cacheKey] {
            cacheLock.unlock()
            return cached
        }
        cacheLock.unlock()
        var dates = Set<Date>()

        func addObservedFixedHoliday(month: Int, day: Int) {
            guard let holiday = makeDate(year: year, month: month, day: day, calendar: calendar),
                  let observed = observedDate(for: holiday, calendar: calendar) else { return }
            dates.insert(calendar.startOfDay(for: observed))
        }

        // Fixed-date federal holidays (with weekend observation)
        addObservedFixedHoliday(month: 1, day: 1)   // New Year's Day
        addObservedFixedHoliday(month: 6, day: 19)  // Juneteenth
        addObservedFixedHoliday(month: 7, day: 4)   // Independence Day
        addObservedFixedHoliday(month: 11, day: 11) // Veterans Day
        addObservedFixedHoliday(month: 12, day: 25) // Christmas Day

        // Monday/Thursday holidays
        if let mlk = nthWeekday(weekday: 2, ordinal: 3, month: 1, year: year, calendar: calendar) {
            dates.insert(calendar.startOfDay(for: mlk)) // Martin Luther King Jr. Day
        }
        if let presidents = nthWeekday(weekday: 2, ordinal: 3, month: 2, year: year, calendar: calendar) {
            dates.insert(calendar.startOfDay(for: presidents)) // Washington's Birthday
        }
        if let memorial = lastWeekday(weekday: 2, month: 5, year: year, calendar: calendar) {
            dates.insert(calendar.startOfDay(for: memorial)) // Memorial Day
        }
        if let labor = nthWeekday(weekday: 2, ordinal: 1, month: 9, year: year, calendar: calendar) {
            dates.insert(calendar.startOfDay(for: labor)) // Labor Day
        }
        if let columbus = nthWeekday(weekday: 2, ordinal: 2, month: 10, year: year, calendar: calendar) {
            dates.insert(calendar.startOfDay(for: columbus)) // Columbus Day / Indigenous Peoples' Day
        }
        if let thanksgiving = nthWeekday(weekday: 5, ordinal: 4, month: 11, year: year, calendar: calendar) {
            dates.insert(calendar.startOfDay(for: thanksgiving)) // Thanksgiving
        }

        // Handle cross-year observations (e.g. Jan 1 on Saturday -> observed Dec 31 previous year)
        if let nextNewYear = makeDate(year: year + 1, month: 1, day: 1, calendar: calendar),
           let observed = observedDate(for: nextNewYear, calendar: calendar) {
            dates.insert(calendar.startOfDay(for: observed))
        }

        cacheLock.lock()
        holidayCache[cacheKey] = dates
        cacheLock.unlock()
        return dates
    }

    private static func observedDate(for date: Date, calendar: Calendar) -> Date? {
        let weekday = calendar.component(.weekday, from: date)
        switch weekday {
        case 7: // Saturday -> Friday
            return calendar.date(byAdding: .day, value: -1, to: date)
        case 1: // Sunday -> Monday
            return calendar.date(byAdding: .day, value: 1, to: date)
        default:
            return date
        }
    }

    private static func makeDate(year: Int, month: Int, day: Int, calendar: Calendar) -> Date? {
        var components = DateComponents()
        components.year = year
        components.month = month
        components.day = day
        components.hour = 12
        return calendar.date(from: components)
    }

    private static func nthWeekday(
        weekday: Int,
        ordinal: Int,
        month: Int,
        year: Int,
        calendar: Calendar
    ) -> Date? {
        guard let firstOfMonth = makeDate(year: year, month: month, day: 1, calendar: calendar) else {
            return nil
        }
        let firstWeekday = calendar.component(.weekday, from: firstOfMonth)
        let delta = (weekday - firstWeekday + 7) % 7
        let day = 1 + delta + (ordinal - 1) * 7
        return makeDate(year: year, month: month, day: day, calendar: calendar)
    }

    private static func lastWeekday(
        weekday: Int,
        month: Int,
        year: Int,
        calendar: Calendar
    ) -> Date? {
        guard let firstOfMonth = makeDate(year: year, month: month, day: 1, calendar: calendar),
              let range = calendar.range(of: .day, in: .month, for: firstOfMonth),
              let lastDayOfMonth = makeDate(year: year, month: month, day: range.count, calendar: calendar) else {
            return nil
        }
        let lastWeekday = calendar.component(.weekday, from: lastDayOfMonth)
        let delta = (lastWeekday - weekday + 7) % 7
        return calendar.date(byAdding: .day, value: -delta, to: lastDayOfMonth)
    }
}
