import Foundation
import Combine

struct CDLCaseTurnaroundOverride: Codable, Hashable, Identifiable {
    var caseType: String
    var workdays: Int

    var id: String {
        CDLTurnaroundPolicyService.normalizedCaseTypeKey(caseType)
    }

    func sanitized() -> CDLCaseTurnaroundOverride? {
        let displayName = CDLTurnaroundPolicyService.displayCaseType(caseType)
        let key = CDLTurnaroundPolicyService.normalizedCaseTypeKey(displayName)
        guard !key.isEmpty else { return nil }
        return CDLCaseTurnaroundOverride(
            caseType: displayName,
            workdays: CDLTurnaroundPolicyService.normalizedWorkdays(workdays)
        )
    }
}

struct CDLCaseTypeTurnaroundPolicySummary: Identifiable {
    let key: String
    let displayName: String
    let configuredWorkdays: Int
    let overrideWorkdays: Int?
    let averageCompletedWorkdays: Double?
    let completedSampleCount: Int
    let effectiveWorkdays: Int

    var id: String { key }
}

struct CDLRequestedTurnaroundWarning: Equatable {
    let message: String
    let requestedWorkdays: Int
    let effectiveWorkdays: Int
    let earliestReturnDate: Date
    let averageCompletedWorkdays: Double?
}

struct CDLTurnaroundPolicyEvaluationContext {
    fileprivate let effectiveWorkdaysByCaseType: [String: Int]
}

private struct CDLTurnaroundPolicyAggregate {
    var total: Double = 0
    var count: Int = 0

    mutating func add(_ value: Double) {
        total += value
        count += 1
    }

    var average: Double? {
        guard count > 0 else { return nil }
        return total / Double(count)
    }
}

final class CDLTurnaroundPolicyService: ObservableObject {
    static let shared = CDLTurnaroundPolicyService(clinicSettings: .shared)

    static let defaultGlobalOverdueWorkdays = 11
    static let minWorkdays = 1
    static let maxWorkdays = 90

    private enum Keys {
        static let globalOverdueWorkdays = "CDLTurnaroundGlobalOverdueWorkdays"
        static let caseTypeOverrides = "CDLTurnaroundCaseTypeOverrides"
    }

    @Published var globalOverdueWorkdays: Int
    @Published var caseTypeOverrides: [CDLCaseTurnaroundOverride]

    @Published private(set) var clinicRules: ClinicSettingsValues.Turnaround?
    private let defaults: UserDefaults
    private var clinicSubscription: AnyCancellable?

    var effectiveDefaultWorkdays: Int {
        clinicRules?.defaultWorkdays ?? Self.normalizedWorkdays(globalOverdueWorkdays)
    }

    init(defaults: UserDefaults = .standard, clinicSettings: ClinicSettingsCache? = nil) {
        self.defaults = defaults

        if defaults.object(forKey: Keys.globalOverdueWorkdays) == nil {
            globalOverdueWorkdays = Self.defaultGlobalOverdueWorkdays
        } else {
            globalOverdueWorkdays = Self.normalizedWorkdays(defaults.integer(forKey: Keys.globalOverdueWorkdays))
        }

        if let data = defaults.data(forKey: Keys.caseTypeOverrides),
           let decoded = try? JSONDecoder().decode([CDLCaseTurnaroundOverride].self, from: data) {
            caseTypeOverrides = Self.mergedOverrides(decoded)
        } else {
            caseTypeOverrides = []
        }
        clinicSubscription = clinicSettings?.$state
            .map { $0.settings?.turnaround }
            .removeDuplicates()
            .sink { [weak self] rules in self?.clinicRules = rules }
    }

    func saveSettings() {
        globalOverdueWorkdays = Self.normalizedWorkdays(globalOverdueWorkdays)
        caseTypeOverrides = Self.mergedOverrides(caseTypeOverrides)

        defaults.set(globalOverdueWorkdays, forKey: Keys.globalOverdueWorkdays)
        if let data = try? JSONEncoder().encode(caseTypeOverrides) {
            defaults.set(data, forKey: Keys.caseTypeOverrides)
        }
    }

    struct BackupSettings: Codable {
        var globalOverdueWorkdays: Int?
        var caseTypeOverrides: [CDLCaseTurnaroundOverride]?
    }

    var backupSettings: BackupSettings {
        BackupSettings(globalOverdueWorkdays: globalOverdueWorkdays, caseTypeOverrides: caseTypeOverrides)
    }

    func restoreBackupSettings(_ settings: BackupSettings) {
        globalOverdueWorkdays = settings.globalOverdueWorkdays ?? globalOverdueWorkdays
        caseTypeOverrides = settings.caseTypeOverrides ?? caseTypeOverrides
        saveSettings()
    }

    func setCaseTypeOverride(caseType: String, workdays: Int) {
        guard clinicRules == nil else { return }
        let displayName = Self.displayCaseType(caseType)
        let key = Self.normalizedCaseTypeKey(displayName)
        guard !key.isEmpty else { return }

        let next = CDLCaseTurnaroundOverride(
            caseType: displayName,
            workdays: Self.normalizedWorkdays(workdays)
        )
        var overridesByKey: [String: CDLCaseTurnaroundOverride] = [:]
        for override in caseTypeOverrides {
            overridesByKey[override.id] = override
        }
        overridesByKey[key] = next
        caseTypeOverrides = overridesByKey.values.sorted {
            $0.caseType.localizedCaseInsensitiveCompare($1.caseType) == .orderedAscending
        }
    }

    func clearCaseTypeOverride(caseType: String) {
        guard clinicRules == nil else { return }
        let key = Self.normalizedCaseTypeKey(caseType)
        caseTypeOverrides.removeAll { $0.id == key }
    }

    func overrideWorkdays(forCaseType caseType: String?) -> Int? {
        let key = comparisonKey(caseType)
        if let clinicRules { return clinicRules.overrideWorkdays(for: key) }
        guard !key.isEmpty else { return nil }
        return caseTypeOverrides.first { $0.id == key }?.workdays
    }

    func configuredWorkdays(forCaseType caseType: String?) -> Int {
        overrideWorkdays(forCaseType: caseType) ?? effectiveDefaultWorkdays
    }

    private func comparisonKey(_ caseType: String?) -> String {
        clinicRules == nil ? Self.normalizedCaseTypeKey(caseType) : ClinicSettingsValues.comparisonKey(caseType)
    }

    private var effectiveOverrides: [CDLCaseTurnaroundOverride] {
        guard let clinicRules else { return caseTypeOverrides }
        return clinicRules.caseTypeOverrides.map { CDLCaseTurnaroundOverride(caseType: $0.key, workdays: $0.value) }
    }

    static func turnaroundCaseType(for row: CDLCaseLog) -> String {
        turnaroundCaseType(product: row.product, caseType: row.caseType)
    }

    static func turnaroundCaseType(product: String?, caseType: String?) -> String {
        // Pure on its two inputs; screens call it for every case on each
        // keystroke, and the classification runs several regexes.
        let cacheKey = "\(product ?? "\u{0}")\u{1F}\(caseType ?? "\u{0}")" as NSString
        if let cached = turnaroundCaseTypeCache.object(forKey: cacheKey) {
            return cached as String
        }
        let value = CDLCaseClassificationService.reportableCaseMixLabel(product: product, caseType: caseType)
            ?? displayCaseType(caseType)
        turnaroundCaseTypeCache.setObject(value as NSString, forKey: cacheKey)
        return value
    }

    private static let turnaroundCaseTypeCache: NSCache<NSString, NSString> = {
        let cache = NSCache<NSString, NSString>()
        cache.countLimit = 2_000
        return cache
    }()

    func effectiveWorkdays(
        forCaseType caseType: String?,
        comparisonRows: [CDLCaseLog] = []
    ) -> Int {
        let configured = configuredWorkdays(forCaseType: caseType)
        guard let stats = completedTurnaroundStats(forCaseType: caseType, rows: comparisonRows) else {
            return configured
        }
        return max(configured, Int(ceil(stats.average)))
    }

    func effectiveWorkdays(
        for row: CDLCaseLog,
        comparisonRows: [CDLCaseLog] = []
    ) -> Int {
        effectiveWorkdays(forCaseType: Self.turnaroundCaseType(for: row), comparisonRows: comparisonRows)
    }

    func evaluationContext(comparisonRows: [CDLCaseLog]) -> CDLTurnaroundPolicyEvaluationContext {
        var displayNameByKey: [String: String] = [:]
        var aggregatesByKey: [String: CDLTurnaroundPolicyAggregate] = [:]

        for row in comparisonRows {
            let displayName = Self.turnaroundCaseType(for: row)
            let key = comparisonKey(displayName)
            guard !key.isEmpty else { continue }

            displayNameByKey[key] = displayNameByKey[key] ?? displayName
            guard row.receivedFromCdlAt != nil || row.completedAt != nil,
                  let turnaround = row.turnaroundDays else {
                continue
            }
            aggregatesByKey[key, default: CDLTurnaroundPolicyAggregate()].add(turnaround)
        }

        for override in effectiveOverrides {
            if clinicRules == nil || displayNameByKey[override.id] == nil { displayNameByKey[override.id] = override.caseType }
        }

        let effectiveWorkdaysByCaseType = displayNameByKey.reduce(into: [String: Int]()) { result, entry in
            let configured = configuredWorkdays(forCaseType: entry.value)
            if let average = aggregatesByKey[entry.key]?.average {
                result[entry.key] = max(configured, Int(ceil(average)))
            } else {
                result[entry.key] = configured
            }
        }
        return CDLTurnaroundPolicyEvaluationContext(effectiveWorkdaysByCaseType: effectiveWorkdaysByCaseType)
    }

    func effectiveWorkdays(
        forCaseType caseType: String?,
        evaluationContext: CDLTurnaroundPolicyEvaluationContext
    ) -> Int {
        let key = comparisonKey(caseType)
        return evaluationContext.effectiveWorkdaysByCaseType[key] ?? configuredWorkdays(forCaseType: caseType)
    }

    func isOverdueAtCDL(
        _ row: CDLCaseLog,
        asOf: Date = Date(),
        calendar: Calendar = .current,
        comparisonRows: [CDLCaseLog] = []
    ) -> Bool {
        guard Self.isAwaitingCDLReturn(row, asOf: asOf) else { return false }
        guard let sent = row.sentToCdlAt else { return false }
        let elapsed = BusinessDayCalendar.elapsedBusinessDays(from: sent, to: asOf, calendar: calendar)
        return elapsed > effectiveWorkdays(for: row, comparisonRows: comparisonRows)
    }

    func isOverdueAtCDL(
        _ row: CDLCaseLog,
        asOf: Date = Date(),
        calendar: Calendar = .current,
        evaluationContext: CDLTurnaroundPolicyEvaluationContext
    ) -> Bool {
        guard Self.isAwaitingCDLReturn(row, asOf: asOf) else { return false }
        guard let sent = row.sentToCdlAt else { return false }
        let elapsed = BusinessDayCalendar.elapsedBusinessDays(from: sent, to: asOf, calendar: calendar)
        return elapsed > effectiveWorkdays(forCaseType: Self.turnaroundCaseType(for: row), evaluationContext: evaluationContext)
    }

    func lateBusinessDays(
        for row: CDLCaseLog,
        asOf: Date,
        calendar: Calendar,
        comparisonRows: [CDLCaseLog] = []
    ) -> Int? {
        guard Self.isAwaitingCDLReturn(row, asOf: asOf) else { return nil }
        guard let sent = row.sentToCdlAt else { return nil }
        let elapsed = BusinessDayCalendar.elapsedBusinessDays(from: sent, to: asOf, calendar: calendar)
        let threshold = effectiveWorkdays(for: row, comparisonRows: comparisonRows)
        let late = elapsed - threshold
        return late > 0 ? late : nil
    }

    func lateBusinessDays(
        for row: CDLCaseLog,
        asOf: Date,
        calendar: Calendar,
        evaluationContext: CDLTurnaroundPolicyEvaluationContext
    ) -> Int? {
        guard Self.isAwaitingCDLReturn(row, asOf: asOf) else { return nil }
        guard let sent = row.sentToCdlAt else { return nil }
        let elapsed = BusinessDayCalendar.elapsedBusinessDays(from: sent, to: asOf, calendar: calendar)
        let threshold = effectiveWorkdays(forCaseType: Self.turnaroundCaseType(for: row), evaluationContext: evaluationContext)
        let late = elapsed - threshold
        return late > 0 ? late : nil
    }

    func requestedReturnWarning(
        caseType: String?,
        product: String? = nil,
        sentToCdlAt: Date,
        requestedReturnDate: Date?,
        comparisonRows: [CDLCaseLog] = [],
        calendar: Calendar = .current
    ) -> CDLRequestedTurnaroundWarning? {
        guard let requestedReturnDate else { return nil }
        let requestedDay = BusinessDayCalendar.nextBusinessDay(onOrAfter: requestedReturnDate, calendar: calendar)
        let turnaroundCaseType = Self.turnaroundCaseType(product: product, caseType: caseType)
        let stats = completedTurnaroundStats(forCaseType: turnaroundCaseType, rows: comparisonRows)
        let configured = configuredWorkdays(forCaseType: turnaroundCaseType)
        let effective = stats.map { max(configured, Int(ceil($0.average))) } ?? configured
        let earliest = BusinessDayCalendar.addingBusinessDays(effective, to: sentToCdlAt, calendar: calendar)
        guard calendar.startOfDay(for: requestedDay) < calendar.startOfDay(for: earliest) else { return nil }

        let requestedWorkdays = BusinessDayCalendar.elapsedBusinessDays(
            from: sentToCdlAt,
            to: requestedDay,
            calendar: calendar
        )
        let label = Self.displayCaseType(turnaroundCaseType)
        let averageLine: String
        if let stats {
            averageLine = String(format: " Completed %@ average is %.1f workdays.", label, stats.average)
        } else {
            averageLine = ""
        }
        let earliestLabel = earliest.formatted(date: .abbreviated, time: .omitted)
        let message = "Requested return is \(requestedWorkdays) workdays after send. \(label) policy is \(effective) workdays.\(averageLine) Earliest realistic return is \(earliestLabel)."

        return CDLRequestedTurnaroundWarning(
            message: message,
            requestedWorkdays: requestedWorkdays,
            effectiveWorkdays: effective,
            earliestReturnDate: earliest,
            averageCompletedWorkdays: stats?.average
        )
    }

    func policySummaries(from rows: [CDLCaseLog]) -> [CDLCaseTypeTurnaroundPolicySummary] {
        var displayNamesByKey: [String: String] = [:]
        var aggregatesByKey: [String: CDLTurnaroundPolicyAggregate] = [:]
        for row in rows {
            let displayName = Self.turnaroundCaseType(for: row)
            let key = comparisonKey(displayName)
            guard !key.isEmpty else { continue }
            displayNamesByKey[key] = displayNamesByKey[key] ?? displayName
            guard row.receivedFromCdlAt != nil || row.completedAt != nil,
                  let turnaround = row.turnaroundDays else {
                continue
            }
            aggregatesByKey[key, default: CDLTurnaroundPolicyAggregate()].add(turnaround)
        }
        for override in effectiveOverrides {
            if clinicRules == nil || displayNamesByKey[override.id] == nil { displayNamesByKey[override.id] = override.caseType }
        }

        let sortedKeys = displayNamesByKey.keys.sorted { left, right in
            let leftName = displayNamesByKey[left] ?? left
            let rightName = displayNamesByKey[right] ?? right
            return leftName.localizedCaseInsensitiveCompare(rightName) == .orderedAscending
        }
        return sortedKeys.map { key -> CDLCaseTypeTurnaroundPolicySummary in
            let displayName = displayNamesByKey[key] ?? key
            let aggregate = aggregatesByKey[key]
            let average = aggregate?.average
            let configured = configuredWorkdays(forCaseType: displayName)
            let effective = average.map { max(configured, Int(ceil($0))) } ?? configured
            let overrideWorkdayCount = overrideWorkdays(forCaseType: displayName)
            let completedSampleCount = aggregate?.count ?? 0
            return CDLCaseTypeTurnaroundPolicySummary(
                key: key,
                displayName: displayName,
                configuredWorkdays: configured,
                overrideWorkdays: overrideWorkdayCount,
                averageCompletedWorkdays: average,
                completedSampleCount: completedSampleCount,
                effectiveWorkdays: effective
            )
        }
    }

    func completedTurnaroundStats(forCaseType caseType: String?, rows: [CDLCaseLog]) -> (average: Double, sampleCount: Int)? {
        let key = comparisonKey(caseType)
        guard !key.isEmpty else { return nil }
        let values = rows.compactMap { row -> Double? in
            guard comparisonKey(Self.turnaroundCaseType(for: row)) == key else { return nil }
            guard row.receivedFromCdlAt != nil || row.completedAt != nil else { return nil }
            return row.turnaroundDays
        }
        guard !values.isEmpty else { return nil }
        return (values.reduce(0, +) / Double(values.count), values.count)
    }

    static func displayCaseType(_ value: String?) -> String {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "Unspecified" : trimmed
    }

    static func normalizedCaseTypeKey(_ value: String?) -> String {
        displayCaseType(value)
            .lowercased()
            .components(separatedBy: CharacterSet.alphanumerics.inverted)
            .joined()
    }

    static func normalizedWorkdays(_ value: Int) -> Int {
        max(minWorkdays, min(value, maxWorkdays))
    }

    static func isAwaitingCDLReturn(_ row: CDLCaseLog, asOf: Date = Date()) -> Bool {
        guard let sent = row.sentToCdlAt, sent <= asOf else { return false }
        if let received = row.receivedFromCdlAt, received <= asOf { return false }
        if row.normalizedStatus == "completed", let completedAt = row.completedAt, completedAt <= asOf {
            return false
        }
        if row.normalizedStatus == "at-cdl"
            || row.normalizedStatus == "at cdl"
            || row.normalizedStatus == "atcdl" {
            return true
        }
        return row.direction.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "outgoing"
            && row.normalizedStatus != "completed"
    }

    private static func mergedOverrides(_ overrides: [CDLCaseTurnaroundOverride]) -> [CDLCaseTurnaroundOverride] {
        var byKey: [String: CDLCaseTurnaroundOverride] = [:]
        for override in overrides {
            guard let sanitized = override.sanitized() else { continue }
            byKey[sanitized.id] = sanitized
        }
        return byKey.values.sorted {
            $0.caseType.localizedCaseInsensitiveCompare($1.caseType) == .orderedAscending
        }
    }
}
