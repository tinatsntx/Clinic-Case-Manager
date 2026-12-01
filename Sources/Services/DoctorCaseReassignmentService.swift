import Foundation
import SwiftData

struct DoctorCaseReassignmentTarget: Hashable {
    let doctorName: String
    let createContactIfNeeded: Bool

    init(doctorName: String, createContactIfNeeded: Bool = false) {
        self.doctorName = doctorName
        self.createContactIfNeeded = createContactIfNeeded
    }
}

struct DoctorCaseReassignmentTargetOption: Identifiable {
    let id: String
    let name: String
    let isCustom: Bool
}

enum DoctorCaseReassignmentPlan: Equatable {
    case allToOne(DoctorCaseReassignmentTarget)
    case perCase([UUID: DoctorCaseReassignmentTarget])
}

struct DoctorCaseReassignmentPreview: Equatable {
    let activeCaseIDs: [UUID]
    let completedCaseCount: Int
    let activeLabWorkCount: Int
}

struct DoctorCaseReassignmentResult: Equatable {
    let reassignedCaseCount: Int
    let completedCaseCount: Int
    let activeLabWorkCount: Int
    let createdDoctorContactNames: [String]
    let targetsMissingReportEmail: [String]
    let targetsWithReportsPaused: [String]
    let syncRecordedCount: Int
}

enum DoctorCaseReassignmentError: LocalizedError, Equatable {
    case sourceDoctorRequired
    case noActiveCases
    case targetDoctorRequired
    case targetMatchesSource(String)
    case inactiveTarget(String)
    case incompletePerCaseAssignments(missingCount: Int, extraCount: Int)
    case syncQueueUnavailable(blockedCount: Int)
    case casesNotSyncable(count: Int)

    var errorDescription: String? {
        switch self {
        case .sourceDoctorRequired:
            return "The departing doctor name is required."
        case .noActiveCases:
            return "There are no active cases to reassign."
        case .targetDoctorRequired:
            return "Choose a target doctor for every active case."
        case .targetMatchesSource(let doctorName):
            return "Choose a doctor other than \(doctorName)."
        case .inactiveTarget(let doctorName):
            return "\(doctorName) is inactive. Choose an active doctor."
        case .incompletePerCaseAssignments(let missingCount, let extraCount):
            if missingCount > 0 {
                return "Choose a target doctor for all \(missingCount) unassigned active case\(missingCount == 1 ? "" : "s")."
            }
            return "The assignment list contains \(extraCount) case\(extraCount == 1 ? "" : "s") that are no longer active for this doctor. Refresh and try again."
        case .syncQueueUnavailable(let blockedCount):
            return "Could not queue \(blockedCount) case\(blockedCount == 1 ? "" : "s") for Web Sync. No reassignment was saved. Resolve Web Sync setup or conflicts, then try again."
        case .casesNotSyncable(let count):
            return "\(count) case\(count == 1 ? " has" : "s have") fields that Web Sync cannot accept. No reassignment was saved. Correct the case validation issues, then try again."
        }
    }
}

@MainActor
enum DoctorCaseReassignmentService {
    typealias SyncBatchCommitter = @MainActor (
        [CDLCaseLog],
        () throws -> Void
    ) throws -> WebCDLSyncChangeTracker.BatchUpsertResult
    typealias AuditLogger = (CDLCaseLog, String, String) -> Void

    static func targetOptions(
        sourceKey: String,
        contacts: [DoctorContact],
        providerNames: [String],
        customNames: [String],
        activity: DoctorActivityResolver
    ) -> [DoctorCaseReassignmentTargetOption] {
        var seenKeys: Set<String> = [sourceKey]
        var options: [DoctorCaseReassignmentTargetOption] = []

        func add(_ name: String, isCustom: Bool) {
            let key = DoctorDailyReportService.doctorIdentityKey(name)
            guard !key.isEmpty, seenKeys.insert(key).inserted,
                  !activity.isInactive(providerName: name) else { return }
            options.append(DoctorCaseReassignmentTargetOption(id: key, name: name, isCustom: isCustom))
        }

        for contact in contacts.sorted(by: preferredContactOrder) {
            add(contact.name.trimmingCharacters(in: .whitespacesAndNewlines), isCustom: false)
        }
        let sortedProviders = providerNames
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
        for name in sortedProviders { add(name, isCustom: false) }
        for name in customNames { add(name, isCustom: true) }

        return options.sorted {
            $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending
        }
    }

    private static func preferredContactOrder(_ lhs: DoctorContact, _ rhs: DoctorContact) -> Bool {
        let lhsHasEmail = !DoctorDailyReportService.parseEmailList(lhs.emailTo).isEmpty
        let rhsHasEmail = !DoctorDailyReportService.parseEmailList(rhs.emailTo).isEmpty
        if lhsHasEmail != rhsHasEmail { return lhsHasEmail }
        if lhs.updatedAt != rhs.updatedAt { return lhs.updatedAt > rhs.updatedAt }
        return lhs.name.localizedCaseInsensitiveCompare(rhs.name) == .orderedAscending
    }

    static func preview(
        sourceDoctorName: String,
        cases: [CDLCaseLog],
        labRows: [LabWorkLog]
    ) -> DoctorCaseReassignmentPreview {
        let sourceKey = DoctorDailyReportService.doctorIdentityKey(sourceDoctorName)
        let matchingCases = cases.filter {
            DoctorDailyReportService.doctorIdentityKey($0.provider) == sourceKey
        }
        let activeCaseIDs = matchingCases
            .filter { $0.normalizedStatus != "completed" }
            .sorted { lhs, rhs in
                if lhs.date != rhs.date { return lhs.date > rhs.date }
                return lhs.id.uuidString < rhs.id.uuidString
            }
            .map(\.id)
        let completedCaseCount = matchingCases.filter { $0.normalizedStatus == "completed" }.count
        let activeLabWorkCount = labRows.filter {
            $0.isOpen && DoctorDailyReportService.doctorIdentityKey($0.doctorName) == sourceKey
        }.count

        return DoctorCaseReassignmentPreview(
            activeCaseIDs: activeCaseIDs,
            completedCaseCount: completedCaseCount,
            activeLabWorkCount: activeLabWorkCount
        )
    }

    static func reassign(
        sourceDoctorName: String,
        plan: DoctorCaseReassignmentPlan,
        in context: ModelContext,
        now: Date = .now,
        activityStore: DoctorActivityStore = .shared,
        commitSyncBatch: SyncBatchCommitter = { rows, commitLocalChanges in
            try WebCDLSyncChangeTracker.recordUpserts(
                rows: rows,
                commitLocalChanges: commitLocalChanges
            )
        },
        auditLogger: AuditLogger = { row, oldDoctor, newDoctor in
            CDLCaseAuditService.log(
                action: "case-reassigned",
                row: row,
                details: "\(oldDoctor) -> \(newDoctor)"
            )
        }
    ) throws -> DoctorCaseReassignmentResult {
        let trimmedSource = sourceDoctorName.trimmingCharacters(in: .whitespacesAndNewlines)
        let sourceKey = DoctorDailyReportService.doctorIdentityKey(trimmedSource)
        guard !sourceKey.isEmpty else {
            throw DoctorCaseReassignmentError.sourceDoctorRequired
        }

        let allCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        let labRows = try context.fetch(FetchDescriptor<LabWorkLog>())
        let currentPreview = preview(
            sourceDoctorName: trimmedSource,
            cases: allCases,
            labRows: labRows
        )
        let activeCaseIDSet = Set(currentPreview.activeCaseIDs)
        let activeCases = allCases.filter { activeCaseIDSet.contains($0.id) }
        guard !activeCases.isEmpty else {
            throw DoctorCaseReassignmentError.noActiveCases
        }

        let targetByCaseID = try resolvedTargets(
            plan: plan,
            activeCases: activeCases,
            sourceDoctorName: trimmedSource,
            sourceKey: sourceKey
        )
        let activity = activityStore.resolver(contacts: contacts)
        let targetNames = Set(targetByCaseID.values.map(\.doctorName))
        if let inactive = targetNames.sorted().first(where: { activity.isInactive(providerName: $0) }) {
            throw DoctorCaseReassignmentError.inactiveTarget(inactive)
        }

        var contactsByDoctorKey: [String: [DoctorContact]] = [:]
        for contact in contacts {
            let key = DoctorDailyReportService.doctorIdentityKey(contact.name)
            guard !key.isEmpty else { continue }
            contactsByDoctorKey[key, default: []].append(contact)
        }
        let providerKeys = Set(allCases.map { DoctorDailyReportService.doctorIdentityKey($0.provider) })

        var createdContacts: [DoctorContact] = []
        var targetNameByKey: [String: String] = [:]
        var targetRequestsContactByKey: [String: Bool] = [:]
        for row in activeCases {
            guard let target = targetByCaseID[row.id] else { continue }
            let key = DoctorDailyReportService.doctorIdentityKey(target.doctorName)
            if targetNameByKey[key] == nil {
                targetNameByKey[key] = target.doctorName
            }
            targetRequestsContactByKey[key] = (targetRequestsContactByKey[key] ?? false) || target.createContactIfNeeded
        }

        for key in targetNameByKey.keys.sorted() {
            guard targetRequestsContactByKey[key] == true,
                  contactsByDoctorKey[key, default: []].isEmpty,
                  !providerKeys.contains(key),
                  let doctorName = targetNameByKey[key] else {
                continue
            }
            let contact = DoctorContact(
                name: doctorName,
                emailTo: "",
                sendDailyReport: true,
                preferredTimezone: "America/Chicago",
                createdAt: now,
                updatedAt: now
            )
            createdContacts.append(contact)
            contactsByDoctorKey[key, default: []].append(contact)
        }

        let contactMutation = createdContacts.isEmpty ? nil : try activityStore.captureContactMutation(
            contacts: contacts, in: context, cdlRows: allCases
        )

        for contact in createdContacts { context.insert(contact) }

        var moves: [(
            row: CDLCaseLog,
            oldDoctor: String,
            newDoctor: String,
            oldUpdatedAt: Date,
            oldCaseKey: String
        )] = []
        moves.reserveCapacity(activeCases.count)
        for row in activeCases {
            guard let target = targetByCaseID[row.id] else { continue }
            let oldDoctor = row.provider
            let oldUpdatedAt = row.updatedAt
            let oldCaseKey = row.caseKey
            row.provider = target.doctorName
            row.updatedAt = now
            row.caseKey = refreshedCaseKey(for: row)
            moves.append((
                row: row,
                oldDoctor: oldDoctor,
                newDoctor: target.doctorName,
                oldUpdatedAt: oldUpdatedAt,
                oldCaseKey: oldCaseKey
            ))
        }

        func rollbackReassignment() {
            for move in moves {
                move.row.provider = move.oldDoctor
                move.row.updatedAt = move.oldUpdatedAt
                move.row.caseKey = move.oldCaseKey
            }
            context.rollback()
        }

        let batchResult: WebCDLSyncChangeTracker.BatchUpsertResult
        do {
            batchResult = try commitSyncBatch(moves.map(\.row)) {
                try context.save()
            }
        } catch {
            rollbackReassignment()
            throw error
        }

        let syncRecordedCount: Int
        switch batchResult {
        case .recorded(let count) where count == moves.count:
            syncRecordedCount = count
        case .skippedUnsyncable(let count):
            rollbackReassignment()
            throw DoctorCaseReassignmentError.casesNotSyncable(count: count)
        case .skippedPendingReview(let count):
            rollbackReassignment()
            throw DoctorCaseReassignmentError.syncQueueUnavailable(blockedCount: count)
        case .recorded(_), .skippedMissingScope, .failed:
            rollbackReassignment()
            throw DoctorCaseReassignmentError.syncQueueUnavailable(blockedCount: moves.count)
        }

        if let contactMutation {
            activityStore.preserveContactMutation(contactMutation, contacts: contacts + createdContacts)
        }
        for move in moves {
            auditLogger(move.row, move.oldDoctor, move.newDoctor)
        }

        let reportWarnings = reportDeliveryWarnings(
            targetNameByKey: targetNameByKey,
            contactsByDoctorKey: contactsByDoctorKey
        )

        return DoctorCaseReassignmentResult(
            reassignedCaseCount: moves.count,
            completedCaseCount: currentPreview.completedCaseCount,
            activeLabWorkCount: currentPreview.activeLabWorkCount,
            createdDoctorContactNames: createdContacts.map(\.name).sorted(),
            targetsMissingReportEmail: reportWarnings.missingEmail,
            targetsWithReportsPaused: reportWarnings.paused,
            syncRecordedCount: syncRecordedCount
        )
    }

    private static func resolvedTargets(
        plan: DoctorCaseReassignmentPlan,
        activeCases: [CDLCaseLog],
        sourceDoctorName: String,
        sourceKey: String
    ) throws -> [UUID: DoctorCaseReassignmentTarget] {
        let rawTargets: [UUID: DoctorCaseReassignmentTarget]
        switch plan {
        case .allToOne(let target):
            rawTargets = Dictionary(uniqueKeysWithValues: activeCases.map { ($0.id, target) })
        case .perCase(let assignments):
            let expectedIDs = Set(activeCases.map(\.id))
            let suppliedIDs = Set(assignments.keys)
            let missingCount = expectedIDs.subtracting(suppliedIDs).count
            let extraCount = suppliedIDs.subtracting(expectedIDs).count
            guard missingCount == 0, extraCount == 0 else {
                throw DoctorCaseReassignmentError.incompletePerCaseAssignments(
                    missingCount: missingCount,
                    extraCount: extraCount
                )
            }
            rawTargets = assignments
        }

        var resolved: [UUID: DoctorCaseReassignmentTarget] = [:]
        for row in activeCases {
            guard let target = rawTargets[row.id] else {
                throw DoctorCaseReassignmentError.incompletePerCaseAssignments(missingCount: 1, extraCount: 0)
            }
            let trimmedTarget = target.doctorName.trimmingCharacters(in: .whitespacesAndNewlines)
            let targetKey = DoctorDailyReportService.doctorIdentityKey(trimmedTarget)
            guard !targetKey.isEmpty else {
                throw DoctorCaseReassignmentError.targetDoctorRequired
            }
            guard targetKey != sourceKey else {
                throw DoctorCaseReassignmentError.targetMatchesSource(sourceDoctorName)
            }
            resolved[row.id] = DoctorCaseReassignmentTarget(
                doctorName: trimmedTarget,
                createContactIfNeeded: target.createContactIfNeeded
            )
        }
        return resolved
    }

    private static func refreshedCaseKey(for row: CDLCaseLog) -> String {
        let ymd = CDLCaseLog.isoDayFormatter.string(from: row.date)
        return "\(ymd) | \(row.patientId) | \(row.provider) | \(row.caseType)".lowercased()
    }

    private static func reportDeliveryWarnings(
        targetNameByKey: [String: String],
        contactsByDoctorKey: [String: [DoctorContact]]
    ) -> (missingEmail: [String], paused: [String]) {
        var missingEmail: [String] = []
        var paused: [String] = []

        for key in targetNameByKey.keys.sorted() {
            guard let targetName = targetNameByKey[key] else { continue }
            let matchingContacts = contactsByDoctorKey[key] ?? []
            let contactsWithEmail = matchingContacts.filter {
                !DoctorDailyReportService.parseEmailList($0.emailTo).isEmpty
            }
            if contactsWithEmail.isEmpty {
                missingEmail.append(targetName)
            } else if !contactsWithEmail.contains(where: \.sendDailyReport) {
                paused.append(targetName)
            }
        }

        return (missingEmail.sorted(), paused.sorted())
    }
}
