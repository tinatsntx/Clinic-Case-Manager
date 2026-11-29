import Foundation
import SwiftData

enum WebCDLDeviceRecordType: String, CaseIterable {
    case doctorContact, patient, taskItem, operationalAsset

    var conflictFields: Set<String> {
        switch self {
        case .doctorContact:
            return ["doctorDisplayName", "emailTo", "emailCC", "sendDailyReport", "preferredTimezone", "deletedAt"]
        case .patient:
            return ["last4", "riskLevel", "displayKey", "deletedAt"]
        case .taskItem:
            return ["patientId", "dueDate", "status", "deletedAt"]
        case .operationalAsset:
            return [
                "templateKey", "name", "categoryKey", "statusKey", "manufacturer", "modelName",
                "serialNumber", "assetTag", "location", "systemURL", "vendorName", "installedAt",
                "calibrationDueAt", "preventiveMaintenanceDueAt", "serviceFollowUpAt",
                "warrantyExpiresAt", "licenseRenewsAt", "recordReviewDueAt", "serviceTicketReference",
                "repeatedIssueCount", "deletedAt"
            ]
        }
    }
}

protocol WebCDLDeviceRecordLocal: PersistentModel where ID == UUID {
    var updatedAt: Date { get }
}

extension Patient: WebCDLDeviceRecordLocal {}
extension TaskItem: WebCDLDeviceRecordLocal {}
extension OperationalAsset: WebCDLDeviceRecordLocal {}
extension DoctorContact: WebCDLDeviceRecordLocal {}

struct WebCDLDeviceRecordSyncState: Codable, Equatable {
    struct Entry: Codable, Equatable {
        enum LegacyContactField: String, Codable {
            case phone, practice
        }

        struct Baseline: Codable, Equatable {
            let syncVersion: Int
            let fingerprint: String
        }

        struct Conflict: Codable, Equatable {
            let code: WebCDLDeviceRecordBatchResponse.Conflict.Code
            let clientBaseSyncVersion: Int
            let conflictingFields: [String]
        }

        enum PullReason: String, Codable {
            case unknownBaseVersion
            case unconfirmedBatch
        }

        // nil means the base is unknown. Zero requires a pull that confirmed absence.
        var serverSyncVersion: Int?
        var acceptedBaseline: Baseline?
        var wasRestored: Bool?
        var needsReview: Conflict?
        // Local schema failures can coexist with a clinic conflict.
        var invalidPushFields: [String]?
        var needsFullPull: PullReason?
        var reviewedServerFingerprint: String?
        var reviewedLocalFingerprint: String?
        // The known clinic version when a previously tracked record disappeared from the phone.
        var localDeletionBaseSyncVersion: Int?
        var submission: Submission?
        var preserveLocalEdit: Bool?
        var reviewedLocalUpdatedAt: Date?
        var editorConflictFields: [String]?
        // Phone fields a legacy contact push could not carry, retained while the clinic has no matching value.
        var legacyContactOmittedFields: [LegacyContactField]?

        struct Submission: Codable, Equatable {
            let fingerprint: String
            let updatedAt: Date
        }

        func editedAfterSubmission(fingerprint: String, updatedAt: Date) -> Bool {
            guard let submission else { return false }
            return updatedAt != submission.updatedAt ||
                (fingerprint != acceptedBaseline?.fingerprint && fingerprint != submission.fingerprint)
        }
    }

    private var records: [String: [String: Entry]] = [:]

    subscript(type: WebCDLDeviceRecordType, stableId: String) -> Entry? {
        get { records[type.rawValue]?[stableId.lowercased()] }
        set { records[type.rawValue, default: [:]][stableId.lowercased()] = newValue }
    }

    func entries(for type: WebCDLDeviceRecordType) -> [String: Entry] {
        records[type.rawValue] ?? [:]
    }

    func mayHaveClinicCopy(_ type: WebCDLDeviceRecordType, id: UUID) -> Bool {
        guard let entry = self[type, id.uuidString] else { return false }
        return (entry.serverSyncVersion ?? 0) > 0 || (entry.acceptedBaseline?.syncVersion ?? 0) > 0 ||
            entry.submission != nil || entry.needsFullPull == .unconfirmedBatch
    }

    func pushBase(for type: WebCDLDeviceRecordType, stableId: String, fingerprint: String) -> Int? {
        guard let entry = self[type, stableId],
              entry.wasRestored != true, entry.needsReview == nil, entry.needsFullPull == nil, entry.localDeletionBaseSyncVersion == nil,
              let version = entry.serverSyncVersion, version >= 0 else { return nil }
        if entry.acceptedBaseline == Entry.Baseline(syncVersion: version, fingerprint: fingerprint) {
            return nil
        }
        return version
    }
}

final class WebCDLDeviceRecordSyncStateStore {
    @MainActor private static var activeScopes: Set<String> = []

    @MainActor
    static func beginOperation(scope: String) -> Bool { activeScopes.insert(scope).inserted }

    @MainActor
    static func endOperation(scope: String) { activeScopes.remove(scope) }

    private let defaults: UserDefaults
    private let key: String

    var sessionScope: String { key }

    private var pushRejectionsKey: String { "\(key).pushRejections" }

    func recordPushRejection(for type: WebCDLDeviceRecordType, rejected: Bool) {
        var types = Set(defaults.stringArray(forKey: pushRejectionsKey) ?? [])
        if rejected {
            guard types.insert(type.rawValue).inserted else { return }
        } else {
            guard types.remove(type.rawValue) != nil else { return }
        }
        defaults.set(types.sorted(), forKey: pushRejectionsKey)
    }

    func pushRejectionMessages() -> [String] {
        let types = Set(defaults.stringArray(forKey: pushRejectionsKey) ?? [])
        return WebCDLDeviceRecordType.allCases.filter { types.contains($0.rawValue) }.compactMap { type in
            switch type {
            case .patient: return "The clinic rejected a patient push."
            case .taskItem: return "The clinic rejected a task push."
            case .operationalAsset: return "The clinic rejected an equipment push."
            case .doctorContact: return nil
            }
        }
    }

    convenience init(
        defaults: UserDefaults = .standard,
        backendIdentifier: String,
        accountIdentifier: String
    ) {
        self.init(
            defaults: defaults,
            caseStateKey: WebCDLSyncStateStore.storageKey(
                backendIdentifier: backendIdentifier,
                accountIdentifier: accountIdentifier
            )
        )
    }

    init(defaults: UserDefaults, caseStateKey: String) {
        self.defaults = defaults
        key = "\(caseStateKey).deviceRecords.v1"
    }

    func clear() {
        defaults.removeObject(forKey: key)
        defaults.removeObject(forKey: pushRejectionsKey)
    }

    func load() throws -> WebCDLDeviceRecordSyncState {
        guard let data = defaults.data(forKey: key) else { return WebCDLDeviceRecordSyncState() }
        // An unreadable sidecar (corrupt, or written by a newer build) must not fail every sync.
        // Starting empty is safe: no record has a known base, so nothing is pushed until a pull
        // establishes one.
        return (try? JSONDecoder().decode(WebCDLDeviceRecordSyncState.self, from: data)) ?? WebCDLDeviceRecordSyncState()
    }

    func save(_ state: WebCDLDeviceRecordSyncState) throws {
        defaults.set(try JSONEncoder().encode(state), forKey: key)
    }
}

/// Stored with the local data so account changes and disconnect cannot erase a phone removal.
@Model
final class DeviceRecordLocalDeletion {
    var recordType: String?
    var stableID: UUID?
    var backendScope: String?
    var caseIdentity: String?

    init(recordType: String? = nil, stableID: UUID? = nil, backendScope: String? = nil, caseIdentity: String? = nil) {
        self.recordType = recordType
        self.stableID = stableID
        self.backendScope = backendScope
        self.caseIdentity = caseIdentity
    }

    static func record(_ type: WebCDLDeviceRecordType, id: UUID, backendScope: String, in context: ModelContext) {
        context.insert(DeviceRecordLocalDeletion(recordType: type.rawValue, stableID: id, backendScope: backendScope))
    }

    static func removedIDs(
        for type: WebCDLDeviceRecordType, backendScope: String, in context: ModelContext
    ) throws -> Set<UUID> {
        let recordType = type.rawValue
        let scope: String? = backendScope
        let kind: String? = recordType
        let descriptor = FetchDescriptor<DeviceRecordLocalDeletion>(predicate: #Predicate {
            $0.backendScope == scope && $0.recordType == kind
        })
        return Set(try context.fetch(descriptor).compactMap(\.stableID))
    }
}

extension TaskItem {
    func deleteFromPhone(in context: ModelContext, backendScope: String) {
        DeviceRecordLocalDeletion.record(.taskItem, id: id, backendScope: backendScope, in: context)
        context.delete(self)
    }
}

extension OperationalAsset {
    func deleteFromPhone(in context: ModelContext, backendScope: String) {
        DeviceRecordLocalDeletion.record(.operationalAsset, id: id, backendScope: backendScope, in: context)
        context.delete(self)
    }
}
