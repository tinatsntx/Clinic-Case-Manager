import Foundation
import SwiftData

struct ReportWorkItem: Identifiable, Equatable {
    let source: WorkSource
    let sourceID: String
    let doctorName: String
    let patientDisplayKey: String?
    let createdAt: Date
    let receivedAt: Date?
    let completedAt: Date?
    let dueAt: Date?
    let statusKey: String
    let taskLabels: [String]
    let caseTypeLabel: String?
    let linkedCDLCaseNumber: String?
    let createdBy: String?
    let completedBy: String?
    let isDigital: Bool?
    let isQualityReview: Bool?
    let isOverdue: Bool
    let isOpen: Bool
    let turnaroundBusinessDays: Double?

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
        if !taskLabels.isEmpty {
            return taskLabels.joined(separator: ", ")
        }
        return caseTypeLabel ?? "Unspecified"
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
            doctorName: DoctorDailyReportService.normalizedDoctorName(provider).isEmpty ? "Unknown Doctor" : provider.trimmingCharacters(in: .whitespacesAndNewlines),
            patientDisplayKey: patientInfo,
            createdAt: date,
            receivedAt: receivedFromCdlAt,
            completedAt: completedAt,
            dueAt: requestedReturnDate,
            statusKey: status,
            taskLabels: taskLabel.map { [$0] } ?? [],
            caseTypeLabel: caseType.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : caseType,
            linkedCDLCaseNumber: caseNumber,
            createdBy: nil,
            completedBy: nil,
            isDigital: digitalCase ?? (deliveryMode?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "digital"),
            isQualityReview: needsReview || !CDLCaseQualityService.issues(for: self).isEmpty,
            isOverdue: ExecutiveReportPDFService.isOverdue(row: self, referenceDate: now),
            isOpen: open,
            turnaroundBusinessDays: turnaroundDays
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
            receivedAt: receivedAt,
            completedAt: completedAt,
            dueAt: dueAt,
            statusKey: statusKey,
            taskLabels: taskLabels,
            caseTypeLabel: primaryTaskType?.displayName,
            linkedCDLCaseNumber: linkedCDLCaseNumber,
            createdBy: createdByTech,
            completedBy: completedByTech,
            isDigital: nil,
            isQualityReview: nil,
            isOverdue: isOverdue(referenceDate: now),
            isOpen: isOpen,
            turnaroundBusinessDays: turnaroundBusinessDays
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

    static func buildDoctorLabSection(
        doctorName: String,
        reportDate: Date,
        labRows: [LabWorkLog],
        timeZone: TimeZone
    ) -> DoctorLabOperationalSection {
        let interval = DoctorDailyReportService.dayInterval(for: reportDate, timeZone: timeZone)
        let filteredRows = labRows.filter {
            !$0.isArchived && DoctorDailyReportService.normalizedDoctorName($0.doctorName) == DoctorDailyReportService.normalizedDoctorName(doctorName)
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
        interval: DateInterval
    ) -> [ProviderOperationalRow] {
        let currentCDL = cdlRows.map { $0.asReportWorkItem(now: min(Date(), interval.end)) }
        let currentLab = labRows.filter { !$0.isArchived }.map { $0.asReportWorkItem(now: min(Date(), interval.end)) }

        let doctorNames = Set(currentCDL.map(\.doctorName)).union(currentLab.map(\.doctorName))

        return doctorNames.map { doctorName in
            let cdlCreated = currentCDL.filter {
                normalizedDoctor($0.doctorName) == normalizedDoctor(doctorName) && date($0.createdAt, isIn: interval.start..<interval.end)
            }
            let cdlCompleted = currentCDL.filter {
                normalizedDoctor($0.doctorName) == normalizedDoctor(doctorName) && date($0.completedAt, isIn: interval.start..<interval.end)
            }
            let labReceived = currentLab.filter {
                normalizedDoctor($0.doctorName) == normalizedDoctor(doctorName) && date($0.receivedAt, isIn: interval.start..<interval.end)
            }
            let labCompleted = currentLab.filter {
                normalizedDoctor($0.doctorName) == normalizedDoctor(doctorName) && date($0.completedAt, isIn: interval.start..<interval.end)
            }
            let openTotal = (cdlCreated + cdlCompleted + labReceived + labCompleted).filter(\.isOpen).count
            let overdueTotal = (currentCDL + currentLab).filter {
                normalizedDoctor($0.doctorName) == normalizedDoctor(doctorName) && $0.isOpen && $0.isOverdue
            }.count

            return ProviderOperationalRow(
                doctorName: doctorName,
                cdlCreated: cdlCreated.count,
                cdlCompleted: cdlCompleted.count,
                labReceived: labReceived.count,
                labCompleted: labCompleted.count,
                openTotal: openTotal,
                overdueTotal: overdueTotal
            )
        }
        .sorted { lhs, rhs in
            if lhs.openTotal != rhs.openTotal { return lhs.openTotal > rhs.openTotal }
            if lhs.cdlCreated + lhs.labReceived != rhs.cdlCreated + rhs.labReceived {
                return lhs.cdlCreated + lhs.labReceived > rhs.cdlCreated + rhs.labReceived
            }
            return lhs.doctorName < rhs.doctorName
        }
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
            || date(item.receivedAt, isIn: startDate..<endDate)
            || date(item.completedAt, isIn: startDate..<endDate)
            || date(item.dueAt, isIn: startDate..<endDate)
            || (item.isOpen && item.createdAt < endDate)
    }

    private static func itemTouchesDay(_ item: ReportWorkItem, dayStart: Date, nextDay: Date) -> Bool {
        date(item.createdAt, isIn: dayStart..<nextDay)
            || date(item.receivedAt, isIn: dayStart..<nextDay)
            || date(item.completedAt, isIn: dayStart..<nextDay)
            || (item.isOpen && item.createdAt < nextDay)
    }

    private static func date(_ value: Date?, isIn range: Range<Date>) -> Bool {
        guard let value else { return false }
        return range.contains(value)
    }

    private static func normalizedDoctor(_ value: String) -> String {
        DoctorDailyReportService.normalizedDoctorName(value)
    }

    private static func sortDate(_ date: Date?, fallback: Date) -> Date {
        date ?? fallback
    }
}

struct ProviderOperationalRow: Identifiable, Equatable {
    let doctorName: String
    let cdlCreated: Int
    let cdlCompleted: Int
    let labReceived: Int
    let labCompleted: Int
    let openTotal: Int
    let overdueTotal: Int

    var id: String { doctorName }
}
