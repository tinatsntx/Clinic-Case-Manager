import Foundation
import OSLog
import SwiftData

struct WebCDLDeviceRecordPullRow<Record: Decodable>: Decodable {
    struct Sync: Decodable {
        let stableId: UUID
        let syncVersion: Int
        let deletedAt: String?
    }

    let contractVersion: Int
    let recordType: String
    var record: Record
    let sync: Sync
}

struct WebCDLDeviceRecordList<Record: Decodable> {
    let rows: [WebCDLDeviceRecordPullRow<Record>]
    let pushContract: String?

    var supportsVersionCheckedPush: Bool { pushContract == WebCDLDeviceRecordPushService.versionCheckedContract }
}

protocol WebCDLDeviceRecordPullClienting {
    func fetchPatients() async throws -> WebCDLDeviceRecordList<WebCDLPatientRecord>?
    func fetchTaskItems() async throws -> WebCDLDeviceRecordList<WebCDLTaskItemRecord>?
    func fetchOperationalAssets() async throws -> WebCDLDeviceRecordList<WebCDLOperationalAssetRecord>?
}

protocol WebCDLPullableRecord: WebCDLDeviceRecordProjection, Decodable {
    associatedtype Local: WebCDLDeviceRecordLocal
    static var type: WebCDLDeviceRecordType { get }
    static func projection(of local: Local, formatter: ISO8601DateFormatter) -> Self
    static func makeLocal(id: UUID) -> Local
    static func removalRevision(of local: Local, in context: ModelContext) throws -> DeviceRecordRemovalRevision
    static func removeLocal(_ local: Local, backendScope: String, in context: ModelContext) throws
    static func renewLocalID(_ local: Local, in context: ModelContext) throws
    func acceptMatching(local: Local)
    mutating func normalize(formatter: ISO8601DateFormatter) throws
    func apply(to local: Local) throws
}

extension WebCDLPullableRecord {
    func acceptMatching(local: Local) {}

    static func date(_ value: String) throws -> Date {
        guard let date = WebCDLSyncCoding.parseDate(value) else { throw WebCDLSyncError.invalidResponse }
        return date
    }

    static func optionalDate(_ value: String?) throws -> Date? {
        try value.map { try date($0) }
    }
}

extension WebCDLDeviceRecordProjection {
    func differingFields(from other: Self, allowed: Set<String>) throws -> [String] {
        let encoder = WebCDLSyncCoding.makeEncoder()
        guard let lhs = try JSONSerialization.jsonObject(with: encoder.encode(self)) as? [String: NSObject],
              let rhs = try JSONSerialization.jsonObject(with: encoder.encode(other)) as? [String: NSObject] else {
            throw WebCDLSyncError.invalidResponse
        }
        return allowed.filter { lhs[$0] != rhs[$0] }.sorted()
    }
}

@MainActor
enum WebCDLDeviceRecordPullService {
    enum Resolution: Equatable {
        case keepMine
        case useClinicCopy
    }

    enum DeletedResolution {
        case removeFromPhone
        case keepOnPhoneAsNew
    }

    @discardableResult
    static func refresh(
        client: WebCDLDeviceRecordPullClienting,
        store: WebCDLSyncStateStore,
        in context: ModelContext,
        generation: String?
    ) async -> Set<WebCDLDeviceRecordType> {
        let sidecar = store.deviceRecordStore
        guard canApply(store, generation: generation),
              WebCDLDeviceRecordSyncStateStore.beginOperation(scope: sidecar.sessionScope) else { return [] }
        defer { WebCDLDeviceRecordSyncStateStore.endOperation(scope: sidecar.sessionScope) }

        var supported: Set<WebCDLDeviceRecordType> = []
        if await refreshType(fetch: client.fetchPatients, store: store, generation: generation, in: context) {
            supported.insert(.patient)
        }
        if await refreshType(fetch: client.fetchTaskItems, store: store, generation: generation, in: context) {
            supported.insert(.taskItem)
        }
        if await refreshType(fetch: client.fetchOperationalAssets, store: store, generation: generation, in: context) {
            supported.insert(.operationalAsset)
        }
        return supported
    }

    private static func refreshType<Record: WebCDLPullableRecord>(
        fetch: () async throws -> WebCDLDeviceRecordList<Record>?,
        store: WebCDLSyncStateStore,
        generation: String?,
        in context: ModelContext
    ) async -> Bool {
        guard canApply(store, generation: generation) else { return false }
        do {
            let revisions = Dictionary(
                try context.fetch(FetchDescriptor<Record.Local>()).map { ($0.id, $0.updatedAt) },
                uniquingKeysWith: { first, _ in first }
            )
            guard let list = try await fetch(), canApply(store, generation: generation) else { return false }
            try apply(
                list.rows, store: store.deviceRecordStore, backendScope: store.deviceRecordBackendScope,
                revisions: revisions, in: context
            )
            return list.supportsVersionCheckedPush
        } catch {
            // Optional endpoints have independent feature gates and failures.
            return false
        }
    }

    private static func canApply(_ store: WebCDLSyncStateStore, generation: String?) -> Bool {
        !Task.isCancelled && store.isCurrentClinicScope && store.clinicGeneration == generation
    }

    private static func realRows<Record: WebCDLPullableRecord>(
        _ rows: [WebCDLDeviceRecordPullRow<Record>],
        formatter: ISO8601DateFormatter
    ) throws -> (live: [UUID: WebCDLDeviceRecordPullRow<Record>], unavailableIDs: Set<UUID>) {
        var live: [UUID: WebCDLDeviceRecordPullRow<Record>] = [:]
        var unavailableIDs: Set<UUID> = []
        var invalidLast4Count = 0
        for var row in rows {
            let id = row.sync.stableId
            guard row.contractVersion == 1, row.recordType == Record.type.rawValue,
                  UUID(uuidString: row.record.id) == id, row.sync.deletedAt == nil else {
                throw WebCDLSyncError.invalidResponse
            }
            if Record.type == .patient, row.sync.syncVersion == 0 {
                unavailableIDs.insert(id)
                continue
            }
            guard row.sync.syncVersion > 0 else { throw WebCDLSyncError.invalidResponse }
            if let patient = row.record as? WebCDLPatientRecord, !Patient.isValidLast4(patient.last4) {
                unavailableIDs.insert(id)
                invalidLast4Count = min(invalidLast4Count + 1, 1_000)
                continue
            }
            guard live[id] == nil else { throw WebCDLSyncError.invalidResponse }
            _ = try Record.date(row.record.createdAt)
            _ = try Record.date(row.record.updatedAt)
            try row.record.normalize(formatter: formatter)
            live[id] = row
        }
        if invalidLast4Count > 0 {
            Logger(subsystem: "ClinicCaseManagerAgent", category: "DeviceRecordPull")
                .notice("Skipped clinic patient rows with invalid last4 (count capped at 1000): \(invalidLast4Count, privacy: .public)")
        }
        return (live, unavailableIDs)
    }

    private static func apply<Record: WebCDLPullableRecord>(
        _ rows: [WebCDLDeviceRecordPullRow<Record>],
        store: WebCDLDeviceRecordSyncStateStore,
        backendScope: String,
        revisions: [UUID: Date],
        in context: ModelContext
    ) throws {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let (live, unavailableIDs) = try realRows(rows, formatter: formatter)
        let localRows = try context.fetch(FetchDescriptor<Record.Local>())
        var locals: [String: Record.Local] = [:]
        for local in localRows {
            let id = Record.projection(of: local, formatter: formatter).id
            guard locals.updateValue(local, forKey: id) == nil else { throw WebCDLSyncError.invalidResponse }
        }

        var state = try store.load()
        var removedIDs: Set<UUID> = []
        if !live.isEmpty || !locals.isEmpty {
            removedIDs = try DeviceRecordLocalDeletion.removedIDs(for: Record.type, backendScope: backendScope, in: context)
        }
        if context.hasChanges { try context.save() }
        do {
            for (id, row) in live {
                let record = row.record
                let stableId = id.uuidString.lowercased()
                let tracked = state[Record.type, stableId]
                let prior = tracked ?? .init()
                guard let fingerprint = record.projectionFingerprint() else { throw WebCDLSyncError.invalidResponse }
                let version = row.sync.syncVersion
                let baseline = WebCDLDeviceRecordSyncState.Entry.Baseline(syncVersion: version, fingerprint: fingerprint)
                var entry = WebCDLDeviceRecordSyncState.Entry(serverSyncVersion: version, acceptedBaseline: baseline)
                let local = locals.removeValue(forKey: stableId)
                // A backup can omit a tracked row without the user having removed it.
                let missingAfterRestore = local == nil && prior.wasRestored == true
                let trackedDeletion = prior.localDeletionBaseSyncVersion != nil || (local == nil && tracked != nil)
                if removedIDs.contains(id) || (trackedDeletion && !missingAfterRestore) {
                    var deleted = prior
                    deleted.localDeletionBaseSyncVersion = prior.localDeletionBaseSyncVersion ?? prior.serverSyncVersion ??
                        prior.acceptedBaseline?.syncVersion ?? 0
                    state[Record.type, stableId] = deleted
                    if !removedIDs.contains(id) {
                        DeviceRecordLocalDeletion.record(Record.type, id: id, backendScope: backendScope, in: context)
                    }
                    continue
                }
                if let local {
                    entry.invalidPushFields = prior.invalidPushFields
                    let projection = Record.projection(of: local, formatter: formatter)
                    guard let localFingerprint = projection.projectionFingerprint() else { throw WebCDLSyncError.invalidResponse }
                    let editedWhilePulling = revisions[id].map { local.updatedAt != $0 } ?? true
                    let unknownSubmission = prior.needsFullPull == .unconfirmedBatch && prior.submission == nil
                    let matchedReviewedRevision = prior.preserveLocalEdit == true &&
                        localFingerprint == fingerprint && local.updatedAt == prior.reviewedLocalUpdatedAt &&
                        !editedWhilePulling
                    let preserveLocalEdit = (prior.preserveLocalEdit == true && !matchedReviewedRevision) ||
                        prior.editedAfterSubmission(fingerprint: localFingerprint, updatedAt: local.updatedAt) ||
                        (localFingerprint != fingerprint &&
                            (unknownSubmission || (editedWhilePulling && prior.acceptedBaseline != baseline)))
                    let confirmedSubmission = prior.wasRestored != true && fingerprint == prior.submission?.fingerprint
                    if !preserveLocalEdit, localFingerprint == fingerprint || confirmedSubmission {
                        // Adopt the clinic baseline without replacing a live phone record.
                        if localFingerprint == fingerprint { record.acceptMatching(local: local) }
                        entry.invalidPushFields = nil
                    } else if !preserveLocalEdit, prior.wasRestored != true,
                              localFingerprint == prior.acceptedBaseline?.fingerprint {
                        try record.apply(to: local)
                        entry.invalidPushFields = nil
                    } else if preserveLocalEdit || prior.wasRestored == true ||
                                prior.needsReview != nil || prior.acceptedBaseline != baseline {
                        entry.acceptedBaseline = prior.acceptedBaseline
                        if preserveLocalEdit || prior.submission != nil || prior.needsFullPull == .unconfirmedBatch {
                            entry.preserveLocalEdit = true
                        }
                        entry.editorConflictFields = prior.editorConflictFields
                        entry.reviewedServerFingerprint = fingerprint
                        entry.reviewedLocalFingerprint = localFingerprint
                        entry.reviewedLocalUpdatedAt = local.updatedAt
                        entry.needsReview = .init(
                            code: .syncConflict,
                            clientBaseSyncVersion: prior.needsReview?.clientBaseSyncVersion ??
                                prior.acceptedBaseline?.syncVersion ?? prior.serverSyncVersion ?? 0,
                            conflictingFields: try record.differingFields(from: projection, allowed: Record.type.conflictFields)
                                .mergingConflictFields(prior.editorConflictFields)
                        )
                    }
                    // A dirty record against this exact baseline keeps its edit and can use this base.
                } else {
                    let local = Record.makeLocal(id: id)
                    try record.apply(to: local)
                    context.insert(local)
                }
                state[Record.type, stableId] = entry
            }
            for id in locals.keys {
                guard let uuid = UUID(uuidString: id), !unavailableIDs.contains(uuid) else { continue }
                var entry = absentEntry(state[Record.type, id])
                if removedIDs.contains(uuid) { entry.localDeletionBaseSyncVersion = entry.localDeletionBaseSyncVersion ?? 0 }
                state[Record.type, id] = entry
            }
            if context.hasChanges { try context.save() }
        } catch {
            context.rollback()
            throw error
        }
        try store.save(state)
    }

    static func absentEntry(
        _ prior: WebCDLDeviceRecordSyncState.Entry?
    ) -> WebCDLDeviceRecordSyncState.Entry {
        var entry = prior ?? .init()
        let serverVersion = entry.serverSyncVersion ?? 0
        let acceptedVersion = entry.acceptedBaseline?.syncVersion ?? 0
        let knownVersion = entry.needsFullPull == .unconfirmedBatch && serverVersion <= 0
            ? acceptedVersion : serverVersion
        if knownVersion <= 0 { entry.wasRestored = nil }
        // The list omits soft-deleted rows. Preserve reviews and hold unexplained
        // disappearances. A base-zero create still cannot replace a tombstone.
        if entry.needsReview?.code != .backendDeleted {
            if let review = entry.needsReview {
                entry.needsReview = .init(
                    code: review.code,
                    clientBaseSyncVersion: review.clientBaseSyncVersion,
                    conflictingFields: ["deletedAt"]
                )
            } else if entry.wasRestored == true || entry.needsFullPull == .unconfirmedBatch ||
                        (entry.needsFullPull != .unknownBaseVersion && knownVersion > 0) {
                entry.needsReview = .init(
                    code: .syncConflict, clientBaseSyncVersion: knownVersion, conflictingFields: ["deletedAt"]
                )
            }
        }
        if entry.needsReview != nil, entry.needsFullPull == .unconfirmedBatch || entry.submission != nil {
            entry.preserveLocalEdit = true
        }
        entry.submission = nil
        entry.needsFullPull = nil
        entry.reviewedServerFingerprint = nil
        entry.reviewedLocalFingerprint = nil
        entry.reviewedLocalUpdatedAt = nil
        if entry.needsReview == nil {
            entry.serverSyncVersion = 0
            entry.acceptedBaseline = nil
            entry.preserveLocalEdit = nil
            entry.editorConflictFields = nil
        }
        return entry
    }

    /// The reviewed entry comes from the sidecar displayed by the caller. Re-read the
    /// clinic row before accepting either choice, then use its version for the next push.
    @discardableResult
    static func resolve<Record: WebCDLPullableRecord>(
        _ resolution: Resolution,
        stableId: UUID,
        reviewed: WebCDLDeviceRecordSyncState.Entry,
        fetch: () async throws -> WebCDLDeviceRecordList<Record>?,
        store: WebCDLSyncStateStore,
        in context: ModelContext,
        canResolve: @MainActor () -> Bool = { true }
    ) async throws -> Bool {
        let generation = store.clinicGeneration
        let sidecar = store.deviceRecordStore
        let id = stableId.uuidString.lowercased()
        guard canApply(store, generation: generation), canResolve(),
              reviewed.needsReview?.code == .syncConflict, reviewed.needsFullPull == nil,
              let fingerprint = reviewed.reviewedServerFingerprint,
              let localFingerprint = reviewed.reviewedLocalFingerprint,
              WebCDLDeviceRecordSyncStateStore.beginOperation(scope: sidecar.sessionScope) else { return false }
        defer { WebCDLDeviceRecordSyncStateStore.endOperation(scope: sidecar.sessionScope) }

        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        guard let before = try context.fetch(FetchDescriptor<Record.Local>()).first(where: {
            Record.projection(of: $0, formatter: formatter).id == id
        }), Record.projection(of: before, formatter: formatter).projectionFingerprint() == localFingerprint,
           reviewed.reviewedLocalUpdatedAt.map({ $0 == before.updatedAt }) ?? true else { return false }
        let localUpdatedAt = before.updatedAt
        guard let list = try await fetch(), canApply(store, generation: generation), canResolve() else { return false }

        var state = try sidecar.load()
        guard state[Record.type, id] == reviewed,
              let row = try realRows(list.rows, formatter: formatter).live[stableId],
              row.sync.syncVersion == reviewed.serverSyncVersion,
              row.record.projectionFingerprint() == fingerprint,
              let local = try context.fetch(FetchDescriptor<Record.Local>()).first(where: {
                  Record.projection(of: $0, formatter: formatter).id == id
              }),
              local.updatedAt == localUpdatedAt,
              Record.projection(of: local, formatter: formatter).projectionFingerprint() == localFingerprint else {
            return false
        }
        if resolution == .useClinicCopy {
            if context.hasChanges { try context.save() }
            do {
                try row.record.apply(to: local)
                try context.save()
            } catch {
                context.rollback()
                throw error
            }
        }
        state[Record.type, id] = .init(
            serverSyncVersion: row.sync.syncVersion,
            acceptedBaseline: .init(syncVersion: row.sync.syncVersion, fingerprint: fingerprint)
        )
        try sidecar.save(state)
        return true
    }

    /// The caller captures the complete local revision when showing confirmation.
    /// A successful, current clinic list must still omit the selected versioned record.
    @discardableResult
    static func resolveDeleted<Record: WebCDLPullableRecord>(
        _ resolution: DeletedResolution,
        stableId: UUID,
        reviewed: WebCDLDeviceRecordSyncState.Entry,
        reviewedLocalRevision: DeviceRecordRemovalRevision,
        fetch: () async throws -> WebCDLDeviceRecordList<Record>?,
        store: WebCDLSyncStateStore,
        in context: ModelContext,
        canResolve: @MainActor () -> Bool = { true }
    ) async throws -> Bool {
        let generation = store.clinicGeneration
        let sidecar = store.deviceRecordStore
        let id = stableId.uuidString.lowercased()
        guard canApply(store, generation: generation), canResolve(), reviewed.needsFullPull == nil,
              let review = reviewed.needsReview,
              review.code == .backendDeleted ||
                (review.code == .syncConflict && review.conflictingFields == ["deletedAt"]),
              WebCDLDeviceRecordSyncStateStore.beginOperation(scope: sidecar.sessionScope) else { return false }
        defer { WebCDLDeviceRecordSyncStateStore.endOperation(scope: sidecar.sessionScope) }

        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        func currentLocal() throws -> Record.Local? {
            guard let local = try context.fetch(FetchDescriptor<Record.Local>()).first(where: {
                Record.projection(of: $0, formatter: formatter).id == id
            }), try Record.removalRevision(of: local, in: context) == reviewedLocalRevision else { return nil }
            return local
        }

        let initialState = try sidecar.load()
        guard initialState[Record.type, id] == reviewed, try currentLocal() != nil else { return false }
        guard let list = try await fetch(), canApply(store, generation: generation), canResolve() else { return false }
        let (live, unavailableIDs) = try realRows(list.rows, formatter: formatter)
        var state = try sidecar.load()
        guard live[stableId] == nil, !unavailableIDs.contains(stableId), state[Record.type, id] == reviewed,
              let local = try currentLocal() else { return false }

        if context.hasChanges { try context.save() }
        do {
            switch resolution {
            case .removeFromPhone:
                try Record.removeLocal(local, backendScope: store.deviceRecordBackendScope, in: context)
            case .keepOnPhoneAsNew:
                DeviceRecordLocalDeletion.record(Record.type, id: stableId, backendScope: store.deviceRecordBackendScope, in: context)
                try Record.renewLocalID(local, in: context)
            }
            try context.save()
        } catch {
            context.rollback()
            throw error
        }

        state[Record.type, id] = nil
        try sidecar.save(state)
        return true
    }
}

extension WebCDLPatientRecord: WebCDLPullableRecord {
    static var type: WebCDLDeviceRecordType { .patient }

    static func projection(of local: Patient, formatter: ISO8601DateFormatter) -> Self {
        WebCDLDeviceRecordPushService.projection(of: local, formatter: formatter)
    }

    static func makeLocal(id: UUID) -> Patient { Patient(id: id, firstName: "", lastName: "") }

    static func removalRevision(of local: Patient, in context: ModelContext) throws -> DeviceRecordRemovalRevision {
        try local.removalRevision(in: context)
    }

    static func removeLocal(_ local: Patient, backendScope: String, in context: ModelContext) throws {
        try local.deleteFromPhone(in: context, backendScope: backendScope)
    }

    static func renewLocalID(_ local: Patient, in context: ModelContext) throws {
        let oldID = local.id
        let newID = UUID()
        // These links use the app UUID, so they must follow the retained phone copy.
        for task in try context.fetch(FetchDescriptor<TaskItem>()) where task.patientID == oldID {
            task.patientID = newID
            task.updatedAt = .now
        }
        for note in try context.fetch(FetchDescriptor<CaseNote>()) where note.patientID == oldID {
            note.patientID = newID
        }
        for appointment in try context.fetch(FetchDescriptor<Appointment>()) where appointment.patientID == oldID {
            appointment.patientID = newID
        }
        for row in try context.fetch(FetchDescriptor<LabWorkLog>()) where row.patientRecordID == oldID {
            row.patientRecordID = newID
        }
        for record in try context.fetch(FetchDescriptor<CaseRecord>()) where record.patientID == oldID {
            record.patientID = newID
        }
        local.id = newID
    }

    mutating func normalize(formatter: ISO8601DateFormatter) throws {
        id = id.lowercased()
        guard RiskLevel(rawValue: riskLevel) != nil,
              !displayKey.isEmpty, displayKey.count <= 120, Patient.isValidLast4(last4) else { throw WebCDLSyncError.invalidResponse }
    }

    func acceptMatching(local: Patient) {
        if local.clinicDisplayKey != displayKey {
            local.clinicDisplayKey = displayKey
        }
    }

    func apply(to local: Patient) throws {
        guard Patient.isValidLast4(last4) else { throw WebCDLSyncError.invalidResponse }
        local.clinicDisplayKey = displayKey
        local.last4 = last4
        local.risk = riskLevel
        local.createdAt = try Self.date(createdAt)
        local.updatedAt = try Self.date(updatedAt)
    }
}

extension WebCDLTaskItemRecord: WebCDLPullableRecord {
    static var type: WebCDLDeviceRecordType { .taskItem }

    static func projection(of local: TaskItem, formatter: ISO8601DateFormatter) -> Self {
        WebCDLDeviceRecordPushService.projection(of: local, formatter: formatter)
    }

    static func makeLocal(id: UUID) -> TaskItem { TaskItem(id: id, title: "Clinic task") }

    static func removalRevision(of local: TaskItem, in context: ModelContext) throws -> DeviceRecordRemovalRevision {
        try local.removalRevision()
    }

    static func removeLocal(_ local: TaskItem, backendScope: String, in context: ModelContext) throws {
        local.deleteFromPhone(in: context, backendScope: backendScope)
    }

    static func renewLocalID(_ local: TaskItem, in context: ModelContext) throws {
        local.id = UUID()
    }

    mutating func normalize(formatter: ISO8601DateFormatter) throws {
        id = id.lowercased()
        guard TaskStatus(rawValue: status) != nil,
              patientId.map({ UUID(uuidString: $0) != nil }) ?? true else { throw WebCDLSyncError.invalidResponse }
        patientId = patientId?.lowercased()
        dueDate = try Self.optionalDate(dueDate).map { formatter.string(from: $0) }
    }

    func apply(to local: TaskItem) throws {
        local.patientID = patientId.flatMap { UUID(uuidString: $0) }
        local.dueDate = try Self.optionalDate(dueDate)
        local.status = status
        local.createdAt = try Self.date(createdAt)
        local.updatedAt = try Self.date(updatedAt)
    }
}

extension WebCDLOperationalAssetRecord: WebCDLPullableRecord {
    static var type: WebCDLDeviceRecordType { .operationalAsset }

    static func projection(of local: OperationalAsset, formatter: ISO8601DateFormatter) -> Self {
        WebCDLDeviceRecordPushService.projection(of: local, formatter: formatter)
    }

    static func makeLocal(id: UUID) -> OperationalAsset { OperationalAsset(id: id, name: "Clinic asset", category: .other) }

    static func removalRevision(of local: OperationalAsset, in context: ModelContext) throws -> DeviceRecordRemovalRevision {
        try local.removalRevision()
    }

    static func removeLocal(_ local: OperationalAsset, backendScope: String, in context: ModelContext) throws {
        local.deleteFromPhone(in: context, backendScope: backendScope)
    }

    static func renewLocalID(_ local: OperationalAsset, in context: ModelContext) throws {
        local.id = UUID()
    }

    mutating func normalize(formatter: ISO8601DateFormatter) throws {
        id = id.lowercased()
        installedAt = try Self.optionalDate(installedAt).map { formatter.string(from: $0) }
        calibrationDueAt = try Self.optionalDate(calibrationDueAt).map { formatter.string(from: $0) }
        preventiveMaintenanceDueAt = try Self.optionalDate(preventiveMaintenanceDueAt).map { formatter.string(from: $0) }
        serviceFollowUpAt = try Self.optionalDate(serviceFollowUpAt).map { formatter.string(from: $0) }
        warrantyExpiresAt = try Self.optionalDate(warrantyExpiresAt).map { formatter.string(from: $0) }
        licenseRenewsAt = try Self.optionalDate(licenseRenewsAt).map { formatter.string(from: $0) }
        recordReviewDueAt = try Self.optionalDate(recordReviewDueAt).map { formatter.string(from: $0) }
    }

    func apply(to local: OperationalAsset) throws {
        local.templateKey = templateKey
        local.name = name
        local.categoryKey = categoryKey
        local.statusKey = statusKey
        local.manufacturer = manufacturer
        local.modelName = modelName
        local.serialNumber = serialNumber
        local.assetTag = assetTag
        local.location = location
        local.systemURL = systemURL
        local.vendorName = vendorName
        local.installedAt = try Self.optionalDate(installedAt)
        local.calibrationDueAt = try Self.optionalDate(calibrationDueAt)
        local.preventiveMaintenanceDueAt = try Self.optionalDate(preventiveMaintenanceDueAt)
        local.serviceFollowUpAt = try Self.optionalDate(serviceFollowUpAt)
        local.warrantyExpiresAt = try Self.optionalDate(warrantyExpiresAt)
        local.licenseRenewsAt = try Self.optionalDate(licenseRenewsAt)
        local.recordReviewDueAt = try Self.optionalDate(recordReviewDueAt)
        local.serviceTicketReference = serviceTicketReference
        local.repeatedIssueCount = repeatedIssueCount
        local.createdAt = try Self.date(createdAt)
        local.updatedAt = try Self.date(updatedAt)
    }
}
