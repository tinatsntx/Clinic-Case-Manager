import Foundation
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

protocol WebCDLDeviceRecordPullClienting {
    func fetchPatients() async throws -> [WebCDLDeviceRecordPullRow<WebCDLPatientRecord>]?
    func fetchTaskItems() async throws -> [WebCDLDeviceRecordPullRow<WebCDLTaskItemRecord>]?
    func fetchOperationalAssets() async throws -> [WebCDLDeviceRecordPullRow<WebCDLOperationalAssetRecord>]?
}

protocol WebCDLPullableRecord: WebCDLDeviceRecordProjection, Decodable {
    associatedtype Local: PersistentModel
    static var type: WebCDLDeviceRecordType { get }
    static func projection(of local: Local, formatter: ISO8601DateFormatter) -> Self
    static func makeLocal(id: UUID) -> Local
    mutating func normalize(formatter: ISO8601DateFormatter) throws
    func apply(to local: Local) throws
}

extension WebCDLPullableRecord {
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

    static func refresh(
        client: WebCDLDeviceRecordPullClienting,
        store: WebCDLSyncStateStore,
        in context: ModelContext,
        generation: String?
    ) async {
        let sidecar = store.deviceRecordStore
        guard canApply(store, generation: generation),
              WebCDLDeviceRecordSyncStateStore.beginOperation(scope: sidecar.sessionScope) else { return }
        defer { WebCDLDeviceRecordSyncStateStore.endOperation(scope: sidecar.sessionScope) }

        await refreshType(fetch: client.fetchPatients, store: store, generation: generation, in: context)
        await refreshType(fetch: client.fetchTaskItems, store: store, generation: generation, in: context)
        await refreshType(fetch: client.fetchOperationalAssets, store: store, generation: generation, in: context)
    }

    private static func refreshType<Record: WebCDLPullableRecord>(
        fetch: () async throws -> [WebCDLDeviceRecordPullRow<Record>]?,
        store: WebCDLSyncStateStore,
        generation: String?,
        in context: ModelContext
    ) async {
        guard canApply(store, generation: generation) else { return }
        do {
            guard let rows = try await fetch(), canApply(store, generation: generation) else { return }
            try apply(rows, store: store.deviceRecordStore, in: context)
        } catch {
            // Optional endpoints have independent feature gates and failures.
        }
    }

    private static func canApply(_ store: WebCDLSyncStateStore, generation: String?) -> Bool {
        !Task.isCancelled && store.isCurrentClinicScope && store.clinicGeneration == generation
    }

    private static func realRows<Record: WebCDLPullableRecord>(
        _ rows: [WebCDLDeviceRecordPullRow<Record>],
        formatter: ISO8601DateFormatter
    ) throws -> (live: [UUID: WebCDLDeviceRecordPullRow<Record>], fallbackIDs: Set<UUID>) {
        var live: [UUID: WebCDLDeviceRecordPullRow<Record>] = [:]
        var fallbackIDs: Set<UUID> = []
        for var row in rows {
            let id = row.sync.stableId
            guard row.contractVersion == 1, row.recordType == Record.type.rawValue,
                  UUID(uuidString: row.record.id) == id, row.sync.deletedAt == nil else {
                throw WebCDLSyncError.invalidResponse
            }
            if Record.type == .patient, row.sync.syncVersion == 0 {
                fallbackIDs.insert(id)
                continue
            }
            guard row.sync.syncVersion > 0, live[id] == nil else { throw WebCDLSyncError.invalidResponse }
            _ = try Record.date(row.record.createdAt)
            _ = try Record.date(row.record.updatedAt)
            try row.record.normalize(formatter: formatter)
            live[id] = row
        }
        return (live, fallbackIDs)
    }

    private static func apply<Record: WebCDLPullableRecord>(
        _ rows: [WebCDLDeviceRecordPullRow<Record>],
        store: WebCDLDeviceRecordSyncStateStore,
        in context: ModelContext
    ) throws {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let (live, fallbackIDs) = try realRows(rows, formatter: formatter)
        let localRows = try context.fetch(FetchDescriptor<Record.Local>())
        var locals: [String: Record.Local] = [:]
        for local in localRows {
            let id = Record.projection(of: local, formatter: formatter).id
            guard locals.updateValue(local, forKey: id) == nil else { throw WebCDLSyncError.invalidResponse }
        }

        var state = try store.load()
        if context.hasChanges { try context.save() }
        do {
            for (id, row) in live {
                let record = row.record
                let stableId = id.uuidString.lowercased()
                let prior = state[Record.type, stableId] ?? .init()
                guard let fingerprint = record.projectionFingerprint() else { throw WebCDLSyncError.invalidResponse }
                let version = row.sync.syncVersion
                let baseline = WebCDLDeviceRecordSyncState.Entry.Baseline(syncVersion: version, fingerprint: fingerprint)
                var entry = WebCDLDeviceRecordSyncState.Entry(serverSyncVersion: version, acceptedBaseline: baseline)
                if let local = locals.removeValue(forKey: stableId) {
                    let projection = Record.projection(of: local, formatter: formatter)
                    guard let localFingerprint = projection.projectionFingerprint() else { throw WebCDLSyncError.invalidResponse }
                    if localFingerprint != fingerprint {
                        if localFingerprint == prior.acceptedBaseline?.fingerprint {
                            try record.apply(to: local)
                        } else if prior.needsReview != nil || prior.acceptedBaseline != baseline {
                            entry.acceptedBaseline = prior.acceptedBaseline
                            entry.reviewedServerFingerprint = fingerprint
                            entry.reviewedLocalFingerprint = localFingerprint
                            entry.needsReview = .init(
                                code: .syncConflict,
                                clientBaseSyncVersion: prior.needsReview?.clientBaseSyncVersion ??
                                    prior.acceptedBaseline?.syncVersion ?? prior.serverSyncVersion ?? 0,
                                conflictingFields: try record.differingFields(from: projection, allowed: Record.type.conflictFields)
                            )
                        }
                        // A dirty record against this exact baseline keeps its edit and can use this base.
                    }
                } else {
                    let local = Record.makeLocal(id: id)
                    try record.apply(to: local)
                    context.insert(local)
                }
                state[Record.type, stableId] = entry
            }
            for id in locals.keys {
                guard let uuid = UUID(uuidString: id), !fallbackIDs.contains(uuid) else { continue }
                state[Record.type, id] = absentEntry(state[Record.type, id])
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
        // The list omits soft-deleted rows. Preserve reviews and hold unexplained
        // disappearances. A base-zero create still cannot replace a tombstone.
        if entry.needsReview == nil, entry.needsFullPull == nil,
           let version = entry.serverSyncVersion, version > 0 {
            entry.needsReview = .init(code: .syncConflict, clientBaseSyncVersion: version, conflictingFields: ["deletedAt"])
        }
        entry.needsFullPull = nil
        entry.reviewedServerFingerprint = nil
        entry.reviewedLocalFingerprint = nil
        if entry.needsReview == nil {
            entry.serverSyncVersion = 0
            entry.acceptedBaseline = nil
        } else if entry.needsReview?.code != .backendDeleted {
            entry.serverSyncVersion = nil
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
        fetch: () async throws -> [WebCDLDeviceRecordPullRow<Record>]?,
        store: WebCDLSyncStateStore,
        in context: ModelContext
    ) async throws -> Bool {
        let generation = store.clinicGeneration
        let sidecar = store.deviceRecordStore
        let id = stableId.uuidString.lowercased()
        guard canApply(store, generation: generation),
              reviewed.needsReview?.code == .syncConflict, reviewed.needsFullPull == nil,
              let fingerprint = reviewed.reviewedServerFingerprint,
              let localFingerprint = reviewed.reviewedLocalFingerprint,
              WebCDLDeviceRecordSyncStateStore.beginOperation(scope: sidecar.sessionScope) else { return false }
        defer { WebCDLDeviceRecordSyncStateStore.endOperation(scope: sidecar.sessionScope) }

        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        guard let before = try context.fetch(FetchDescriptor<Record.Local>()).first(where: {
            Record.projection(of: $0, formatter: formatter).id == id
        }), Record.projection(of: before, formatter: formatter).projectionFingerprint() == localFingerprint,
           let rows = try await fetch(), canApply(store, generation: generation) else { return false }

        var state = try sidecar.load()
        guard state[Record.type, id] == reviewed,
              let row = try realRows(rows, formatter: formatter).live[stableId],
              row.sync.syncVersion == reviewed.serverSyncVersion,
              row.record.projectionFingerprint() == fingerprint,
              let local = try context.fetch(FetchDescriptor<Record.Local>()).first(where: {
                  Record.projection(of: $0, formatter: formatter).id == id
              }),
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
}

extension WebCDLPatientRecord: WebCDLPullableRecord {
    static var type: WebCDLDeviceRecordType { .patient }

    static func projection(of local: Patient, formatter: ISO8601DateFormatter) -> Self {
        WebCDLDeviceRecordPushService.projection(of: local, formatter: formatter)
    }

    static func makeLocal(id: UUID) -> Patient { Patient(id: id, firstName: "", lastName: "") }

    mutating func normalize(formatter: ISO8601DateFormatter) throws {
        id = id.lowercased()
        guard RiskLevel(rawValue: riskLevel) != nil,
              !displayKey.isEmpty, displayKey.count <= 120, !last4.isEmpty else { throw WebCDLSyncError.invalidResponse }
    }

    func apply(to local: Patient) throws {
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
