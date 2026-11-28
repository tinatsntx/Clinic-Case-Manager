import Foundation

struct DeviceRecordEditorRevision: Equatable {
    let id: UUID
    let updatedAt: Date
    let fingerprint: String?

    init(_ local: some WebCDLDeviceRecordLocal, projection: some WebCDLDeviceRecordProjection) {
        id = local.id
        updatedAt = local.updatedAt
        fingerprint = projection.projectionFingerprint()
    }
}

struct DeviceRecordEditorMerge {
    let hasConcurrentChanges: Bool
    private(set) var conflictFields: [String] = []

    init(hasConcurrentChanges: Bool) {
        self.hasConcurrentChanges = hasConcurrentChanges
    }

    mutating func value<Value: Equatable>(opened: Value, current: Value, draft: Value, field: String) -> Value {
        guard draft != opened else { return current }
        if hasConcurrentChanges && current != opened && current != draft {
            conflictFields.append(field)
        }
        return draft
    }

    @MainActor
    static func recordReview(
        _ fields: [String], for local: some WebCDLDeviceRecordLocal, type: WebCDLDeviceRecordType,
        in store: WebCDLDeviceRecordSyncStateStore = WebCDLSyncStateStore.currentClinicStore().deviceRecordStore
    ) throws {
        guard !fields.isEmpty else { return }
        var state = try store.load()
        let id = local.id.uuidString
        guard var entry = state[type, id],
              (entry.serverSyncVersion ?? 0) > 0 || entry.acceptedBaseline != nil else { return }
        entry.editorConflictFields = fields.mergingConflictFields(entry.editorConflictFields)
        if entry.needsReview?.conflictingFields != ["deletedAt"] {
            let base = entry.needsReview?.clientBaseSyncVersion ??
                entry.acceptedBaseline?.syncVersion ?? entry.serverSyncVersion ?? 0
            entry.needsReview = .init(
                code: entry.needsReview?.code ?? .syncConflict,
                clientBaseSyncVersion: base,
                conflictingFields: fields.mergingConflictFields(entry.needsReview?.conflictingFields)
            )
        }
        entry.preserveLocalEdit = true
        entry.reviewedLocalUpdatedAt = local.updatedAt
        // Any prior confirmation was rendered against a different local revision.
        entry.reviewedLocalFingerprint = nil
        entry.reviewedServerFingerprint = nil
        state[type, id] = entry
        try store.save(state)
    }
}

extension Array where Element == String {
    func mergingConflictFields(_ other: [String]?) -> [String] {
        Array(Set(self).union(other ?? [])).sorted()
    }
}
