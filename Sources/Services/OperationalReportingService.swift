import Foundation
import SwiftData

struct ReportWorkItem: Identifiable, Equatable {
    let source: WorkSource
    let sourceID: String
    let doctorName: String
    let patientDisplayKey: String?
    let createdAt: Date
    let sentToCdlAt: Date?
    let receivedAt: Date?
    let completedAt: Date?
    let dueAt: Date?
    let statusKey: String
    let taskLabels: [String]
    let caseTypeLabel: String?
    let workUnitCount: Int?
    let workUnitLabel: String?
    let linkedCDLCaseNumber: String?
    let createdBy: String?
    let completedBy: String?
    let isDigital: Bool?
    let isQualityReview: Bool?
    let isOverdue: Bool
    let isOpen: Bool
    let turnaroundBusinessDays: Double?
    /// Work being redone rather than new production. Always false for in-house
    /// lab items: a denture repair is legitimate first-time bench work and is
    /// already reported separately as repair volume.
    let isRework: Bool
    /// Counting keys for fair production totals. Kept apart from `sourceID`,
    /// which identifies the record for display rather than for counting.
    let productionPatientKey: String?
    let productionCaseKey: String

    var id: String {
        "\(source.rawValue)-\(sourceID)"
    }

    var sourceDisplayName: String {
        source.displayName
    }

    var statusDisplayName: String {
        switch source {
        case .cdl:
            return statusKey.uppercased()
        case .inHouseLab:
            return LabWorkStatus(rawValue: statusKey)?.displayName ?? statusKey
        }
    }

    var referenceLabel: String {
        switch source {
        case .cdl:
            return linkedCDLCaseNumber ?? patientDisplayKey ?? "Unknown case"
        case .inHouseLab:
            if let linkedCDLCaseNumber, !linkedCDLCaseNumber.isEmpty {
                return linkedCDLCaseNumber
            }
            return patientDisplayKey ?? "Unknown patient"
        }
    }

    var taskSummary: String {
        let baseSummary: String
        if !taskLabels.isEmpty {
            baseSummary = taskLabels.joined(separator: ", ")
        } else {
            baseSummary = caseTypeLabel ?? "Unspecified"
        }

        guard source == .inHouseLab else { return baseSummary }
        let unitCount = workUnitCount ?? 1
        let unitLabel = workUnitLabel ?? "unit"
        return "\(baseSummary) • \(unitCount) \(LabWorkLog.pluralizedWorkUnitLabel(unitLabel, count: unitCount))"
    }
}

protocol ReportWorkItemConvertible {
    func asReportWorkItem(now: Date) -> ReportWorkItem
}

extension CDLCaseLog: ReportWorkItemConvertible {
    func asReportWorkItem(now: Date) -> ReportWorkItem {
        let caseNumber = DoctorDailyReportService.caseNumber(self)
        let patientInfo = DoctorDailyReportService.patientInfo(self)
        let open = status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() != "completed"
        let trimmedProduct = product?.trimmingCharacters(in: .whitespacesAndNewlines)
        let taskLabel: String?
        if let trimmedProduct, !trimmedProduct.isEmpty {
            taskLabel = trimmedProduct
        } else {
            let trimmedCaseType = caseType.trimmingCharacters(in: .whitespacesAndNewlines)
            taskLabel = trimmedCaseType.isEmpty ? nil : trimmedCaseType
        }

        return ReportWorkItem(
            source: .cdl,
            sourceID: id.uuidString,
            doctorName: DoctorDailyReportService.doctorIdentityKey(provider).isEmpty ? "Unknown Doctor" : provider.trimmingCharacters(in: .whitespacesAndNewlines),
            patientDisplayKey: patientInfo,
            createdAt: date,
            sentToCdlAt: sentToCdlAt,
            receivedAt: receivedFromCdlAt,
            completedAt: completedAt,
            dueAt: requestedReturnDate,
            statusKey: status,
            taskLabels: taskLabel.map { [$0] } ?? [],
            caseTypeLabel: caseType.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : caseType,
            workUnitCount: nil,
            workUnitLabel: nil,
            linkedCDLCaseNumber: caseNumber,
            createdBy: nil,
            completedBy: nil,
            isDigital: digitalCase ?? (deliveryMode?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "digital"),
            isQualityReview: needsReview || !CDLCaseQualityService.issues(for: self).isEmpty,
            isOverdue: ExecutiveReportPDFService.isOverdue(row: self, referenceDate: now),
            isOpen: open,
            turnaroundBusinessDays: turnaroundDays,
            isRework: DoctorProductionStatsService.isReworkProduction(self),
            productionPatientKey: DoctorProductionStatsService.patientProductionKey(for: self),
            productionCaseKey: DoctorProductionStatsService.caseIdentityKey(for: self)
        )
    }
}

extension LabWorkLog: ReportWorkItemConvertible {
    func asReportWorkItem(now: Date) -> ReportWorkItem {
        ReportWorkItem(
            source: .inHouseLab,
            sourceID: id.uuidString,
            doctorName: doctorName,
            patientDisplayKey: patientDisplayKey,
            createdAt: createdAt,
            sentToCdlAt: nil,
            receivedAt: receivedAt,
            completedAt: completedAt,
            dueAt: dueAt,
            statusKey: statusKey,
            taskLabels: taskLabels,
            caseTypeLabel: primaryTaskLabel,
            workUnitCount: resolvedWorkUnitCount,
            workUnitLabel: resolvedWorkUnitLabel,
            linkedCDLCaseNumber: linkedCDLCaseNumber,
            createdBy: createdByTech,
            completedBy: completedByTech,
            isDigital: nil,
            isQualityReview: nil,
            isOverdue: isOverdue(referenceDate: now),
            isOpen: isOpen,
            turnaroundBusinessDays: turnaroundBusinessDays,
            isRework: false,
            productionPatientKey: DoctorProductionStatsService.patientProductionKey(forLab: self),
            productionCaseKey: id.uuidString
        )
    }
}

struct OperationalDailySnapshot {
    let day: Date
    let sourceFilter: WorkSource?
    let totalOpenWork: Int
    let totalCompletedToday: Int
    let cdlOpen: Int
    let labOpen: Int
    let dueToday: Int
    let overdue: Int
    let visibleItems: [ReportWorkItem]
    let doctorRows: [DoctorOperationalRow]
}

struct DoctorOperationalRow: Identifiable, Equatable {
    let doctorName: String
    let cdlCount: Int
    let labCount: Int
    let combinedCount: Int
    let completedToday: Int
    let openCount: Int
    let overdueCount: Int

    var id: String { doctorName }
}

struct NamedCount: Identifiable, Equatable {
    let name: String
    let count: Int

    var id: String { name }
}

struct DoctorLabOperationalSection {
    let receivedToday: [ReportWorkItem]
    let completedToday: [ReportWorkItem]
    let openItems: [ReportWorkItem]
    let overdueItems: [ReportWorkItem]
    let topTaskTypes: [NamedCount]
    let averageBenchTurnaroundDays: Double?
}

struct LabTimingAnalytics {
    let totalCompletedCases: Int
    let trackedCases: Int
    let untrackedCompletedCases: Int
    let totalWorkUnits: Int
    let averageMinutesPerCase: Double?
    let averageMinutesPerUnit: Double?
    let taskRows: [LabTimingAnalyticsRow]
}

struct LabTimingAnalyticsRow: Identifiable, Equatable {
    let taskKey: String
    let taskLabel: String
    let workUnitLabel: String
    let trackedCases: Int
    let totalWorkUnits: Int
    let averageMinutesPerCase: Double
    let averageMinutesPerUnit: Double
    let totalTrackedMinutes: Double

    var id: String { taskKey }
}

private struct LabTimingContribution {
    let taskKey: String
    let trackedMinutes: Double
    let workUnits: Int
}

enum OperationalReportingService {
    static func loadReportItems(
        from startDate: Date,
        to endDate: Date,
        context: ModelContext,
        sourceFilter: WorkSource? = nil
    ) throws -> [ReportWorkItem] {
        let cdlRows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let labRows = try context.fetch(FetchDescriptor<LabWorkLog>())
        return loadReportItems(
            from: startDate,
            to: endDate,
            cdlRows: cdlRows,
            labRows: labRows,
            sourceFilter: sourceFilter
        )
    }

    static func loadReportItems(
        from startDate: Date,
        to endDate: Date,
        cdlRows: [CDLCaseLog],
        labRows: [LabWorkLog],
        sourceFilter: WorkSource? = nil
    ) -> [ReportWorkItem] {
        let now = min(Date(), endDate)
        let cdlItems = cdlRows
            .map { $0.asReportWorkItem(now: now) }
            .filter { itemIntersectsRange($0, startDate: startDate, endDate: endDate) }
        let labItems = labRows
            .filter { !$0.isArchived }
            .map { $0.asReportWorkItem(now: now) }
            .filter { itemIntersectsRange($0, startDate: startDate, endDate: endDate) }

        let allItems = cdlItems + labItems
        return filtered(items: allItems, sourceFilter: sourceFilter)
            .sorted { lhs, rhs in
                if lhs.createdAt != rhs.createdAt {
                    return lhs.createdAt > rhs.createdAt
                }
                return lhs.id > rhs.id
            }
    }

    static func buildDailySnapshot(
        day: Date,
        cdlRows: [CDLCaseLog],
        labRows: [LabWorkLog],
        sourceFilter: WorkSource? = nil,
        calendar: Calendar = .current
    ) -> OperationalDailySnapshot {
        let dayStart = calendar.startOfDay(for: day)
        let nextDay = calendar.date(byAdding: .day, value: 1, to: dayStart) ?? dayStart.addingTimeInterval(86400)
        let asOf = nextDay.addingTimeInterval(-1)
        let cdlItems = cdlRows.map { $0.asReportWorkItem(now: asOf) }
        let labItems = labRows.filter { !$0.isArchived }.map { $0.asReportWorkItem(now: asOf) }
        let allItems = cdlItems + labItems
        let visibleItems = filtered(items: allItems, sourceFilter: sourceFilter)

        let totalOpenWork = visibleItems.filter(\.isOpen).count
        let totalCompletedToday = visibleItems.filter { date($0.completedAt, isIn: dayStart..<nextDay) }.count
        let dueToday = visibleItems.filter { date($0.dueAt, isIn: dayStart..<nextDay) && $0.isOpen }.count
        let overdue = visibleItems.filter { $0.isOverdue && $0.isOpen }.count

        return OperationalDailySnapshot(
            day: dayStart,
            sourceFilter: sourceFilter,
            totalOpenWork: totalOpenWork,
            totalCompletedToday: totalCompletedToday,
            cdlOpen: cdlItems.filter(\.isOpen).count,
            labOpen: labItems.filter(\.isOpen).count,
            dueToday: dueToday,
            overdue: overdue,
            visibleItems: visibleItems,
            doctorRows: buildDoctorRows(
                dayStart: dayStart,
                nextDay: nextDay,
                items: visibleItems
            )
        )
    }

    static func dailyDoctorWorkload(
        _ snapshot: OperationalDailySnapshot, doctorActivity: DoctorActivityResolver
    ) -> (visible: [DoctorOperationalRow], message: String?) {
        let rows = snapshot.doctorRows
        guard !rows.isEmpty else { return ([], "No doctor activity matched the current daily filter.") }

        var visible: [DoctorOperationalRow] = []
        var hidden: [DoctorOperationalRow] = []
        for row in rows {
            if doctorActivity.isHidden(providerName: row.doctorName, periodStart: snapshot.day) {
                hidden.append(row)
            } else {
                visible.append(row)
            }
        }
        guard !hidden.isEmpty else { return (visible, nil) }

        let counts: [(KeyPath<DoctorOperationalRow, Int>, String)] = [
            (\.cdlCount, "CDL"), (\.labCount, "lab"), (\.completedToday, "completed today"),
            (\.openCount, "open"), (\.overdueCount, "overdue")
        ]
        let activity = counts.compactMap { key, label -> String? in
            let count = hidden.reduce(0) { $0 + $1[keyPath: key] }
            return count > 0 ? "\(count) \(label)" : nil
        }.joined(separator: ", ")
        return (visible, inactiveDoctorFootnote(activity))
    }

    static func inactiveDoctorFootnote(_ activity: String) -> String {
        "Inactive doctors not listed: \(activity) (included in clinic totals)."
    }

    static func buildDoctorLabSection(
        doctorName: String,
        reportDate: Date,
        labRows: [LabWorkLog],
        timeZone: TimeZone
    ) -> DoctorLabOperationalSection {
        let interval = DoctorDailyReportService.dayInterval(for: reportDate, timeZone: timeZone)
        let filteredRows = labRows.filter {
            !$0.isArchived && DoctorDailyReportService.doctorIdentityKey($0.doctorName) == DoctorDailyReportService.doctorIdentityKey(doctorName)
        }
        let items = filteredRows.map { $0.asReportWorkItem(now: interval.end.addingTimeInterval(-1)) }
        let receivedToday = items
            .filter { date($0.receivedAt, isIn: interval.start..<interval.end) }
            .sorted { lhs, rhs in
                sortDate(lhs.receivedAt, fallback: lhs.createdAt) > sortDate(rhs.receivedAt, fallback: rhs.createdAt)
            }
        let completedToday = items
            .filter { date($0.completedAt, isIn: interval.start..<interval.end) }
            .sorted { lhs, rhs in
                sortDate(lhs.completedAt, fallback: lhs.createdAt) > sortDate(rhs.completedAt, fallback: rhs.createdAt)
            }
        let openItems = items
            .filter(\.isOpen)
            .sorted { lhs, rhs in
                if lhs.isOverdue != rhs.isOverdue {
                    return lhs.isOverdue && !rhs.isOverdue
                }
                return sortDate(lhs.dueAt, fallback: .distantFuture) < sortDate(rhs.dueAt, fallback: .distantFuture)
            }
        let overdueItems = openItems.filter(\.isOverdue)
        let topTaskTypes = groupedCounts(
            items.flatMap(\.taskLabels)
        )
        let turnarounds = filteredRows.compactMap(\.turnaroundBusinessDays)
        let averageBenchTurnaroundDays: Double?
        if turnarounds.isEmpty {
            averageBenchTurnaroundDays = nil
        } else {
            averageBenchTurnaroundDays = turnarounds.reduce(0, +) / Double(turnarounds.count)
        }

        return DoctorLabOperationalSection(
            receivedToday: receivedToday,
            completedToday: completedToday,
            openItems: openItems,
            overdueItems: overdueItems,
            topTaskTypes: topTaskTypes,
            averageBenchTurnaroundDays: averageBenchTurnaroundDays
        )
    }

    static func buildProviderRows(
        cdlRows: [CDLCaseLog],
        labRows: [LabWorkLog],
        interval: DateInterval,
        isHiddenDoctor: (String) -> Bool
    ) -> (visible: [ProviderOperationalRow], hidden: [ProviderOperationalRow]) {
        let now = min(Date(), interval.end)
        let currentCDL = cdlRows.map { $0.asReportWorkItem(now: now) }
        let currentLab = labRows.filter { !$0.isArchived }.map { $0.asReportWorkItem(now: now) }
        var displayNameByDoctorKey: [String: String] = [:]
        var cdlByDoctorKey: [String: [OperationalWorkItem]] = [:]
        var labByDoctorKey: [String: [OperationalWorkItem]] = [:]

        for item in currentCDL {
            let doctorKey = normalizedDoctor(item.doctorName)
            guard !doctorKey.isEmpty else { continue }
            if displayNameByDoctorKey[doctorKey] == nil {
                displayNameByDoctorKey[doctorKey] = item.doctorName
            }
            cdlByDoctorKey[doctorKey, default: []].append(item)
        }
        for item in currentLab {
            let doctorKey = normalizedDoctor(item.doctorName)
            guard !doctorKey.isEmpty else { continue }
            if displayNameByDoctorKey[doctorKey] == nil {
                displayNameByDoctorKey[doctorKey] = item.doctorName
            }
            labByDoctorKey[doctorKey, default: []].append(item)
        }

        let range = interval.start..<interval.end
        let reportRows = displayNameByDoctorKey.compactMap { doctorKey, doctorName -> ProviderOperationalRow? in
            let doctorCDL = cdlByDoctorKey[doctorKey] ?? []
            let doctorLab = labByDoctorKey[doctorKey] ?? []
            let cdlCreated = dedupedByCase(doctorCDL.filter { date($0.sentToCdlAt, isIn: range) })
            let cdlCompleted = dedupedByCase(doctorCDL.filter { date($0.completedAt, isIn: range) })
            let labReceived = doctorLab.filter { date($0.receivedAt, isIn: range) }
            let labCompleted = doctorLab.filter { date($0.completedAt, isIn: range) }
            let openItems = dedupedByCase(
                doctorCDL.filter { $0.isOpen && $0.createdAt < interval.end }
                + doctorLab.filter { $0.isOpen && ($0.receivedAt ?? $0.createdAt) < interval.end }
            )
            guard !cdlCreated.isEmpty || !cdlCompleted.isEmpty || !labReceived.isEmpty ||
                !labCompleted.isEmpty || !openItems.isEmpty else { return nil }
            let cdlPatients = Set(cdlCreated.compactMap(\.productionPatientKey)).count
            let cdlUnresolvedPatientCases = cdlCreated.filter { $0.productionPatientKey == nil }.count

            return ProviderOperationalRow(
                doctorName: doctorName,
                cdlPatients: cdlPatients,
                cdlUnresolvedPatientCases: cdlUnresolvedPatientCases,
                cdlCreated: cdlCreated.count,
                reworkCount: cdlCreated.filter(\.isRework).count,
                cdlCompleted: cdlCompleted.count,
                labReceived: labReceived.count,
                labCompleted: labCompleted.count,
                openTotal: openItems.count,
                overdueTotal: openItems.filter(\.isOverdue).count
            )
        }
        .sorted { lhs, rhs in
            if lhs.cdlCreated != rhs.cdlCreated { return lhs.cdlCreated > rhs.cdlCreated }
            if lhs.cdlPatients != rhs.cdlPatients { return lhs.cdlPatients > rhs.cdlPatients }
            if lhs.labReceived != rhs.labReceived { return lhs.labReceived > rhs.labReceived }
            if lhs.openTotal != rhs.openTotal { return lhs.openTotal > rhs.openTotal }
            return lhs.doctorName < rhs.doctorName
        }

        var visible: [ProviderOperationalRow] = []
        var hidden: [ProviderOperationalRow] = []
        for row in reportRows {
            if isHiddenDoctor(row.doctorName) {
                hidden.append(row)
            } else {
                visible.append(row)
            }
        }
        return (visible, hidden)
    }

    static func buildLabTimingAnalytics(
        labRows: [LabWorkLog],
        interval: DateInterval? = nil
    ) -> LabTimingAnalytics {
        let completedRows = labRows.filter { row in
            guard !row.isArchived, row.status == .completed, let completedAt = row.completedAt else {
                return false
            }
            guard let interval else { return true }
            return completedAt >= interval.start && completedAt < interval.end
        }

        let trackedEntries: [(row: LabWorkLog, minutes: Double)] = completedRows.compactMap { row in
            guard let minutes = row.benchDurationMinutes, minutes >= 1 else { return nil }
            return (row, minutes)
        }
        let totalTrackedMinutes = trackedEntries.reduce(0) { $0 + $1.minutes }
        let baselineMinutesPerUnit = baselineMinutesPerUnitByTaskKey(from: trackedEntries)
        let fallbackMinutesPerUnit = median(Array(baselineMinutesPerUnit.values)) ?? 1
        let contributions = trackedEntries.flatMap { entry in
            timingContributions(
                for: entry.row,
                trackedMinutes: entry.minutes,
                baselineMinutesPerUnit: baselineMinutesPerUnit,
                fallbackMinutesPerUnit: fallbackMinutesPerUnit
            )
        }
        let totalWorkUnits = contributions.reduce(0) { $0 + $1.workUnits }
        let groupedContributions = Dictionary(grouping: contributions, by: \.taskKey)

        let taskRows = groupedContributions.map { key, taskContributions -> LabTimingAnalyticsRow in
            let trackedMinutes = taskContributions.reduce(0) { $0 + $1.trackedMinutes }
            let trackedCases = taskContributions.count
            let workUnits = taskContributions.reduce(0) { $0 + $1.workUnits }
            let taskLabel = LabSettingsService.shared.displayName(forTaskKey: key)
            let workUnitLabel = LabSettingsService.shared.defaultWorkUnitLabel(forTaskKey: key)

            return LabTimingAnalyticsRow(
                taskKey: key,
                taskLabel: taskLabel,
                workUnitLabel: workUnitLabel,
                trackedCases: trackedCases,
                totalWorkUnits: workUnits,
                averageMinutesPerCase: trackedMinutes / Double(trackedCases),
                averageMinutesPerUnit: trackedMinutes / Double(max(workUnits, 1)),
                totalTrackedMinutes: trackedMinutes
            )
        }
        .sorted { lhs, rhs in
            if lhs.trackedCases != rhs.trackedCases {
                return lhs.trackedCases > rhs.trackedCases
            }
            return lhs.taskLabel < rhs.taskLabel
        }

        let averageMinutesPerCase = trackedEntries.isEmpty ? nil : totalTrackedMinutes / Double(trackedEntries.count)
        let averageMinutesPerUnit = totalWorkUnits == 0 ? nil : totalTrackedMinutes / Double(totalWorkUnits)

        return LabTimingAnalytics(
            totalCompletedCases: completedRows.count,
            trackedCases: trackedEntries.count,
            untrackedCompletedCases: max(0, completedRows.count - trackedEntries.count),
            totalWorkUnits: totalWorkUnits,
            averageMinutesPerCase: averageMinutesPerCase,
            averageMinutesPerUnit: averageMinutesPerUnit,
            taskRows: taskRows
        )
    }

    private static func baselineMinutesPerUnitByTaskKey(from trackedEntries: [(row: LabWorkLog, minutes: Double)]) -> [String: Double] {
        var totalsByTaskKey: [String: (minutes: Double, units: Int)] = [:]
        for entry in trackedEntries {
            let taskKeys = entry.row.taskKeysForTimingAnalytics
            guard taskKeys.count == 1 else { continue }
            let key = taskKeys.first ?? LabWorkTaskType.other.rawValue
            var current = totalsByTaskKey[key] ?? (0, 0)
            current.minutes += entry.minutes
            current.units += entry.row.resolvedWorkUnitCount
            totalsByTaskKey[key] = current
        }

        return totalsByTaskKey.reduce(into: [:]) { result, entry in
            guard entry.value.minutes > 0, entry.value.units > 0 else { return }
            result[entry.key] = entry.value.minutes / Double(entry.value.units)
        }
    }

    private static func timingContributions(
        for row: LabWorkLog,
        trackedMinutes: Double,
        baselineMinutesPerUnit: [String: Double],
        fallbackMinutesPerUnit: Double
    ) -> [LabTimingContribution] {
        guard trackedMinutes >= 1 else { return [] }

        let taskKeys = row.taskKeysForTimingAnalytics
        let recordedStepTimings = row.taskStepTimings.filter {
            taskKeys.contains($0.taskKey) && $0.durationMinutes >= 1
        }
        if !recordedStepTimings.isEmpty {
            return recordedStepTimings.map { timing in
                LabTimingContribution(
                    taskKey: timing.taskKey,
                    trackedMinutes: timing.durationMinutes,
                    workUnits: row.workUnitCountForTimingAnalytics(taskKey: timing.taskKey)
                )
            }
        }

        guard taskKeys.count > 1 else {
            let taskKey = taskKeys.first ?? LabWorkTaskType.other.rawValue
            return [
                LabTimingContribution(
                    taskKey: taskKey,
                    trackedMinutes: trackedMinutes,
                    workUnits: row.resolvedWorkUnitCount
                )
            ]
        }

        let weightedParts = taskKeys.map { taskKey -> (taskKey: String, workUnits: Int, weight: Double) in
            let workUnits = row.workUnitCountForTimingAnalytics(taskKey: taskKey)
            let minutesPerUnit = max(1, baselineMinutesPerUnit[taskKey] ?? fallbackMinutesPerUnit)
            return (taskKey, workUnits, Double(workUnits) * minutesPerUnit)
        }
        let totalWeight = weightedParts.reduce(0) { $0 + $1.weight }
        guard totalWeight > 0 else { return [] }

        return weightedParts.map { part in
            LabTimingContribution(
                taskKey: part.taskKey,
                trackedMinutes: trackedMinutes * part.weight / totalWeight,
                workUnits: part.workUnits
            )
        }
    }

    private static func median(_ values: [Double]) -> Double? {
        let sortedValues = values.filter { $0 > 0 }.sorted()
        guard !sortedValues.isEmpty else { return nil }
        let middle = sortedValues.count / 2
        if sortedValues.count.isMultiple(of: 2) {
            return (sortedValues[middle - 1] + sortedValues[middle]) / 2
        }
        return sortedValues[middle]
    }

    static func groupedCounts(_ values: [String], limit: Int = 5) -> [NamedCount] {
        Dictionary(grouping: values) { $0 }
            .map { NamedCount(name: $0.key, count: $0.value.count) }
            .sorted { lhs, rhs in
                if lhs.count != rhs.count { return lhs.count > rhs.count }
                return lhs.name < rhs.name
            }
            .prefix(limit)
            .map { $0 }
    }

    private static func filtered(items: [ReportWorkItem], sourceFilter: WorkSource?) -> [ReportWorkItem] {
        guard let sourceFilter else { return items }
        return items.filter { $0.source == sourceFilter }
    }

    private static func buildDoctorRows(
        dayStart: Date,
        nextDay: Date,
        items: [ReportWorkItem]
    ) -> [DoctorOperationalRow] {
        let grouped = Dictionary(grouping: items) { normalizedDoctor($0.doctorName) }

        return grouped.compactMap { _, doctorItems in
            guard let first = doctorItems.first else { return nil }
            let cdlCount = doctorItems.filter {
                $0.source == .cdl && itemTouchesDay($0, dayStart: dayStart, nextDay: nextDay)
            }.count
            let labCount = doctorItems.filter {
                $0.source == .inHouseLab && itemTouchesDay($0, dayStart: dayStart, nextDay: nextDay)
            }.count
            let completedToday = doctorItems.filter { date($0.completedAt, isIn: dayStart..<nextDay) }.count
            let openCount = doctorItems.filter(\.isOpen).count
            let overdueCount = doctorItems.filter { $0.isOverdue && $0.isOpen }.count
            let combinedCount = cdlCount + labCount
            guard combinedCount > 0 || openCount > 0 else { return nil }

            return DoctorOperationalRow(
                doctorName: first.doctorName,
                cdlCount: cdlCount,
                labCount: labCount,
                combinedCount: combinedCount,
                completedToday: completedToday,
                openCount: openCount,
                overdueCount: overdueCount
            )
        }
        .sorted { lhs, rhs in
            if lhs.openCount != rhs.openCount { return lhs.openCount > rhs.openCount }
            if lhs.combinedCount != rhs.combinedCount { return lhs.combinedCount > rhs.combinedCount }
            return lhs.doctorName < rhs.doctorName
        }
    }

    private static func itemIntersectsRange(_ item: ReportWorkItem, startDate: Date, endDate: Date) -> Bool {
        date(item.createdAt, isIn: startDate..<endDate)
            || date(item.sentToCdlAt, isIn: startDate..<endDate)
            || date(item.receivedAt, isIn: startDate..<endDate)
            || date(item.completedAt, isIn: startDate..<endDate)
            || date(item.dueAt, isIn: startDate..<endDate)
            || (item.isOpen && item.createdAt < endDate)
    }

    private static func itemTouchesDay(_ item: ReportWorkItem, dayStart: Date, nextDay: Date) -> Bool {
        date(item.createdAt, isIn: dayStart..<nextDay)
            || date(item.sentToCdlAt, isIn: dayStart..<nextDay)
            || date(item.receivedAt, isIn: dayStart..<nextDay)
            || date(item.completedAt, isIn: dayStart..<nextDay)
            || (item.isOpen && item.createdAt < nextDay)
    }

    private static func date(_ value: Date?, isIn range: Range<Date>) -> Bool {
        guard let value else { return false }
        return range.contains(value)
    }

    private static func normalizedDoctor(_ value: String) -> String {
        DoctorDailyReportService.doctorIdentityKey(value)
    }

    /// One case counts once, however many times it was entered.
    private static func dedupedByCase(_ items: [ReportWorkItem]) -> [ReportWorkItem] {
        var seen: Set<String> = []
        return items.filter { seen.insert("\($0.source.rawValue)-\($0.productionCaseKey)").inserted }
    }

    private static func sortDate(_ date: Date?, fallback: Date) -> Date {
        date ?? fallback
    }
}

struct ProviderOperationalRow: Identifiable, Equatable {
    let doctorName: String
    /// Distinct valid patient identifiers among `cdlCreated`. Lab work stays a
    /// separate item count so it cannot silently inflate the CDL ranking.
    let cdlPatients: Int
    /// Deduped CDL cases whose patient identifier could not be verified. These
    /// remain visible without being invented as additional patients.
    let cdlUnresolvedPatientCases: Int
    let cdlCreated: Int
    /// Remakes/redos included in `cdlCreated`, broken out so redone work cannot
    /// pad production unnoticed.
    let reworkCount: Int
    let cdlCompleted: Int
    let labReceived: Int
    let labCompleted: Int
    let openTotal: Int
    let overdueTotal: Int

    var id: String { doctorName }
}
