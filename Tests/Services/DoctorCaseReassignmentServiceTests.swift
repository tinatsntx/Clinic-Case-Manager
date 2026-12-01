import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class DoctorCaseReassignmentServiceTests: XCTestCase {
    func testTargetOptionsExcludeInactiveContactsProvidersAndCustomNames() {
        let source = DoctorContact(name: "Dr Aster Quill", emailTo: "")
        let inactive = DoctorContact(name: "Dr Elara Wren", emailTo: "")
        let active = DoctorContact(name: "Dr Mira Bloom", emailTo: "")
        let contacts = [source, inactive, active]
        let sourceKey = DoctorActivityResolver.identityKey(source.name)
        let activity = DoctorActivityResolver(entries: [source, inactive].map {
            InactiveDoctorEntry(
                contactID: $0.id, identityKey: DoctorActivityResolver.identityKey($0.name),
                displayName: $0.name, markedInactiveAt: Date(timeIntervalSince1970: 1_000)
            )
        }, contacts: contacts)
        let options = DoctorCaseReassignmentService.targetOptions(
            sourceKey: sourceKey,
            contacts: contacts,
            providerNames: ["Wren", "Quill", "Dr Niko Frost"],
            customNames: ["Dr Elara Wren DDS", "E Wren", "Dr Tessa Marsh"],
            activity: activity
        )

        XCTAssertEqual(options.map(\.name), [active.name, "Dr Niko Frost", "Dr Tessa Marsh"])
        XCTAssertEqual(options.map(\.isCustom), [false, false, true])
    }

    func testInactiveSourceCanReassignButInactiveTargetIsRejectedBeforeSaving() throws {
        let suiteName = "DoctorCaseReassignmentServiceTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let activityStore = DoctorActivityStore(defaults: defaults)
        let container = try makeContainer()
        let context = ModelContext(container)
        let source = DoctorContact(name: "Dr Aster Quill", emailTo: "")
        let inactive = DoctorContact(name: "Dr Elara Wren", emailTo: "")
        let active = DoctorContact(name: "Dr Mira Bloom", emailTo: "")
        let contacts = [source, inactive, active]
        for doctor in contacts { context.insert(doctor) }
        let row = makeCase(
            id: UUID(), status: "at-CDL", provider: source.name, patientID: "FICTIONAL, F1234"
        )
        context.insert(row)
        try context.save()
        activityStore.setInactive(true, contact: source, contacts: contacts)
        activityStore.setInactive(true, contact: inactive, contacts: contacts)

        var syncedIDs: [UUID] = []
        var auditedIDs: [UUID] = []
        func reassign(to target: String) throws -> DoctorCaseReassignmentResult {
            try DoctorCaseReassignmentService.reassign(
                sourceDoctorName: source.name,
                plan: .allToOne(DoctorCaseReassignmentTarget(doctorName: target)),
                in: context,
                activityStore: activityStore,
                commitSyncBatch: { rows, commitLocalChanges in
                    syncedIDs.append(contentsOf: rows.map(\.id))
                    try commitLocalChanges()
                    return .recorded(rows.count)
                },
                auditLogger: { row, _, _ in auditedIDs.append(row.id) }
            )
        }

        XCTAssertThrowsError(try reassign(to: "Wren")) { error in
            XCTAssertEqual(error as? DoctorCaseReassignmentError, .inactiveTarget("Wren"))
        }
        XCTAssertEqual(row.provider, source.name)
        XCTAssertTrue(syncedIDs.isEmpty)
        XCTAssertTrue(auditedIDs.isEmpty)

        XCTAssertEqual(try reassign(to: active.name).reassignedCaseCount, 1)
        XCTAssertEqual(row.provider, active.name)
        XCTAssertEqual(syncedIDs, [row.id])
        XCTAssertEqual(auditedIDs, [row.id])
        XCTAssertTrue(activityStore.resolver(contacts: contacts).isInactive(source))
    }

    func testAllToOneReassignsOnlyActiveCasesAndLeavesLabWorkUntouched() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let now = Date(timeIntervalSince1970: 2_000_000)
        let originalUpdatedAt = Date(timeIntervalSince1970: 1_000_000)
        let openAtLab = makeCase(
            id: UUID(),
            status: "at-CDL",
            provider: "Dr Departing",
            patientID: "ALPHA, A0001",
            updatedAt: originalUpdatedAt
        )
        let openRework = makeCase(
            id: UUID(),
            status: "rework",
            provider: "Dr. Departing",
            patientID: "BETA, B0002",
            updatedAt: originalUpdatedAt
        )
        let completed = makeCase(
            id: UUID(),
            status: "completed",
            provider: "Dr Departing",
            patientID: "GAMMA, G0003",
            updatedAt: originalUpdatedAt
        )
        let unrelated = makeCase(
            id: UUID(),
            status: "at-CDL",
            provider: "Dr Other",
            patientID: "DELTA, D0004",
            updatedAt: originalUpdatedAt
        )
        let sourceContact = DoctorContact(
            name: "Dr Departing",
            emailTo: "departing@example.test",
            sendDailyReport: true
        )
        let targetContact = DoctorContact(
            name: "Dr Rodriguez",
            emailTo: "rodriguez@example.test",
            sendDailyReport: true
        )
        let activeLabRow = makeLabRow(doctorName: "Dr. Departing", status: .inProgress)
        let completedLabRow = makeLabRow(doctorName: "Dr Departing", status: .completed)

        [openAtLab, openRework, completed, unrelated].forEach { context.insert($0) }
        [sourceContact, targetContact].forEach { context.insert($0) }
        [activeLabRow, completedLabRow].forEach { context.insert($0) }
        try context.save()

        var syncIDs: [UUID] = []
        var auditMoves: [(id: UUID, oldDoctor: String, newDoctor: String)] = []
        let result = try DoctorCaseReassignmentService.reassign(
            sourceDoctorName: "Dr Departing",
            plan: .allToOne(DoctorCaseReassignmentTarget(doctorName: "Dr Rodriguez")),
            in: context,
            now: now,
            commitSyncBatch: { rows, commitLocalChanges in
                syncIDs.append(contentsOf: rows.map(\.id))
                try commitLocalChanges()
                return .recorded(rows.count)
            },
            auditLogger: { row, oldDoctor, newDoctor in
                auditMoves.append((row.id, oldDoctor, newDoctor))
            }
        )

        XCTAssertEqual(result.reassignedCaseCount, 2)
        XCTAssertEqual(result.completedCaseCount, 1)
        XCTAssertEqual(result.activeLabWorkCount, 1)
        XCTAssertEqual(result.syncRecordedCount, 2)
        XCTAssertTrue(result.createdDoctorContactNames.isEmpty)
        XCTAssertTrue(result.targetsMissingReportEmail.isEmpty)
        XCTAssertTrue(result.targetsWithReportsPaused.isEmpty)

        XCTAssertEqual(openAtLab.provider, "Dr Rodriguez")
        XCTAssertEqual(openRework.provider, "Dr Rodriguez")
        XCTAssertEqual(openAtLab.updatedAt, now)
        XCTAssertEqual(openRework.updatedAt, now)
        XCTAssertEqual(openAtLab.caseKey, expectedCaseKey(for: openAtLab))
        XCTAssertEqual(openRework.caseKey, expectedCaseKey(for: openRework))
        XCTAssertEqual(completed.provider, "Dr Departing")
        XCTAssertEqual(completed.updatedAt, originalUpdatedAt)
        XCTAssertEqual(unrelated.provider, "Dr Other")
        XCTAssertEqual(activeLabRow.doctorName, "Dr. Departing")
        XCTAssertEqual(completedLabRow.doctorName, "Dr Departing")
        XCTAssertTrue(sourceContact.sendDailyReport)

        XCTAssertEqual(Set(syncIDs), Set([openAtLab.id, openRework.id]))
        XCTAssertEqual(Set(auditMoves.map { $0.id }), Set([openAtLab.id, openRework.id]))
        XCTAssertEqual(Set(auditMoves.map { $0.newDoctor }), Set(["Dr Rodriguez"]))
        XCTAssertEqual(Set(auditMoves.map { $0.oldDoctor }), Set(["Dr Departing", "Dr. Departing"]))
    }

    func testPerCaseRequiresAndAppliesEveryTargetAndCreatesOnlyTrulyNewContact() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let first = makeCase(
            id: UUID(),
            status: "at-CDL",
            provider: "Dr Departing",
            patientID: "ALPHA, A0001"
        )
        let second = makeCase(
            id: UUID(),
            status: "intake",
            provider: "Dr Departing",
            patientID: "BETA, B0002"
        )
        let pausedTarget = DoctorContact(
            name: "Dr Existing",
            emailTo: "existing@example.test",
            sendDailyReport: false
        )
        context.insert(first)
        context.insert(second)
        context.insert(pausedTarget)
        try context.save()

        var recordedCount = 0
        let result = try DoctorCaseReassignmentService.reassign(
            sourceDoctorName: "Dr Departing",
            plan: .perCase([
                first.id: DoctorCaseReassignmentTarget(doctorName: "Dr Existing"),
                second.id: DoctorCaseReassignmentTarget(
                    doctorName: "Dr Incoming",
                    createContactIfNeeded: true
                )
            ]),
            in: context,
            now: Date(timeIntervalSince1970: 3_000_000),
            commitSyncBatch: { rows, commitLocalChanges in
                recordedCount += rows.count
                try commitLocalChanges()
                return .recorded(rows.count)
            },
            auditLogger: { _, _, _ in }
        )

        XCTAssertEqual(first.provider, "Dr Existing")
        XCTAssertEqual(second.provider, "Dr Incoming")
        XCTAssertEqual(result.reassignedCaseCount, 2)
        XCTAssertEqual(result.createdDoctorContactNames, ["Dr Incoming"])
        XCTAssertEqual(result.targetsMissingReportEmail, ["Dr Incoming"])
        XCTAssertEqual(result.targetsWithReportsPaused, ["Dr Existing"])
        XCTAssertEqual(result.syncRecordedCount, 2)

        let contacts = try context.fetch(FetchDescriptor<DoctorContact>())
        let newContacts = contacts.filter {
            DoctorDailyReportService.doctorIdentityKey($0.name)
                == DoctorDailyReportService.doctorIdentityKey("Dr Incoming")
        }
        XCTAssertEqual(newContacts.count, 1)
        XCTAssertEqual(newContacts.first?.emailTo, "")
        XCTAssertEqual(newContacts.first?.sendDailyReport, true)
    }

    func testIncompletePerCasePlanFailsBeforeMutationAuditOrSync() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let originalUpdatedAt = Date(timeIntervalSince1970: 1_000_000)
        let first = makeCase(
            id: UUID(),
            status: "at-CDL",
            provider: "Dr Departing",
            patientID: "ALPHA, A0001",
            updatedAt: originalUpdatedAt
        )
        let second = makeCase(
            id: UUID(),
            status: "rework",
            provider: "Dr Departing",
            patientID: "BETA, B0002",
            updatedAt: originalUpdatedAt
        )
        context.insert(first)
        context.insert(second)
        try context.save()

        var syncCount = 0
        var auditCount = 0
        XCTAssertThrowsError(
            try DoctorCaseReassignmentService.reassign(
                sourceDoctorName: "Dr Departing",
                plan: .perCase([
                    first.id: DoctorCaseReassignmentTarget(doctorName: "Dr Rodriguez")
                ]),
                in: context,
                commitSyncBatch: { rows, commitLocalChanges in
                    syncCount += 1
                    try commitLocalChanges()
                    return .recorded(rows.count)
                },
                auditLogger: { _, _, _ in auditCount += 1 }
            )
        ) { error in
            XCTAssertEqual(
                error as? DoctorCaseReassignmentError,
                .incompletePerCaseAssignments(missingCount: 1, extraCount: 0)
            )
        }

        XCTAssertEqual(first.provider, "Dr Departing")
        XCTAssertEqual(second.provider, "Dr Departing")
        XCTAssertEqual(first.updatedAt, originalUpdatedAt)
        XCTAssertEqual(second.updatedAt, originalUpdatedAt)
        XCTAssertEqual(syncCount, 0)
        XCTAssertEqual(auditCount, 0)
        XCTAssertTrue(try context.fetch(FetchDescriptor<DoctorContact>()).isEmpty)
    }

    func testCustomTargetMatchingExistingCaseProviderDoesNotCreateDuplicateContact() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let source = makeCase(
            id: UUID(),
            status: "at-CDL",
            provider: "Dr Departing",
            patientID: "ALPHA, A0001"
        )
        let knownProvider = makeCase(
            id: UUID(),
            status: "completed",
            provider: "Dr Known",
            patientID: "BETA, B0002"
        )
        context.insert(source)
        context.insert(knownProvider)
        try context.save()

        let result = try DoctorCaseReassignmentService.reassign(
            sourceDoctorName: "Dr Departing",
            plan: .allToOne(
                DoctorCaseReassignmentTarget(
                    doctorName: "Dr. Known",
                    createContactIfNeeded: true
                )
            ),
            in: context,
            commitSyncBatch: { rows, commitLocalChanges in
                try commitLocalChanges()
                return .recorded(rows.count)
            },
            auditLogger: { _, _, _ in }
        )

        XCTAssertEqual(source.provider, "Dr. Known")
        XCTAssertTrue(result.createdDoctorContactNames.isEmpty)
        XCTAssertEqual(result.targetsMissingReportEmail, ["Dr. Known"])
        XCTAssertTrue(try context.fetch(FetchDescriptor<DoctorContact>()).isEmpty)
    }

    func testTargetMatchingDepartingDoctorIsRejectedBeforeMutationAuditOrSync() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let originalUpdatedAt = Date(timeIntervalSince1970: 1_000_000)
        let row = makeCase(
            id: UUID(),
            status: "at-CDL",
            provider: "Dr Departing",
            patientID: "ALPHA, A0001",
            updatedAt: originalUpdatedAt
        )
        context.insert(row)
        try context.save()

        var syncCount = 0
        var auditCount = 0
        XCTAssertThrowsError(
            try DoctorCaseReassignmentService.reassign(
                sourceDoctorName: "Dr Departing",
                plan: .allToOne(
                    DoctorCaseReassignmentTarget(doctorName: "Dr. Departing, DDS")
                ),
                in: context,
                commitSyncBatch: { rows, commitLocalChanges in
                    syncCount += 1
                    try commitLocalChanges()
                    return .recorded(rows.count)
                },
                auditLogger: { _, _, _ in auditCount += 1 }
            )
        ) { error in
            XCTAssertEqual(
                error as? DoctorCaseReassignmentError,
                .targetMatchesSource("Dr Departing")
            )
        }

        XCTAssertEqual(row.provider, "Dr Departing")
        XCTAssertEqual(row.updatedAt, originalUpdatedAt)
        XCTAssertEqual(syncCount, 0)
        XCTAssertEqual(auditCount, 0)
    }

    func testSyncQueueFailureRollsBackEveryCaseAndNewContactBeforeAudit() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let originalUpdatedAt = Date(timeIntervalSince1970: 1_000_000)
        let first = makeCase(
            id: UUID(),
            status: "at-CDL",
            provider: "Dr Departing",
            patientID: "ALPHA, A0001",
            updatedAt: originalUpdatedAt
        )
        let second = makeCase(
            id: UUID(),
            status: "rework",
            provider: "Dr Departing",
            patientID: "BETA, B0002",
            updatedAt: originalUpdatedAt
        )
        context.insert(first)
        context.insert(second)
        try context.save()
        let firstOriginalCaseKey = first.caseKey
        let secondOriginalCaseKey = second.caseKey

        var syncCount = 0
        var auditCount = 0
        XCTAssertThrowsError(
            try DoctorCaseReassignmentService.reassign(
                sourceDoctorName: "Dr Departing",
                plan: .allToOne(
                    DoctorCaseReassignmentTarget(
                        doctorName: "Dr Incoming",
                        createContactIfNeeded: true
                    )
                ),
                in: context,
                now: Date(timeIntervalSince1970: 3_000_000),
                commitSyncBatch: { _, _ in
                    syncCount += 1
                    return .skippedMissingScope
                },
                auditLogger: { _, _, _ in auditCount += 1 }
            )
        ) { error in
            XCTAssertEqual(
                error as? DoctorCaseReassignmentError,
                .syncQueueUnavailable(blockedCount: 2)
            )
        }

        XCTAssertEqual(first.provider, "Dr Departing")
        XCTAssertEqual(second.provider, "Dr Departing")
        XCTAssertEqual(first.updatedAt, originalUpdatedAt)
        XCTAssertEqual(second.updatedAt, originalUpdatedAt)
        XCTAssertEqual(first.caseKey, firstOriginalCaseKey)
        XCTAssertEqual(second.caseKey, secondOriginalCaseKey)
        XCTAssertEqual(syncCount, 1)
        XCTAssertEqual(auditCount, 0)
        XCTAssertTrue(try context.fetch(FetchDescriptor<DoctorContact>()).isEmpty)
    }

    func testUnsyncableCaseRollsBackWithValidationError() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let originalUpdatedAt = Date(timeIntervalSince1970: 1_000_000)
        let row = makeCase(
            id: UUID(),
            status: "at-CDL",
            provider: "Dr Departing",
            patientID: "ALPHA, A0001",
            updatedAt: originalUpdatedAt
        )
        context.insert(row)
        try context.save()
        let originalCaseKey = row.caseKey

        XCTAssertThrowsError(
            try DoctorCaseReassignmentService.reassign(
                sourceDoctorName: "Dr Departing",
                plan: .allToOne(DoctorCaseReassignmentTarget(doctorName: "Dr Rodriguez")),
                in: context,
                commitSyncBatch: { _, _ in .skippedUnsyncable(1) },
                auditLogger: { _, _, _ in XCTFail("Audit must not run for a rejected transition") }
            )
        ) { error in
            XCTAssertEqual(error as? DoctorCaseReassignmentError, .casesNotSyncable(count: 1))
        }

        XCTAssertEqual(row.provider, "Dr Departing")
        XCTAssertEqual(row.updatedAt, originalUpdatedAt)
        XCTAssertEqual(row.caseKey, originalCaseKey)
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(
            for: CDLCaseLog.self,
            DoctorContact.self,
            LabWorkLog.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }

    private func makeCase(
        id: UUID,
        status: String,
        provider: String,
        patientID: String,
        updatedAt: Date = Date(timeIntervalSince1970: 1_000_000)
    ) -> CDLCaseLog {
        CDLCaseLog(
            id: id,
            date: Date(timeIntervalSince1970: 100_000),
            direction: "Outgoing",
            status: status,
            provider: provider,
            patientId: patientID,
            caseType: "Crown",
            updatedAt: updatedAt
        )
    }

    private func makeLabRow(doctorName: String, status: LabWorkStatus) -> LabWorkLog {
        LabWorkLog(
            doctorName: doctorName,
            patientDisplayKey: "SYNTHETIC, S0001",
            taskTypeKeys: [LabWorkTaskType.other.rawValue],
            statusKey: status.rawValue
        )
    }

    private func expectedCaseKey(for row: CDLCaseLog) -> String {
        let ymd = CDLCaseLog.isoDayFormatter.string(from: row.date)
        return "\(ymd) | \(row.patientId) | \(row.provider) | \(row.caseType)".lowercased()
    }
}
