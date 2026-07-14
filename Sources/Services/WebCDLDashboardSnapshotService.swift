import Foundation
import SwiftData

@MainActor
enum WebCDLDashboardSnapshotService {
    static func makeSnapshot(
        in context: ModelContext,
        deviceId: String?,
        capturedAt: Date = Date(),
        calendar: Calendar = .current,
        turnaroundPolicy: CDLTurnaroundPolicyService = .shared
    ) throws -> WebCDLDashboardSnapshotRequest {
        let patients = try context.fetch(FetchDescriptor<Patient>())
        let tasks = try context.fetch(FetchDescriptor<TaskItem>())
        let cdlCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let labRows = try context.fetch(FetchDescriptor<LabWorkLog>())
        let operationalAssets = try context.fetch(FetchDescriptor<OperationalAsset>())

        let openTasks = tasks.filter { $0.taskStatus != .completed && $0.taskStatus != .canceled }
        let dueTodayTasks = openTasks.filter { task in
            guard let due = task.dueDate else { return false }
            return Calendar.current.isDateInToday(due)
        }
        let openCDLCases = cdlCases.filter(\.isOpenForDashboard)
        let turnaroundContext = turnaroundPolicy.evaluationContext(comparisonRows: cdlCases)
        let overdueCDLCases = cdlCases.filter {
            turnaroundPolicy.isOverdueAtCDL(
                $0,
                asOf: capturedAt,
                calendar: calendar,
                evaluationContext: turnaroundContext
            )
        }
        let overdueCaseStableIds = overdueCDLCases
            .map { $0.id.uuidString.lowercased() }
            .sorted()
        let reviewQueueCases = cdlCases.filter { $0.needsReview || !CDLCaseQualityService.issues(for: $0).isEmpty }
        let openLabRows = labRows.filter { $0.isOpen && !$0.isArchived }
        let overdueLabRows = openLabRows.filter { $0.isOverdue() }
        let dueReminders = operationalAssets.flatMap { $0.dueReminders() }
        let operationalMissingMetadataAssets = operationalAssets
            .filter(\.isReminderEligible)
            .filter { !$0.missingMetadataFields.isEmpty }

        return WebCDLDashboardSnapshotRequest(
            capturedAt: capturedAt,
            deviceId: deviceId,
            counts: WebCDLDashboardSnapshotCounts(
                patients: patients.count,
                openTasks: openTasks.count,
                dueTodayTasks: dueTodayTasks.count,
                casesOpen: openCDLCases.count,
                overdueCases: overdueCaseStableIds.count,
                reviewQueue: reviewQueueCases.count,
                inHouseLab: openLabRows.count,
                overdueLab: overdueLabRows.count,
                reports: overdueCaseStableIds.count + overdueLabRows.count,
                equipmentDue: dueReminders.filter { $0.state == .dueNow }.count,
                equipmentDueSoon: dueReminders.filter { $0.state == .dueSoon }.count,
                assetDataMissing: operationalMissingMetadataAssets.count
            ),
            overdue: WebCDLDashboardSnapshotOverdue(
                policyVersion: WebCDLDashboardSnapshotOverdue.currentPolicyVersion,
                timeZone: calendar.timeZone.identifier,
                caseStableIds: overdueCaseStableIds
            )
        )
    }

    static func uploadSnapshotIfSupported(
        in context: ModelContext,
        client: WebCDLSyncClienting,
        deviceId: String?,
        capturedAt: Date = Date()
    ) async throws {
        guard let dashboardClient = client as? WebCDLSyncDashboardSnapshotClienting else {
            return
        }
        let snapshot = try makeSnapshot(in: context, deviceId: deviceId, capturedAt: capturedAt)
        do {
            _ = try await dashboardClient.putDashboardSnapshot(snapshot)
        } catch WebCDLDashboardSnapshotUploadError.unsupportedContract {
            _ = try await dashboardClient.putDashboardSnapshot(snapshot.legacyCountOnlyFallback())
        }
    }
}
