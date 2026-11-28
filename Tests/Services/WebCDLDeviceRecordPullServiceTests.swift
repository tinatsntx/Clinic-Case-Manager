import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLDeviceRecordPullServiceTests: XCTestCase {
    private let patientID = UUID(uuidString: "00000000-0000-4000-8000-000000000001")!
    private let taskID = UUID(uuidString: "00000000-0000-4000-8000-000000000002")!
    private let assetID = UUID(uuidString: "00000000-0000-4000-8000-000000000003")!
    private let time = "2026-01-01T00:00:00Z"

    func testPullUsesRealProjectionsAndEstablishesBasesWithoutPushes() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let http = try await fixture.refresh([
            list("patients", [patient(version: 4)]),
            list("taskItems", [task(version: 6, status: .inProgress, dueDate: time)]),
            list("operationalAssets", [asset(version: 9, name: "Synthetic scanner")])
        ])

        XCTAssertEqual(http.requests.map { $0.url?.path }, [
            "/v1/sync/patients", "/v1/sync/task-items", "/v1/sync/operational-assets"
        ])
        XCTAssertTrue(http.requests.allSatisfy { $0.httpMethod == "GET" && $0.url?.query == nil })
        let patient = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<Patient>()).first)
        XCTAssertEqual(patient.displayLabel, "SYNTHETIC S 0101")
        XCTAssertEqual(patient.last4, "0101")
        XCTAssertEqual(patient.riskLevel, .high)
        XCTAssertEqual(patient.firstName, "")
        XCTAssertEqual(patient.lastName, "")
        XCTAssertNil(patient.email)
        XCTAssertNil(patient.phone)
        XCTAssertNil(patient.insurance)
        XCTAssertEqual(patient.dateOfBirth, Date(timeIntervalSince1970: 0))

        let task = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<TaskItem>()).first)
        XCTAssertEqual(task.title, "Clinic task")
        XCTAssertEqual(task.patientID, patientID)
        XCTAssertEqual(task.dueDate, WebCDLSyncCoding.parseDate(time))
        XCTAssertEqual(task.taskStatus, .inProgress)

        let asset = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<OperationalAsset>()).first)
        XCTAssertEqual(asset.name, "Synthetic scanner")
        XCTAssertEqual(asset.installedAt, WebCDLSyncCoding.parseDate(time))
        XCTAssertNil(asset.notes)
        XCTAssertNil(asset.internalOwner)

        let state = try fixture.store.deviceRecordStore.load()
        XCTAssertEqual(state[.patient, patientID.uuidString]?.acceptedBaseline?.syncVersion, 4)
        XCTAssertEqual(state[.taskItem, taskID.uuidString]?.acceptedBaseline?.syncVersion, 6)
        XCTAssertEqual(state[.operationalAsset, assetID.uuidString]?.acceptedBaseline?.syncVersion, 9)
        XCTAssertTrue(WebCDLDeviceRecordPushService.buildPatientBatches(patients: [patient], sourceDeviceId: "test", state: state).isEmpty)
        XCTAssertTrue(WebCDLDeviceRecordPushService.buildTaskItemBatches(taskItems: [task], sourceDeviceId: "test", state: state).isEmpty)
        XCTAssertTrue(WebCDLDeviceRecordPushService.buildOperationalAssetBatches(assets: [asset], sourceDeviceId: "test", state: state).isEmpty)
    }

    func testFallbackDoesNotCreateLocalRecordOrBaseEvenWhenItsIDMatchesALocalPatient() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = Patient(id: patientID, firstName: "A", lastName: "Fixture", last4: "0202")
        fixture.context.insert(local)
        let otherFallback = UUID(uuidString: "00000000-0000-4000-8000-000000000004")!
        try await fixture.refresh([
            list("patients", [patient(version: 0), patient(version: 0, id: otherFallback)]),
            (404, "{}"), (404, "{}")
        ])

        XCTAssertEqual(try fixture.context.fetch(FetchDescriptor<Patient>()).map(\.id), [patientID])
        XCTAssertEqual(local.last4, "0202")
        XCTAssertNil(local.clinicDisplayKey)
        XCTAssertTrue(try fixture.store.deviceRecordStore.load().entries(for: .patient).isEmpty)
    }

    func testCleanLocalCopiesTakeClinicChangesAndKeepDeviceOnlyFields() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        try await fixture.refresh([
            list("patients", [patient(version: 1)]),
            list("taskItems", [task(version: 1, status: .pending)]),
            list("operationalAssets", [asset(version: 1, name: "Synthetic scanner")])
        ])
        let localPatient = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<Patient>()).first)
        let localTask = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<TaskItem>()).first)
        let localAsset = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<OperationalAsset>()).first)
        localPatient.email = "local@example.test"
        localTask.title = "Local synthetic title"
        localAsset.notes = "Local synthetic note"
        try fixture.context.save()

        try await fixture.refresh([
            list("patients", [patient(version: 2, risk: "low", displayKey: "FIXTURE F 0101")]),
            list("taskItems", [task(version: 2, status: .completed)]),
            list("operationalAssets", [asset(version: 2, name: "Synthetic camera")])
        ])

        XCTAssertEqual(localPatient.riskLevel, .low)
        XCTAssertEqual(localPatient.displayLabel, "FIXTURE F 0101")
        XCTAssertEqual(localPatient.firstName, "")
        XCTAssertEqual(localPatient.email, "local@example.test")
        XCTAssertEqual(localTask.taskStatus, .completed)
        XCTAssertEqual(localTask.title, "Local synthetic title")
        XCTAssertEqual(localAsset.name, "Synthetic camera")
        XCTAssertEqual(localAsset.notes, "Local synthetic note")
    }

    func testPhoneIdentityEditsReplacePulledKeyAndMatchingPullRestoresIt() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = Patient(id: patientID, firstName: "S", lastName: "Synthetic", last4: "0101", risk: .high)
        fixture.context.insert(local)
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let edits: [(String, String, (Patient) -> Void)] = [
            ("FIXTURE S 0101", "0101", { $0.updateDisplayIdentity(lastName: "Fixture") }),
            ("FIXTURE R 0101", "0101", { $0.updateDisplayIdentity(firstName: "R") }),
            ("FIXTURE R 0202", "0202", { $0.updateDisplayIdentity(last4: "0202") })
        ]
        try await fixture.refresh([list("patients", [patient(version: 1)]), (404, "{}"), (404, "{}")])
        XCTAssertEqual(local.clinicDisplayKey, "SYNTHETIC S 0101")
        XCTAssertEqual(local.displayLabel, "SYNTHETIC S 0101")

        for (index, (label, last4, edit)) in edits.enumerated() {
            edit(local)
            XCTAssertNil(local.clinicDisplayKey)
            XCTAssertEqual(local.displayLabel, label)
            let projected = WebCDLDeviceRecordPushService.projection(of: local, formatter: formatter)
            XCTAssertEqual(projected.displayKey, label)
            XCTAssertEqual(projected.last4, last4)

            let reply = try list("patients", [patient(version: index + 2, displayKey: label, last4: last4)])
            try await fixture.refresh([reply, (404, "{}"), (404, "{}")])
            XCTAssertEqual(local.clinicDisplayKey, label)
        }
    }

    func testTrackedHardDeletesAreHeldAndNeverSeenRowsStillInsert() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let unrelatedTaskID = UUID()
        let original = [
            try list("patients", [patient(version: 1)]),
            try list("taskItems", [
                task(version: 2, status: .pending),
                task(version: 4, status: .pending, id: unrelatedTaskID, patientId: UUID())
            ]),
            try list("operationalAssets", [asset(version: 3, name: "Synthetic scanner")])
        ]
        try await fixture.refresh(original)
        let localPatient = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<Patient>()).first)
        let localAsset = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<OperationalAsset>()).first)
        let unrelatedTask = try XCTUnwrap(
            fixture.context.fetch(FetchDescriptor<TaskItem>()).first { $0.id == unrelatedTaskID }
        )
        try localPatient.deleteFromPhone(in: fixture.context, backendScope: fixture.store.deviceRecordBackendScope)
        fixture.context.delete(unrelatedTask)
        fixture.context.delete(localAsset)
        try fixture.context.save()

        let sidecar = fixture.store.deviceRecordStore
        var state = try sidecar.load()
        state[.taskItem, unrelatedTaskID.uuidString]?.serverSyncVersion = nil
        state[.operationalAsset, assetID.uuidString]?.acceptedBaseline = nil
        try sidecar.save(state)

        let newPatientID = UUID()
        let newTaskID = UUID()
        let newAssetID = UUID()
        let updated = [
            try list("patients", [patient(version: 5), patient(version: 1, id: newPatientID)]),
            try list("taskItems", [
                task(version: 6, status: .completed),
                task(version: 7, status: .completed, id: unrelatedTaskID),
                task(version: 1, status: .pending, id: newTaskID, patientId: newPatientID)
            ]),
            try list("operationalAssets", [
                asset(version: 8, name: "Synthetic scanner"),
                asset(version: 1, name: "Synthetic camera", id: newAssetID)
            ])
        ]
        try await fixture.refresh(updated)
        try await fixture.refresh(updated)

        XCTAssertEqual(try fixture.context.fetch(FetchDescriptor<Patient>()).map(\.id), [newPatientID])
        XCTAssertEqual(try fixture.context.fetch(FetchDescriptor<TaskItem>()).map(\.id), [newTaskID])
        XCTAssertEqual(try fixture.context.fetch(FetchDescriptor<OperationalAsset>()).map(\.id), [newAssetID])
        state = try sidecar.load()
        for (type, id, version) in [
            (WebCDLDeviceRecordType.patient, patientID, 1),
            (.taskItem, taskID, 2), (.operationalAsset, assetID, 3), (.taskItem, unrelatedTaskID, 4)
        ] {
            XCTAssertEqual(state[type, id.uuidString]?.localDeletionBaseSyncVersion, version)
            XCTAssertNil(state.pushBase(for: type, stableId: id.uuidString, fingerprint: "synthetic"))
        }
    }

    func testEditAgainstCurrentBaseAndKeepMineAfterClinicVersionChanges() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        let original = try list("taskItems", [task(version: 1, status: .pending)])
        try await fixture.refresh([(404, "{}"), original, (404, "{}")])
        let base = try fixture.store.deviceRecordStore.load()
        XCTAssertNil(base[.taskItem, taskID.uuidString]?.needsReview)
        XCTAssertEqual(pushBase(for: local, state: base), 1)

        let newer = try list("taskItems", [task(version: 2, status: .inProgress)])
        try await fixture.refresh([(404, "{}"), newer, (404, "{}")])
        let held = try fixture.store.deviceRecordStore.load()
        let reviewed = try XCTUnwrap(held[.taskItem, taskID.uuidString])
        XCTAssertEqual(reviewed.serverSyncVersion, 2)
        XCTAssertEqual(reviewed.needsReview?.clientBaseSyncVersion, 1)
        XCTAssertEqual(reviewed.needsReview?.conflictingFields, ["status"])
        XCTAssertEqual(local.taskStatus, .completed)
        XCTAssertNil(pushBase(for: local, state: held))

        let tooNew = try list("taskItems", [task(version: 3, status: .canceled)])
        let stale = try await resolve(.keepMine, reviewed: reviewed, reply: tooNew, in: fixture)
        XCTAssertFalse(stale)
        XCTAssertEqual(try fixture.store.deviceRecordStore.load(), held)

        let resolved = try await resolve(.keepMine, reviewed: reviewed, reply: newer, in: fixture)
        XCTAssertTrue(resolved)
        XCTAssertEqual(local.taskStatus, .completed)
        XCTAssertEqual(pushBase(for: local, state: try fixture.store.deviceRecordStore.load()), 2)
    }

    func testUseClinicCopyRequiresTheReviewedLocalAndServerProjections() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        local.title = "Local synthetic task title"
        let newer = try list("taskItems", [task(version: 2, status: .inProgress)])
        try await fixture.refresh([(404, "{}"), newer, (404, "{}")])
        let reviewed = try XCTUnwrap(fixture.store.deviceRecordStore.load()[.taskItem, taskID.uuidString])

        local.taskStatus = .canceled
        let staleLocal = try await resolve(.useClinicCopy, reviewed: reviewed, reply: newer, in: fixture)
        XCTAssertFalse(staleLocal)
        XCTAssertEqual(local.taskStatus, .canceled)
        local.taskStatus = .completed

        let changedAtSameVersion = try list("taskItems", [task(version: 2, status: .canceled)])
        let staleServer = try await resolve(.useClinicCopy, reviewed: reviewed, reply: changedAtSameVersion, in: fixture)
        XCTAssertFalse(staleServer)
        XCTAssertEqual(local.taskStatus, .completed)

        let resolved = try await resolve(.useClinicCopy, reviewed: reviewed, reply: newer, in: fixture)
        XCTAssertTrue(resolved)
        XCTAssertEqual(local.taskStatus, .inProgress)
        XCTAssertEqual(local.title, "Local synthetic task title")
        let state = try fixture.store.deviceRecordStore.load()
        XCTAssertNil(state[.taskItem, taskID.uuidString]?.needsReview)
        XCTAssertNil(pushBase(for: local, state: state))
    }

    func testInitialMismatchIsHeldAndMatchingPullSettlesBothHolds() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = TaskItem(id: taskID, patientID: patientID, title: "Local synthetic", status: .completed)
        fixture.context.insert(local)
        let different = try list("taskItems", [task(version: 1, status: .pending)])
        try await fixture.refresh([(404, "{}"), different, (404, "{}")])
        var state = try fixture.store.deviceRecordStore.load()
        var entry = try XCTUnwrap(state[.taskItem, taskID.uuidString])
        XCTAssertEqual(local.taskStatus, .completed)
        XCTAssertNotNil(entry.needsReview)
        XCTAssertNil(entry.acceptedBaseline)
        entry.needsFullPull = .unconfirmedBatch
        state[.taskItem, taskID.uuidString] = entry
        try fixture.store.deviceRecordStore.save(state)

        let matches = try list("taskItems", [task(version: 2, status: .completed)])
        try await fixture.refresh([(404, "{}"), matches, (404, "{}")])
        let settled = try fixture.store.deviceRecordStore.load()
        XCTAssertNil(settled[.taskItem, taskID.uuidString]?.needsReview)
        XCTAssertNil(settled[.taskItem, taskID.uuidString]?.needsFullPull)
        XCTAssertEqual(settled[.taskItem, taskID.uuidString]?.acceptedBaseline?.syncVersion, 2)
        XCTAssertNil(pushBase(for: local, state: settled))
    }

    func testLostReplyDoesNotDiscardTaskReopenedToTheAcceptedBaseline() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        local.updatedAt = local.updatedAt.addingTimeInterval(1.0001)
        try fixture.context.save()
        let submittedAt = local.updatedAt
        let submitted = try await loseTaskPushReply(in: fixture)
        XCTAssertEqual(submitted.submission?.updatedAt, submittedAt)
        XCTAssertEqual(submitted.needsFullPull, .unconfirmedBatch)
        XCTAssertNotEqual(submitted.submission?.fingerprint, submitted.acceptedBaseline?.fingerprint)

        local.taskStatus = .pending
        local.updatedAt = submittedAt.addingTimeInterval(0.0001)
        try fixture.context.save()
        let clinic = try list("taskItems", [task(version: 2, status: .completed)])

        for _ in 0..<2 {
            try await fixture.refresh([(404, "{}"), clinic, (404, "{}")])
            let state = try fixture.store.deviceRecordStore.load()
            XCTAssertEqual(local.taskStatus, .pending)
            XCTAssertEqual(state[.taskItem, taskID.uuidString]?.needsReview?.conflictingFields, ["status"])
            XCTAssertEqual(state[.taskItem, taskID.uuidString]?.serverSyncVersion, 2)
            XCTAssertNil(pushBase(for: local, state: state))
        }
    }

    func testLostReplyHoldsBeforeTaskReopensToOldBaseline() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        local.updatedAt = local.updatedAt.addingTimeInterval(1)
        try fixture.context.save()
        let submitted = try await loseTaskPushReply(in: fixture)
        let clinic = try list("taskItems", [task(version: 3, status: .canceled)])

        try await fixture.refresh([(404, "{}"), clinic, (404, "{}")])
        let store = fixture.store.deviceRecordStore
        let firstHold = try XCTUnwrap(store.load()[.taskItem, taskID.uuidString])
        XCTAssertTrue(firstHold.preserveLocalEdit == true)
        XCTAssertNil(firstHold.submission)
        XCTAssertEqual(firstHold.acceptedBaseline, submitted.acceptedBaseline)

        local.taskStatus = .pending
        local.updatedAt = local.updatedAt.addingTimeInterval(1)
        try fixture.context.save()
        try await fixture.refresh([(404, "{}"), clinic, (404, "{}")])

        XCTAssertEqual(local.taskStatus, .pending)
        let held = try store.load()
        XCTAssertEqual(held[.taskItem, taskID.uuidString]?.needsReview?.conflictingFields, ["status"])
        XCTAssertEqual(held[.taskItem, taskID.uuidString]?.serverSyncVersion, 3)
        XCTAssertNil(pushBase(for: local, state: held))
    }

    func testProtectedPatientsTasksAndAssetsSettleOnlyAfterMatchingReviewedRevision() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let initial = try [
            list("patients", [patient(version: 1)]),
            list("taskItems", [task(version: 1, status: .pending)]),
            list("operationalAssets", [asset(version: 1, name: "Clinic scanner")])
        ]
        try await fixture.refresh(initial)
        let localPatient = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<Patient>()).first)
        let localTask = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<TaskItem>()).first)
        let localAsset = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<OperationalAsset>()).first)
        let ids: [(WebCDLDeviceRecordType, UUID)] = [(.patient, patientID), (.taskItem, taskID), (.operationalAsset, assetID)]
        let store = fixture.store.deviceRecordStore
        var state = try store.load()
        for (type, id) in ids { state[type, id.uuidString]?.needsFullPull = .unconfirmedBatch }
        try store.save(state)
        localPatient.riskLevel = .low
        localTask.taskStatus = .completed
        localAsset.name = "Phone scanner"
        try fixture.context.save()

        try await fixture.refresh(initial)
        for (type, id) in ids {
            XCTAssertTrue(try store.load()[type, id.uuidString]?.preserveLocalEdit == true)
        }
        // A timestamp-only edit, including a backward clock step, invalidates the held revision.
        localTask.updatedAt = localTask.updatedAt.addingTimeInterval(-5)
        try fixture.context.save()
        let matching = try [
            list("patients", [patient(version: 2, risk: "low")]),
            list("taskItems", [task(version: 2, status: .completed)]),
            list("operationalAssets", [asset(version: 2, name: "Phone scanner")])
        ]
        try await fixture.refresh(matching)
        let afterFirstMatch = try store.load()
        XCTAssertNotNil(afterFirstMatch[.taskItem, taskID.uuidString]?.needsReview)
        XCTAssertNil(afterFirstMatch[.patient, patientID.uuidString]?.needsReview)
        XCTAssertNil(afterFirstMatch[.operationalAsset, assetID.uuidString]?.needsReview)
        let localTaskEdit = localTask.updatedAt
        try await fixture.refresh(matching)
        for (type, id) in ids {
            let entry = try XCTUnwrap(store.load()[type, id.uuidString])
            XCTAssertNil(entry.preserveLocalEdit)
            XCTAssertNil(entry.needsReview)
            XCTAssertNil(entry.reviewedLocalUpdatedAt)
            XCTAssertEqual(entry.acceptedBaseline?.syncVersion, 2)
        }
        XCTAssertEqual(localTask.updatedAt, localTaskEdit)
    }

    func testRestoreClearsSubmissionAndSettlesMatchingTask() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        local.updatedAt = local.updatedAt.addingTimeInterval(1)
        try fixture.context.save()
        var submitted = try await loseTaskPushReply(in: fixture)
        submitted.preserveLocalEdit = true
        var state = try fixture.store.deviceRecordStore.load()
        state[.taskItem, taskID.uuidString] = submitted
        try fixture.store.deviceRecordStore.save(state)

        local.taskStatus = .pending
        local.updatedAt = local.updatedAt.addingTimeInterval(-15)
        try fixture.context.save()
        try fixture.store.invalidateRestoredDeviceRecordBaselines(restoredIDs: [.taskItem: [taskID]])
        let invalidated = try XCTUnwrap(fixture.store.deviceRecordStore.load()[.taskItem, taskID.uuidString])
        XCTAssertNil(invalidated.submission)
        XCTAssertNil(invalidated.preserveLocalEdit)
        XCTAssertTrue(invalidated.wasRestored == true)

        let clinic = try list("taskItems", [task(version: 1, status: .pending)])
        try await fixture.refresh([(404, "{}"), clinic, (404, "{}")])
        let settled = try XCTUnwrap(fixture.store.deviceRecordStore.load()[.taskItem, taskID.uuidString])
        XCTAssertNil(settled.needsReview)
        XCTAssertNil(settled.wasRestored)
        XCTAssertEqual(settled.acceptedBaseline?.syncVersion, 1)
    }

    func testAssetEditorPreservesClinicRenameAndHoldsOverlappingNameEdit() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let before = try list("operationalAssets", [asset(version: 1, name: "First scanner name")])
        try await fixture.refresh([(404, "{}"), (404, "{}"), before])
        let local = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<OperationalAsset>()).first)
        let opened = OperationalAssetEditorDraft(local)
        var draft = opened
        draft.location = "Room 2"
        let after = try list("operationalAssets", [asset(version: 2, name: "Clinic scanner name")])
        // Same server timestamp as v1. The projection fingerprint still changed.
        try await fixture.refresh([(404, "{}"), (404, "{}"), after])

        XCTAssertEqual(draft.apply(to: local, opened: opened), [])
        XCTAssertEqual(local.name, "Clinic scanner name")
        XCTAssertEqual(local.location, "Room 2")

        draft.name = "Phone scanner name"
        let conflicts = draft.apply(to: local, opened: opened)
        let store = fixture.store.deviceRecordStore
        try DeviceRecordEditorMerge.recordReview(conflicts, for: local, type: .operationalAsset, in: store)
        try fixture.context.save()
        XCTAssertEqual(local.name, "Phone scanner name")
        XCTAssertEqual(conflicts, ["name"])
        XCTAssertEqual(try store.load()[.operationalAsset, assetID.uuidString]?.needsReview?.conflictingFields, ["name"])
        try await fixture.refresh([(404, "{}"), (404, "{}"), after])
        let held = try store.load()
        XCTAssertEqual(local.name, "Phone scanner name")
        XCTAssertEqual(held[.operationalAsset, assetID.uuidString]?.editorConflictFields, ["name"])
        XCTAssertNil(held.pushBase(for: .operationalAsset, stableId: assetID.uuidString, fingerprint: "changed"))
    }

    func testPhoneOnlyAssetEditorOverlapKeepsBaseZeroAfterEmptyPull() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = OperationalAsset(id: assetID, name: "Synthetic Scanner", category: .other)
        fixture.context.insert(local)
        try fixture.context.save()
        let store = fixture.store.deviceRecordStore
        var state = WebCDLDeviceRecordSyncState()
        state[.operationalAsset, assetID.uuidString] = .init(serverSyncVersion: 0)
        try store.save(state)

        let opened = OperationalAssetEditorDraft(local)
        var draft = opened
        draft.name = "Synthetic Phone Edit"
        local.name = "Synthetic Concurrent Edit"
        let conflicts = draft.apply(to: local, opened: opened)
        XCTAssertEqual(conflicts, ["name"])
        try DeviceRecordEditorMerge.recordReview(conflicts, for: local, type: .operationalAsset, in: store)
        try fixture.context.save()

        let http = try await fixture.refresh([(404, "{}"), (404, "{}"), list("operationalAssets", [])])

        XCTAssertEqual(http.requests.compactMap { $0.url?.path }, [
            "/v1/sync/patients", "/v1/sync/task-items", "/v1/sync/operational-assets"
        ])
        let after = try store.load()
        XCTAssertEqual(local.name, "Synthetic Phone Edit")
        XCTAssertNil(after[.operationalAsset, assetID.uuidString]?.needsReview)
        XCTAssertNil(after[.operationalAsset, assetID.uuidString]?.editorConflictFields)
        XCTAssertEqual(after.pushBase(for: .operationalAsset, stableId: assetID.uuidString, fingerprint: "synthetic"), 0)
    }

    func testPatientEditorMergesD7FieldsAndHoldsOverlappingRisk() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let before = try list("patients", [patient(version: 1, risk: "low")])
        try await fixture.refresh([before, (404, "{}"), (404, "{}")])
        let local = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<Patient>()).first)
        let opened = PatientEditorDraft(local)
        var draft = opened
        draft.firstName = "T"
        draft.risk = .medium
        let after = try list("patients", [patient(version: 2, risk: "high", displayKey: "UPDATED S 0202", last4: "0202")])
        try await fixture.refresh([after, (404, "{}"), (404, "{}")])

        let conflicts = try XCTUnwrap(draft.apply(to: local, opened: opened))
        XCTAssertEqual(local.displayLabel, "UPDATED T 0202")
        XCTAssertEqual(local.riskLevel, .medium)
        XCTAssertEqual(conflicts, ["riskLevel"])
        let store = fixture.store.deviceRecordStore
        try DeviceRecordEditorMerge.recordReview(conflicts, for: local, type: .patient, in: store)
        let held = try store.load()
        XCTAssertEqual(held[.patient, patientID.uuidString]?.needsReview?.conflictingFields, ["riskLevel"])
        XCTAssertNil(held.pushBase(for: .patient, stableId: patientID.uuidString, fingerprint: "changed"))
    }

    func testPatientEditorProtectsNewerOpaqueDisplayKeyUntilIdentityIsComplete() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let before = try list("patients", [patient(version: 1)])
        try await fixture.refresh([before, (404, "{}"), (404, "{}")])
        let local = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<Patient>()).first)
        let opened = PatientEditorDraft(local)
        var draft = opened
        draft.last4 = "0303"
        let after = try list("patients", [patient(version: 2, displayKey: "Imported identity label")])
        try await fixture.refresh([after, (404, "{}"), (404, "{}")])

        XCTAssertNil(draft.apply(to: local, opened: opened))
        XCTAssertEqual(local.displayLabel, "Imported identity label")
        XCTAssertEqual(local.last4, "0101")
        draft.firstName = "T"
        draft.lastName = "SYNTHETICEDIT"
        XCTAssertEqual(draft.apply(to: local, opened: opened), ["displayKey"])
        XCTAssertEqual(local.displayLabel, "SYNTHETICEDIT T 0303")
    }

    func testPatientEditorSavesLast4ForOpaqueClinicKeyWithExistingNames() throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let patient = Patient(id: patientID, firstName: "S", lastName: "SYNTHETIC", last4: "0101")
        patient.clinicDisplayKey = "Imported identity label"
        fixture.context.insert(patient)
        try fixture.context.save()
        let opened = PatientEditorDraft(patient)
        var draft = opened
        draft.last4 = "0303"

        let saved = try patient.saveEdits(save: { try fixture.context.save() }) {
            draft.apply(to: patient, opened: opened) != nil
        }

        XCTAssertTrue(saved)
        let context = ModelContext(fixture.container)
        let persisted = try XCTUnwrap(context.fetch(FetchDescriptor<Patient>()).first)
        XCTAssertNil(persisted.clinicDisplayKey)
        XCTAssertEqual(persisted.displayLabel, "SYNTHETIC S 0303")
    }

    func testPatientEditorScrubsLegacyFieldsWithoutChangingProjection() throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let patient = Patient(
            id: patientID, firstName: "S", lastName: "SYNTHETIC", last4: "0101",
            dateOfBirth: Date(timeIntervalSince1970: 1_000), phone: "555-0101",
            email: "synthetic@example.test", insurance: "Synthetic policy"
        )
        fixture.context.insert(patient)
        try fixture.context.save()
        let opened = PatientEditorDraft(patient)
        let fingerprint = try XCTUnwrap(opened.revision.fingerprint)

        let saved = try patient.saveEdits(save: { try fixture.context.save() }) {
            opened.apply(to: patient, opened: opened) != nil
        }

        XCTAssertTrue(saved)
        let context = ModelContext(fixture.container)
        let persisted = try XCTUnwrap(context.fetch(FetchDescriptor<Patient>()).first)
        XCTAssertNil(persisted.phone)
        XCTAssertNil(persisted.email)
        XCTAssertNil(persisted.insurance)
        XCTAssertEqual(persisted.dateOfBirth, Date(timeIntervalSince1970: 0))
        XCTAssertEqual(PatientEditorDraft(persisted).revision.fingerprint, fingerprint)
        XCTAssertEqual(persisted.updatedAt, opened.revision.updatedAt)
    }

    func testLostReplyAdoptsSubmittedClinicVersionWithoutALaterEdit() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        local.updatedAt = local.updatedAt.addingTimeInterval(1.0001)
        try fixture.context.save()
        let submitted = try await loseTaskPushReply(in: fixture)

        let clinic = try list("taskItems", [task(version: 2, status: .completed)])
        try await fixture.refresh([(404, "{}"), clinic, (404, "{}")])
        let state = try fixture.store.deviceRecordStore.load()
        let settled = try XCTUnwrap(state[.taskItem, taskID.uuidString])
        XCTAssertEqual(local.taskStatus, .completed)
        XCTAssertEqual(settled.acceptedBaseline?.syncVersion, 2)
        XCTAssertEqual(settled.acceptedBaseline?.fingerprint, submitted.submission?.fingerprint)
        XCTAssertNil(settled.needsReview)
        XCTAssertNil(settled.needsFullPull)
        XCTAssertNil(settled.submission)
        XCTAssertNil(pushBase(for: local, state: state))
    }

    func testLostKeepMineReplyPreservesEditBackToReviewedClinicValue() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        local.updatedAt = local.updatedAt.addingTimeInterval(1)
        try fixture.context.save()
        let clinic = try list("taskItems", [task(version: 2, status: .inProgress)])
        try await fixture.refresh([(404, "{}"), clinic, (404, "{}")])
        let sidecar = fixture.store.deviceRecordStore
        let reviewed = try XCTUnwrap(sidecar.load()[.taskItem, taskID.uuidString])
        let kept = try await resolve(.keepMine, reviewed: reviewed, reply: clinic, in: fixture)
        XCTAssertTrue(kept)
        let submitted = try await loseTaskPushReply(in: fixture)
        XCTAssertEqual(submitted.acceptedBaseline?.syncVersion, 2)

        local.taskStatus = .inProgress
        local.updatedAt = local.updatedAt.addingTimeInterval(1)
        try fixture.context.save()
        let resubmitted = try list("taskItems", [task(version: 3, status: .completed)])
        try await fixture.refresh([(404, "{}"), resubmitted, (404, "{}")])

        XCTAssertEqual(local.taskStatus, .inProgress)
        XCTAssertEqual(try sidecar.load()[.taskItem, taskID.uuidString]?.needsReview?.conflictingFields, ["status"])
    }

    func testEditReturningToBaselineWhilePullIsInFlightSurvivesBackwardClock() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        local.updatedAt = local.updatedAt.addingTimeInterval(1)
        try fixture.context.save()
        let clinic = try list("taskItems", [task(version: 2, status: .inProgress)])
        let http = ClearOnRequestHTTPClient(body: clinic.1, targetPath: "/v1/sync/task-items") {
            local.taskStatus = .pending
            local.updatedAt = local.updatedAt.addingTimeInterval(-1)
        }
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
        await WebCDLDeviceRecordPullService.refresh(
            client: client, store: fixture.store, in: fixture.context, generation: fixture.store.clinicGeneration
        )

        XCTAssertEqual(local.taskStatus, .pending)
        let entry = try fixture.store.deviceRecordStore.load()[.taskItem, taskID.uuidString]
        XCTAssertEqual(entry?.needsReview?.conflictingFields, ["status"])
        XCTAssertEqual(http.requestCount, 3)
    }

    func testUseClinicCopyRejectsEditReturningToReviewedFingerprintWhileReading() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        local.updatedAt = local.updatedAt.addingTimeInterval(1)
        try fixture.context.save()
        let clinic = try list("taskItems", [task(version: 2, status: .inProgress)])
        try await fixture.refresh([(404, "{}"), clinic, (404, "{}")])
        let sidecar = fixture.store.deviceRecordStore
        let reviewed = try XCTUnwrap(sidecar.load()[.taskItem, taskID.uuidString])

        let http = ClearOnRequestHTTPClient(body: clinic.1) {
            local.taskStatus = .pending
            local.taskStatus = .completed
            local.updatedAt = local.updatedAt.addingTimeInterval(1)
        }
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
        let resolved = try await WebCDLDeviceRecordPullService.resolve(
            .useClinicCopy, stableId: taskID, reviewed: reviewed, fetch: client.fetchTaskItems,
            store: fixture.store, in: fixture.context
        )
        XCTAssertFalse(resolved)
        XCTAssertEqual(local.taskStatus, .completed)
        XCTAssertEqual(try sidecar.load()[.taskItem, taskID.uuidString], reviewed)
    }

    func testRevertingLocalEditLetsPullSettleReview() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed
        let newer = try list("taskItems", [task(version: 2, status: .inProgress)])
        try await fixture.refresh([(404, "{}"), newer, (404, "{}")])
        XCTAssertNotNil(try fixture.store.deviceRecordStore.load()[.taskItem, taskID.uuidString]?.needsReview)

        local.taskStatus = .pending
        try await fixture.refresh([(404, "{}"), newer, (404, "{}")])

        XCTAssertEqual(local.taskStatus, .inProgress)
        let state = try fixture.store.deviceRecordStore.load()
        XCTAssertNil(state[.taskItem, taskID.uuidString]?.needsReview)
        XCTAssertNil(pushBase(for: local, state: state))
    }

    func testSuccessfulEmptyListsEstablishBaseZeroForPhoneOnlyRecords() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        fixture.context.insert(Patient(id: patientID, firstName: "F", lastName: "Fixture", last4: "0101"))
        fixture.context.insert(TaskItem(id: taskID, title: "Local synthetic"))
        fixture.context.insert(OperationalAsset(id: assetID, name: "Local synthetic", category: .other))

        try await fixture.refresh([list("patients", []), list("taskItems", []), list("operationalAssets", [])])

        let state = try fixture.store.deviceRecordStore.load()
        for (type, id) in [(WebCDLDeviceRecordType.patient, patientID), (.taskItem, taskID), (.operationalAsset, assetID)] {
            let entry = try XCTUnwrap(state[type, id.uuidString])
            XCTAssertEqual(entry.serverSyncVersion, 0)
            XCTAssertNil(entry.acceptedBaseline)
            XCTAssertNil(entry.needsReview)
        }
    }

    func testFullPullAllowsBaseZeroOnlyForMissingRowsWithoutReview() async throws {
        let cases: [(WebCDLDeviceRecordSyncState.Entry.PullReason, Int?, Int?)] = [
            (.unknownBaseVersion, 1, 0), (.unconfirmedBatch, nil, nil),
            (.unconfirmedBatch, 0, nil), (.unconfirmedBatch, 1, nil)
        ]
        for (reason, priorVersion, expectedBase) in cases {
            let fixture = try Fixture()
            defer { fixture.cleanup() }
            let local = try await seedTask(in: fixture)
            local.taskStatus = .completed
            let sidecar = fixture.store.deviceRecordStore
            var state = try sidecar.load()
            var held = try XCTUnwrap(state[.taskItem, taskID.uuidString])
            held.needsFullPull = reason
            held.serverSyncVersion = priorVersion
            state[.taskItem, taskID.uuidString] = held
            try sidecar.save(state)

            try await fixture.refresh([(404, "{}"), list("taskItems", []), (404, "{}")])

            let cleared = try sidecar.load()
            XCTAssertNil(cleared[.taskItem, taskID.uuidString]?.needsFullPull)
            XCTAssertEqual(pushBase(for: local, state: cleared), expectedBase)
            if expectedBase == nil {
                XCTAssertEqual(cleared[.taskItem, taskID.uuidString]?.needsReview?.conflictingFields, ["deletedAt"])
                XCTAssertEqual(cleared[.taskItem, taskID.uuidString]?.needsReview?.clientBaseSyncVersion, 1)
            } else {
                XCTAssertNil(cleared[.taskItem, taskID.uuidString]?.needsReview)
            }

            held.needsReview = .init(code: .backendDeleted, clientBaseSyncVersion: 1, conflictingFields: ["deletedAt"])
            state[.taskItem, taskID.uuidString] = held
            try sidecar.save(state)
            try await fixture.refresh([(404, "{}"), list("taskItems", []), (404, "{}")])

            let reviewed = try sidecar.load()
            XCTAssertNil(reviewed[.taskItem, taskID.uuidString]?.needsFullPull)
            XCTAssertEqual(reviewed[.taskItem, taskID.uuidString]?.needsReview?.code, .backendDeleted)
            XCTAssertNil(pushBase(for: local, state: reviewed))
            XCTAssertEqual(local.taskStatus, .completed)
        }
    }

    func testLiveListOmissionAloneDoesNotReseedPreviouslySyncedTask() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.taskStatus = .completed

        try await fixture.refresh([(404, "{}"), list("taskItems", []), (404, "{}")])

        let state = try fixture.store.deviceRecordStore.load()
        XCTAssertEqual(state[.taskItem, taskID.uuidString]?.needsReview?.conflictingFields, ["deletedAt"])
        XCTAssertNil(pushBase(for: local, state: state))
        XCTAssertEqual(local.taskStatus, .completed)
    }

    func testRemoveServerDeletedPatientFollowsThePhoneDeleteRule() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let liveTasks = try list("taskItems", [task(version: 2, status: .pending)])
        try await fixture.refresh([list("patients", [patient(version: 1)]), liveTasks, (404, "{}")])
        let local = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<Patient>()).first)
        fixture.context.insert(CaseNote(patientID: patientID, text: "Synthetic note"))
        fixture.context.insert(Appointment(patientID: patientID, startsAt: .now))
        let labRow = LabWorkLog(doctorName: "Synthetic", patientDisplayKey: "SYNTHETIC S 0101",
                               patientRecordID: patientID, taskTypeKeys: [])
        fixture.context.insert(labRow)
        let missing = try list("patients", [])
        try await fixture.refresh([missing, liveTasks, (404, "{}")])
        let sidecar = fixture.store.deviceRecordStore
        let reviewed = try XCTUnwrap(sidecar.load()[.patient, patientID.uuidString])
        let item = DeviceRecordReviewSnapshot.Item(
            stableID: patientID, type: .patient, entry: reviewed, phoneRecordLabel: "Synthetic patient"
        )
        XCTAssertEqual(
            item.removalConfirmationMessage,
            "The clinic list no longer shows this record. Choose Keep on phone as new to save the phone copy. Linked work on this phone is also removed."
        )
        let revision = try local.removalRevision(in: fixture.context)
        let client = try WebCDLSyncClient(
            httpClient: FakeWebCDLSyncHTTPClient(responses: [missing, missing]), authTokenProvider: { "synthetic-token" }
        )

        let stale = try await WebCDLDeviceRecordPullService.resolveDeleted(
            .removeFromPhone, stableId: patientID, reviewed: reviewed, reviewedLocalRevision: revision,
            fetch: {
                fixture.context.insert(CaseNote(patientID: self.patientID, text: "Saved during clinic fetch"))
                try fixture.context.save()
                return try await client.fetchPatients()
            }, store: fixture.store, in: fixture.context
        )
        XCTAssertFalse(stale)
        XCTAssertEqual(try fixture.context.fetchCount(FetchDescriptor<CaseNote>()), 2)

        fixture.context.insert(CaseRecord(patientID: patientID, title: "Synthetic linked case"))
        fixture.context.insert(CaseRecord(patientID: patientID, title: "Second synthetic linked case"))
        try fixture.context.save()
        let confirmedRevision = try local.removalRevision(in: fixture.context)
        XCTAssertTrue(confirmedRevision.hasLinkedCaseRecords)

        let removed = try await WebCDLDeviceRecordPullService.resolveDeleted(
            .removeFromPhone, stableId: patientID, reviewed: reviewed,
            reviewedLocalRevision: confirmedRevision,
            fetch: client.fetchPatients, store: fixture.store, in: fixture.context
        )

        XCTAssertTrue(removed)
        XCTAssertNil(try sidecar.load()[.patient, patientID.uuidString])
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<Patient>()).isEmpty)
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<CaseRecord>()).isEmpty)
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<TaskItem>()).isEmpty)
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<CaseNote>()).isEmpty)
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<Appointment>()).isEmpty)
        XCTAssertNil(labRow.patientRecordID)

        try await fixture.refresh([missing, liveTasks, (404, "{}")])
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<TaskItem>()).isEmpty)
        XCTAssertEqual(try sidecar.load()[.taskItem, taskID.uuidString]?.localDeletionBaseSyncVersion, 2)
    }

    func testKeepBackendDeletedTaskAsNewRejectsStaleChoices() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        local.title = "Edited synthetic title"
        local.taskStatus = .completed
        let sidecar = fixture.store.deviceRecordStore
        var state = try sidecar.load()
        var entry = try XCTUnwrap(state[.taskItem, taskID.uuidString])
        entry.serverSyncVersion = 2
        entry.needsReview = .init(code: .backendDeleted, clientBaseSyncVersion: 1, conflictingFields: ["deletedAt"])
        state[.taskItem, taskID.uuidString] = entry
        try sidecar.save(state)
        let item = DeviceRecordReviewSnapshot.Item(
            stableID: taskID, type: .taskItem, entry: entry, phoneRecordLabel: "Synthetic task"
        )
        XCTAssertEqual(
            item.removalConfirmationMessage,
            "The clinic removed this record. Removing it deletes the copy on this phone."
        )
        let revision = try local.removalRevision()
        let missing = try list("taskItems", [])
        let live = try list("taskItems", [task(version: 3, status: .inProgress)])
        let http = FakeWebCDLSyncHTTPClient(responses: [live, live, missing])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })

        for choice in [WebCDLDeviceRecordPullService.DeletedResolution.keepOnPhoneAsNew, .removeFromPhone] {
            let stale = try await WebCDLDeviceRecordPullService.resolveDeleted(
                choice, stableId: taskID, reviewed: entry, reviewedLocalRevision: revision,
                fetch: client.fetchTaskItems, store: fixture.store, in: fixture.context
            )
            XCTAssertFalse(stale)
            XCTAssertEqual(local.id, taskID)
            XCTAssertEqual(try sidecar.load(), state)
        }

        local.taskStatus = .canceled
        let staleLocal = try await WebCDLDeviceRecordPullService.resolveDeleted(
            .removeFromPhone, stableId: taskID, reviewed: entry, reviewedLocalRevision: revision,
            fetch: client.fetchTaskItems, store: fixture.store, in: fixture.context
        )
        XCTAssertFalse(staleLocal)
        XCTAssertEqual(http.requests.count, 2)
        local.taskStatus = .completed

        let kept = try await WebCDLDeviceRecordPullService.resolveDeleted(
            .keepOnPhoneAsNew, stableId: taskID, reviewed: entry, reviewedLocalRevision: revision,
            fetch: client.fetchTaskItems, store: fixture.store, in: fixture.context
        )
        XCTAssertTrue(kept)
        XCTAssertNotEqual(local.id, taskID)
        XCTAssertEqual(local.title, "Edited synthetic title")
        XCTAssertEqual(local.taskStatus, .completed)
        XCTAssertEqual(local.patientID, patientID)
        XCTAssertTrue(try sidecar.load().entries(for: .taskItem).isEmpty)
        XCTAssertEqual(try fixture.context.fetch(FetchDescriptor<TaskItem>()).map(\.id), [local.id])

        try await fixture.refresh([(404, "{}"), missing, (404, "{}")])
        XCTAssertEqual(pushBase(for: local, state: try sidecar.load()), 0)
    }

    func testKeepingServerDeletedPatientAsNewPreservesPhoneLinks() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let liveTasks = try list("taskItems", [task(version: 2, status: .pending)])
        try await fixture.refresh([list("patients", [patient(version: 1)]), liveTasks, (404, "{}")])
        let local = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<Patient>()).first)
        let localTask = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<TaskItem>()).first)
        let localCase = CaseRecord(patientID: patientID, title: "Synthetic case")
        let localNote = CaseNote(patientID: patientID, text: "Synthetic note")
        let appointment = Appointment(patientID: patientID, startsAt: .now)
        let labRow = LabWorkLog(doctorName: "Synthetic", patientDisplayKey: "SYNTHETIC S 0101",
                               patientRecordID: patientID, taskTypeKeys: [])
        fixture.context.insert(localCase)
        fixture.context.insert(localNote)
        fixture.context.insert(appointment)
        fixture.context.insert(labRow)
        local.updateDisplayIdentity(lastName: "Fixture")
        let missing = try list("patients", [])
        try await fixture.refresh([missing, liveTasks, (404, "{}")])
        let sidecar = fixture.store.deviceRecordStore
        let reviewed = try XCTUnwrap(sidecar.load()[.patient, patientID.uuidString])
        let revision = try local.removalRevision(in: fixture.context)
        let client = try WebCDLSyncClient(
            httpClient: FakeWebCDLSyncHTTPClient(responses: [missing]), authTokenProvider: { "synthetic-token" }
        )

        let kept = try await WebCDLDeviceRecordPullService.resolveDeleted(
            .keepOnPhoneAsNew, stableId: patientID, reviewed: reviewed, reviewedLocalRevision: revision,
            fetch: client.fetchPatients, store: fixture.store, in: fixture.context
        )

        XCTAssertTrue(kept)
        XCTAssertNotEqual(local.id, patientID)
        XCTAssertEqual(local.displayLabel, "FIXTURE S 0101")
        XCTAssertEqual(localTask.patientID, local.id)
        XCTAssertEqual(localCase.patientID, local.id)
        XCTAssertEqual(localNote.patientID, local.id)
        XCTAssertEqual(appointment.patientID, local.id)
        XCTAssertEqual(labRow.patientRecordID, local.id)
        XCTAssertTrue(try sidecar.load().entries(for: .patient).isEmpty)
    }

    func testA404ForEachTypePreservesSidecarAndDoesNotConfirmAbsence() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        fixture.context.insert(Patient(id: patientID, firstName: "A", lastName: "Fixture", last4: "0101"))
        fixture.context.insert(TaskItem(id: taskID, title: "Local synthetic"))
        fixture.context.insert(OperationalAsset(id: assetID, name: "Local synthetic", category: .other))
        var state = WebCDLDeviceRecordSyncState()
        state[.patient, patientID.uuidString] = .init(needsFullPull: .unknownBaseVersion)
        state[.taskItem, taskID.uuidString] = .init(needsFullPull: .unconfirmedBatch)
        state[.operationalAsset, assetID.uuidString] = .init(needsFullPull: .unconfirmedBatch)
        try fixture.store.deviceRecordStore.save(state)

        let http = try await fixture.refresh([(404, "{}"), (404, "{}"), (404, "{}")])

        XCTAssertEqual(http.requests.count, 3)
        XCTAssertEqual(try fixture.store.deviceRecordStore.load(), state)
    }

    func testClearDuringRequestCannotRecreateSidecarOrApplyResponse() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let reply = try list("patients", [patient(version: 2)])
        let http = ClearOnRequestHTTPClient(body: reply.1) { fixture.store.clear() }
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
        let generation = fixture.store.clinicGeneration
        await WebCDLDeviceRecordPullService.refresh(client: client, store: fixture.store, in: fixture.context, generation: generation)

        XCTAssertEqual(http.requestCount, 1)
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<Patient>()).isEmpty)
        XCTAssertNil(fixture.defaults.data(forKey: fixture.store.deviceRecordStore.sessionScope))
    }

    func testAssetNotesChangedAfterConfirmationRefuseRemovalBeforeFetching() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        try await fixture.refresh([(404, "{}"), (404, "{}"), list("operationalAssets", [asset(version: 1, name: "Synthetic")])])
        let local = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<OperationalAsset>()).first)
        let empty = try list("operationalAssets", [])
        try await fixture.refresh([(404, "{}"), (404, "{}"), empty])
        let reviewed = try XCTUnwrap(fixture.store.deviceRecordStore.load()[.operationalAsset, assetID.uuidString])
        let revision = try local.removalRevision()
        local.notes = "New phone-only note"
        try fixture.context.save()
        let http = FakeWebCDLSyncHTTPClient(responses: [empty])
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
        let removed = try await WebCDLDeviceRecordPullService.resolveDeleted(
            .removeFromPhone, stableId: assetID, reviewed: reviewed, reviewedLocalRevision: revision,
            fetch: client.fetchOperationalAssets, store: fixture.store, in: fixture.context
        )
        XCTAssertFalse(removed)
        XCTAssertTrue(http.requests.isEmpty)
        XCTAssertEqual(local.notes, "New phone-only note")
    }

    func testSkipsInvalidRealPatientSuffixesAndStillAppliesOtherRows() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let invalidIDs = [UUID(), UUID(), UUID()]
        let unicodeDigits = "\u{FF11}\u{FF12}\u{FF13}\u{FF14}"
        let invalid = zip(invalidIDs, ["1234567890", unicodeDigits, " 1234"]).map {
            patient(version: 1, last4: $0.1, id: $0.0)
        }
        try await fixture.refresh([list("patients", invalid + [patient(version: 1)]), (404, "{}"), (404, "{}")])

        let local = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<Patient>()).first)
        XCTAssertEqual(try fixture.context.fetchCount(FetchDescriptor<Patient>()), 1)
        XCTAssertEqual(local.id, patientID)
        let state = try fixture.store.deviceRecordStore.load()
        XCTAssertEqual(state.entries(for: .patient).count, 1)
        XCTAssertFalse(local.updateDisplayIdentity(last4: "1234567890"))
        XCTAssertFalse(local.updateDisplayIdentity(last4: unicodeDigits))
        XCTAssertEqual(local.last4, "0101")
    }

    func testTrackedBaseZeroDeletionAndAccountSwitchDoNotReinsert() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = TaskItem(id: taskID, title: "Synthetic")
        fixture.context.insert(local)
        try await fixture.refresh([(404, "{}"), list("taskItems", []), (404, "{}")])
        let sidecar = fixture.store.deviceRecordStore
        XCTAssertEqual(try sidecar.load()[.taskItem, taskID.uuidString]?.serverSyncVersion, 0)
        fixture.context.delete(local)
        try fixture.context.save()

        let live = try list("taskItems", [task(version: 1, status: .completed)])
        try await fixture.refresh([(404, "{}"), live, (404, "{}")])
        XCTAssertEqual(try sidecar.load()[.taskItem, taskID.uuidString]?.localDeletionBaseSyncVersion, 0)
        let explicitlyRemoved = TaskItem(title: "Removed before another sync")
        fixture.context.insert(explicitlyRemoved)
        try fixture.context.save()
        let explicitID = explicitlyRemoved.id
        explicitlyRemoved.deleteFromPhone(in: fixture.context, backendScope: fixture.store.deviceRecordBackendScope)
        try fixture.context.save()
        fixture.store.clear()

        let both = try list("taskItems", [
            task(version: 1, status: .completed),
            task(version: 1, status: .pending, id: explicitID)
        ])
        let other = WebCDLSyncStateStore(defaults: fixture.defaults, backendIdentifier: "synthetic-backend", accountIdentifier: "other")
        try await fixture.refresh([(404, "{}"), both, (404, "{}")], using: other)
        try await fixture.refresh([(404, "{}"), both, (404, "{}")])
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<TaskItem>()).isEmpty)

        let otherBackend = WebCDLSyncStateStore(defaults: fixture.defaults, backendIdentifier: "other-backend", accountIdentifier: "other")
        try await fixture.refresh([(404, "{}"), live, (404, "{}")], using: otherBackend)
        XCTAssertEqual(try fixture.context.fetch(FetchDescriptor<TaskItem>()).map(\.id), [taskID])
    }

    func testOlderBackupReinsertsMissingClinicTaskAndStillHonorsExplicitRemoval() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let audit = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: audit, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: audit) }
        let backup = try AppBackupService.exportBackup(in: fixture.context, auditDirectory: audit)
        defer { AppBackupService.cleanupPreparedBackup(at: backup) }

        let removedID = UUID()
        let live = try list("taskItems", [
            task(version: 1, status: .pending),
            task(version: 1, status: .completed, id: removedID)
        ])
        try await fixture.refresh([(404, "{}"), live, (404, "{}")])
        let rows = try fixture.context.fetch(FetchDescriptor<TaskItem>())
        XCTAssertEqual(rows.count, 2)
        let explicitlyRemoved = try XCTUnwrap(rows.first { $0.id == removedID })
        explicitlyRemoved.deleteFromPhone(in: fixture.context, backendScope: fixture.store.deviceRecordBackendScope)
        try fixture.context.save()

        var operations = AppBackupRestoreOperations.live
        operations.invalidateDeviceRecordBaselines = { try fixture.store.invalidateRestoredDeviceRecordBaselines(restoredIDs: $0) }
        try AppBackupService.restoreBackup(
            from: backup, in: fixture.context, operations: operations, restoreLabSettings: false, auditDirectory: audit
        )
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<TaskItem>()).isEmpty)
        let sidecar = fixture.store.deviceRecordStore
        XCTAssertEqual(try sidecar.load()[.taskItem, taskID.uuidString]?.wasRestored, true)

        try await fixture.refresh([(404, "{}"), live, (404, "{}")])
        XCTAssertEqual(try fixture.context.fetch(FetchDescriptor<TaskItem>()).map(\.id), [taskID])
        let state = try sidecar.load()
        XCTAssertNil(state[.taskItem, taskID.uuidString]?.wasRestored)
        XCTAssertEqual(state[.taskItem, taskID.uuidString]?.acceptedBaseline?.syncVersion, 1)
        XCTAssertEqual(state[.taskItem, removedID.uuidString]?.localDeletionBaseSyncVersion, 1)
        let deletedIDs = try DeviceRecordLocalDeletion.removedIDs(
            for: .taskItem, backendScope: fixture.store.deviceRecordBackendScope, in: fixture.context
        )
        XCTAssertEqual(deletedIDs, Set([removedID]))
    }

    func testRestoringPreviouslyRemovedTaskClearsItsTombstoneAndDeletionBase() async throws {
        struct SyntheticSaveFailure: Error {}
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = try await seedTask(in: fixture)
        let audit = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: audit, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: audit) }
        let backup = try AppBackupService.exportBackup(in: fixture.context, auditDirectory: audit)
        defer { AppBackupService.cleanupPreparedBackup(at: backup) }

        local.deleteFromPhone(in: fixture.context, backendScope: fixture.store.deviceRecordBackendScope)
        try fixture.context.save()
        let current = try list("taskItems", [task(version: 2, status: .completed)])
        try await fixture.refresh([(404, "{}"), current, (404, "{}")])
        let sidecar = fixture.store.deviceRecordStore
        XCTAssertEqual(try sidecar.load()[.taskItem, taskID.uuidString]?.localDeletionBaseSyncVersion, 1)

        var operations = AppBackupRestoreOperations.live
        operations.invalidateDeviceRecordBaselines = { try fixture.store.invalidateRestoredDeviceRecordBaselines(restoredIDs: $0) }
        var failingOperations = operations
        failingOperations.save = { _ in throw SyntheticSaveFailure() }
        XCTAssertThrowsError(try AppBackupService.restoreBackup(
            from: backup, in: fixture.context, operations: failingOperations, restoreLabSettings: false, auditDirectory: audit
        )) { error in
            XCTAssertTrue(error is SyntheticSaveFailure)
        }
        XCTAssertTrue(try fixture.context.fetch(FetchDescriptor<TaskItem>()).isEmpty)
        XCTAssertEqual(try fixture.context.fetchCount(FetchDescriptor<DeviceRecordLocalDeletion>()), 1)

        try AppBackupService.restoreBackup(
            from: backup, in: fixture.context, operations: operations, restoreLabSettings: false, auditDirectory: audit
        )
        XCTAssertEqual(try fixture.context.fetchCount(FetchDescriptor<DeviceRecordLocalDeletion>()), 0)
        XCTAssertNil(try sidecar.load()[.taskItem, taskID.uuidString]?.localDeletionBaseSyncVersion)

        try await fixture.refresh([(404, "{}"), current, (404, "{}")])
        let restored = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<TaskItem>()).first)
        let entry = try XCTUnwrap(sidecar.load()[.taskItem, taskID.uuidString])
        XCTAssertEqual(restored.taskStatus, .pending)
        XCTAssertEqual(entry.serverSyncVersion, 2)
        XCTAssertEqual(entry.needsReview?.conflictingFields, ["status"])
    }

    func testRestoredOlderBackupCannotPushOverAcceptedClinicVersion() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        _ = try await seedTask(in: fixture)
        let audit = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: audit, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: audit) }
        let backup = try AppBackupService.exportBackup(in: fixture.context, auditDirectory: audit)
        defer { AppBackupService.cleanupPreparedBackup(at: backup) }
        let current = try list("taskItems", [task(version: 2, status: .completed)])
        try await fixture.refresh([(404, "{}"), current, (404, "{}")])

        let other = WebCDLSyncStateStore(defaults: fixture.defaults, backendIdentifier: "synthetic-backend", accountIdentifier: "other")
        var otherState = try fixture.store.deviceRecordStore.load()
        otherState[.taskItem, assetID.uuidString] = .init(
            needsReview: .init(code: .backendDeleted, clientBaseSyncVersion: 2, conflictingFields: ["deletedAt"]),
            localDeletionBaseSyncVersion: 2
        )
        try other.deviceRecordStore.save(otherState)

        var operations = AppBackupRestoreOperations.live
        operations.invalidateDeviceRecordBaselines = { try fixture.store.invalidateRestoredDeviceRecordBaselines(restoredIDs: $0) }
        _ = try AppBackupService.restoreBackup(
            from: backup, in: fixture.context, operations: operations, restoreLabSettings: false, auditDirectory: audit
        )
        let restored = try XCTUnwrap(fixture.context.fetch(FetchDescriptor<TaskItem>()).first)
        XCTAssertEqual(restored.taskStatus, .pending)
        let held = try fixture.store.deviceRecordStore.load()
        XCTAssertNil(held[.taskItem, taskID.uuidString]?.acceptedBaseline)
        XCTAssertNil(pushBase(for: restored, state: held))
        let invalidatedOther = try other.deviceRecordStore.load()
        XCTAssertNil(invalidatedOther[.taskItem, taskID.uuidString]?.acceptedBaseline)
        XCTAssertEqual(invalidatedOther[.taskItem, assetID.uuidString]?.localDeletionBaseSyncVersion, 2)
        XCTAssertEqual(invalidatedOther[.taskItem, assetID.uuidString]?.needsReview?.code, .backendDeleted)

        try await fixture.refresh([(404, "{}"), current, (404, "{}")])
        let reviewed = try fixture.store.deviceRecordStore.load()
        XCTAssertEqual(restored.taskStatus, .pending)
        XCTAssertEqual(reviewed[.taskItem, taskID.uuidString]?.needsReview?.conflictingFields, ["status"])
        XCTAssertNil(pushBase(for: restored, state: reviewed))
    }

    func testRemovalMessageConfirmsClinicCopyWhenLiveClinicRowWasReviewed() {
        let entry = WebCDLDeviceRecordSyncState.Entry(
            serverSyncVersion: 1,
            needsReview: .init(code: .syncConflict, clientBaseSyncVersion: 0, conflictingFields: ["status"]),
            reviewedServerFingerprint: "synthetic-clinic-fingerprint"
        )
        let item = DeviceRecordReviewSnapshot.Item(
            stableID: taskID, type: .taskItem, entry: entry, phoneRecordLabel: "Synthetic task"
        )
        XCTAssertEqual(item.removalConfirmationMessage, "Removes it from this phone only. The clinic copy stays.")
    }

    func testLostCreateWithNoClinicCommitCanKeepTaskAsNew() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let local = TaskItem(id: taskID, patientID: patientID, title: "Synthetic task")
        fixture.context.insert(local)
        try fixture.context.save()
        let absent = try list("taskItems", [])
        try await fixture.refresh([(404, "{}"), absent, (404, "{}")])
        let submitted = try await loseTaskPushReply(in: fixture)
        XCTAssertEqual(submitted.serverSyncVersion, 0)
        local.title = "Later local title"
        local.updatedAt = local.updatedAt.addingTimeInterval(1)
        try fixture.context.save()

        try await fixture.refresh([(404, "{}"), absent, (404, "{}")])
        let held = try XCTUnwrap(fixture.store.deviceRecordStore.load()[.taskItem, taskID.uuidString])
        XCTAssertEqual(held.needsReview?.conflictingFields, ["deletedAt"])
        let item = DeviceRecordReviewSnapshot.Item(
            stableID: taskID, type: .taskItem, entry: held, phoneRecordLabel: "Synthetic task"
        )
        XCTAssertEqual(
            item.removalConfirmationMessage,
            "This is the only copy. Removing it deletes it. Choose Keep on phone as new to save it."
        )
        let client = try WebCDLSyncClient(
            httpClient: FakeWebCDLSyncHTTPClient(responses: [absent]), authTokenProvider: { "synthetic-token" }
        )
        let resolved = try await WebCDLDeviceRecordPullService.resolveDeleted(
            .keepOnPhoneAsNew, stableId: taskID, reviewed: held, reviewedLocalRevision: local.removalRevision(),
            fetch: client.fetchTaskItems, store: fixture.store, in: fixture.context
        )
        XCTAssertTrue(resolved)
        XCTAssertNotEqual(local.id, taskID)
        XCTAssertEqual(local.title, "Later local title")
        XCTAssertEqual(local.patientID, patientID)
        try await fixture.refresh([(404, "{}"), absent, (404, "{}")])
        let state = try fixture.store.deviceRecordStore.load()
        XCTAssertNil(state[.taskItem, taskID.uuidString])
        XCTAssertEqual(pushBase(for: local, state: state), 0)
    }

    func testTwoPhoneTaskConflictsKeepBothEditsUntilAChoiceAndRetry() async throws {
        let first = try Fixture()
        defer { first.cleanup() }
        let second = try Fixture()
        defer { second.cleanup() }
        let phoneOneTask = try await seedTask(in: first)
        let phoneTwoTask = try await seedTask(in: second)
        phoneOneTask.taskStatus = .completed
        phoneOneTask.updatedAt = phoneOneTask.updatedAt.addingTimeInterval(1)
        phoneTwoTask.taskStatus = .inProgress
        phoneTwoTask.title = "Phone two local title"
        phoneTwoTask.updatedAt = phoneTwoTask.updatedAt.addingTimeInterval(1)
        try first.context.save()
        try second.context.save()

        func push(_ fixture: Fixture, response: String) async throws -> (base: Int, status: String) {
            let http = FakeWebCDLSyncHTTPClient(responses: [(200, response)])
            let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
            try await WebCDLDeviceRecordPushService.push(
                in: fixture.context, client: client, store: fixture.store.deviceRecordStore,
                sourceDeviceId: fixture.suite, supportedTypes: [.taskItem], canContinue: { true }
            )
            XCTAssertEqual(http.requests.first?.url?.path, "/v1/sync/task-items/push")
            let body = try XCTUnwrap(http.requests.first?.httpBody)
            let object = try XCTUnwrap(try JSONSerialization.jsonObject(with: body) as? [String: Any])
            let records = try XCTUnwrap(object["taskItems"] as? [[String: Any]])
            let envelope = try XCTUnwrap(records.first)
            let sync = try XCTUnwrap(envelope["sync"] as? [String: Any])
            let record = try XCTUnwrap(envelope["record"] as? [String: Any])
            return (try XCTUnwrap(sync["baseSyncVersion"] as? Int), try XCTUnwrap(record["status"] as? String))
        }

        let id = taskID.uuidString.lowercased()
        let firstReply = """
        {"upserted":1,"accepted":[{"stableId":"\(id)","syncVersion":2,"status":"upserted"}],"conflicts":[],"rejected":[]}
        """
        let secondReply = """
        {"upserted":0,"accepted":[],"conflicts":[{"stableId":"\(id)","serverSyncVersion":2,"clientBaseSyncVersion":1,"code":"sync_conflict","conflictingFields":["status"]}],"rejected":[]}
        """
        let firstBatch = try await push(first, response: firstReply)
        XCTAssertEqual(firstBatch.base, 1)
        XCTAssertEqual(firstBatch.status, TaskStatus.completed.rawValue)
        let racingBatch = try await push(second, response: secondReply)
        XCTAssertEqual(racingBatch.base, 1)
        XCTAssertEqual(racingBatch.status, TaskStatus.inProgress.rawValue)

        let firstClinicEdit = try list("taskItems", [task(version: 2, status: .completed)])
        try await second.refresh([(404, "{}"), firstClinicEdit, (404, "{}")])
        let held = try XCTUnwrap(second.store.deviceRecordStore.load()[.taskItem, id])
        XCTAssertEqual(held.needsReview?.conflictingFields, ["status"])
        XCTAssertEqual(phoneOneTask.taskStatus, .completed)
        XCTAssertEqual(phoneTwoTask.taskStatus, .inProgress)
        XCTAssertEqual(try first.store.deviceRecordStore.load()[.taskItem, id]?.acceptedBaseline?.syncVersion, 2)
        let kept = try await resolve(.keepMine, reviewed: held, reply: firstClinicEdit, in: second)
        XCTAssertTrue(kept)
        let nextReply = """
        {"upserted":1,"accepted":[{"stableId":"\(id)","syncVersion":3,"status":"upserted"}],"conflicts":[],"rejected":[]}
        """
        let retryBatch = try await push(second, response: nextReply)
        XCTAssertEqual(retryBatch.base, 2)
        XCTAssertEqual(retryBatch.status, TaskStatus.inProgress.rawValue)
        let secondClinicEdit = try list("taskItems", [task(version: 3, status: .inProgress)])
        try await first.refresh([(404, "{}"), secondClinicEdit, (404, "{}")])
        XCTAssertEqual(phoneOneTask.taskStatus, .inProgress)
        XCTAssertEqual(phoneTwoTask.title, "Phone two local title")
    }

    private func loseTaskPushReply(in fixture: Fixture) async throws -> WebCDLDeviceRecordSyncState.Entry {
        let http = FakeWebCDLSyncHTTPClient(responses: [])
        http.transportError = URLError(.networkConnectionLost)
        let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
        let sidecar = fixture.store.deviceRecordStore
        try await WebCDLDeviceRecordPushService.push(
            in: fixture.context, client: client, store: sidecar,
            sourceDeviceId: "synthetic-device", supportedTypes: [.taskItem], canContinue: { true }
        )
        XCTAssertEqual(http.requests.map { $0.url?.path }, ["/v1/sync/task-items/push"])
        return try XCTUnwrap(sidecar.load()[.taskItem, taskID.uuidString])
    }

    private func seedTask(in fixture: Fixture) async throws -> TaskItem {
        try await fixture.refresh([(404, "{}"), list("taskItems", [task(version: 1, status: .pending)]), (404, "{}")])
        return try XCTUnwrap(fixture.context.fetch(FetchDescriptor<TaskItem>()).first)
    }

    private func pushBase(for task: TaskItem, state: WebCDLDeviceRecordSyncState) -> Int? {
        WebCDLDeviceRecordPushService.buildTaskItemBatches(taskItems: [task], sourceDeviceId: "test", state: state)
            .first?.taskItems.first?.baseSyncVersion
    }

    private func resolve(
        _ choice: WebCDLDeviceRecordPullService.Resolution,
        reviewed: WebCDLDeviceRecordSyncState.Entry,
        reply: (Int, String),
        in fixture: Fixture
    ) async throws -> Bool {
        let client = try WebCDLSyncClient(
            httpClient: FakeWebCDLSyncHTTPClient(responses: [reply]),
            authTokenProvider: { "synthetic-token" }
        )
        return try await WebCDLDeviceRecordPullService.resolve(
            choice, stableId: taskID, reviewed: reviewed, fetch: client.fetchTaskItems,
            store: fixture.store, in: fixture.context
        )
    }

    private func patient(
        version: Int, risk: String = "high", displayKey: String = "SYNTHETIC S 0101",
        last4: String = "0101", id: UUID? = nil
    ) -> [String: Any] {
        row(.patient, id: id ?? patientID, version: version, fields: [
            "displayKey": displayKey, "last4": last4, "riskLevel": risk,
            "firstName": "Ignored", "lastName": "Ignored", "email": "ignored@example.test",
            "phone": "ignored", "dateOfBirth": time, "insurance": "ignored"
        ])
    }

    private func task(
        version: Int, status: TaskStatus, dueDate: String? = nil, id: UUID? = nil, patientId: UUID? = nil
    ) -> [String: Any] {
        row(.taskItem, id: id ?? taskID, version: version, fields: [
            "patientId": (patientId ?? patientID).uuidString, "status": status.rawValue,
            "dueDate": dueDate as Any? ?? NSNull(), "title": "Ignored free text"
        ])
    }

    private func asset(version: Int, name: String, id: UUID? = nil) -> [String: Any] {
        row(.operationalAsset, id: id ?? assetID, version: version, fields: [
            "name": name, "categoryKey": "scanner", "statusKey": "active", "repeatedIssueCount": 0,
            "installedAt": time, "notes": "Ignored free text", "internalOwner": "Ignored"
        ])
    }

    private func row(_ type: WebCDLDeviceRecordType, id: UUID, version: Int, fields: [String: Any]) -> [String: Any] {
        var record = fields
        record["id"] = id.uuidString
        record["createdAt"] = time
        record["updatedAt"] = time
        return [
            "contractVersion": 1, "recordType": type.rawValue, "record": record,
            "sync": [
                "stableId": id.uuidString, "syncVersion": version,
                "deletedAt": NSNull(), "updateSource": version == 0 ? "backend-import" : "web"
            ]
        ]
    }

    private func list(_ key: String, _ rows: [[String: Any]]) throws -> (Int, String) {
        (200, String(decoding: try JSONSerialization.data(withJSONObject: [key: rows]), as: UTF8.self))
    }

    @MainActor
    private struct Fixture {
        let suite = "WebCDLDeviceRecordPullServiceTests-\(UUID())"
        let defaults: UserDefaults
        let container: ModelContainer
        let context: ModelContext
        let store: WebCDLSyncStateStore

        init() throws {
            defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
            container = try ModelContainer(
                for: Patient.self, TaskItem.self, OperationalAsset.self,
                CaseRecord.self, CaseNote.self, Appointment.self, LabWorkLog.self,
                CDLCaseLog.self, DoctorContact.self, DoctorDailyReportLog.self, DeviceRecordLocalDeletion.self,
                configurations: ModelConfiguration(isStoredInMemoryOnly: true)
            )
            context = container.mainContext
            store = WebCDLSyncStateStore(defaults: defaults, backendIdentifier: "synthetic-backend", accountIdentifier: "first")
        }

        func cleanup() {
            defaults.removePersistentDomain(forName: suite)
        }

        @discardableResult
        func refresh(_ responses: [(Int, String)], using alternate: WebCDLSyncStateStore? = nil) async throws -> FakeWebCDLSyncHTTPClient {
            let http = FakeWebCDLSyncHTTPClient(responses: responses)
            let client = try WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
            let store = alternate ?? self.store
            await WebCDLDeviceRecordPullService.refresh(
                client: client, store: store, in: context, generation: store.clinicGeneration
            )
            return http
        }
    }

    private final class ClearOnRequestHTTPClient: WebCDLSyncHTTPClient {
        let body: String
        let targetPath: String?
        let onRequest: @MainActor () -> Void
        private(set) var requestCount = 0

        init(body: String, targetPath: String? = nil, onRequest: @escaping @MainActor () -> Void) {
            self.body = body
            self.targetPath = targetPath
            self.onRequest = onRequest
        }

        func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
            requestCount += 1
            let matches = targetPath == nil || request.url?.path == targetPath
            if matches { await onRequest() }
            let reply = matches ? body : "{}"
            return (Data(reply.utf8), HTTPURLResponse(
                url: request.url!, statusCode: matches ? 200 : 404, httpVersion: nil, headerFields: nil
            )!)
        }
    }
}
