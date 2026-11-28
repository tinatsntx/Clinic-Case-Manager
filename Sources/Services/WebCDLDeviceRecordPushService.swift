import CryptoKit
import Foundation
import SwiftData

// MARK: - Protocol

protocol WebCDLDeviceRecordPushClienting {
    func postDoctorContactBatch(_ request: WebCDLDoctorContactBatchRequest) async throws -> WebCDLDoctorContactBatchResponse
    func postPendingReviewBatch(_ request: WebCDLPendingReviewBatchRequest) async throws -> WebCDLPendingReviewBatchResponse
    func postPatientBatch(_ request: WebCDLPatientBatchRequest) async throws -> WebCDLPatientBatchResponse
    func postTaskItemBatch(_ request: WebCDLTaskItemBatchRequest) async throws -> WebCDLTaskItemBatchResponse
    func postOperationalAssetBatch(_ request: WebCDLOperationalAssetBatchRequest) async throws -> WebCDLOperationalAssetBatchResponse
}

struct WebCDLDeviceRecordBatchResponse: Decodable, Equatable {
    struct Accepted: Decodable, Equatable {
        enum Status: String, Decodable {
            case upserted, unchanged
        }

        let stableId: String
        let syncVersion: Int
        let status: Status

        func matches(base: Int) -> Bool {
            guard syncVersion > 0 else { return false }
            switch status {
            case .upserted: return syncVersion > base
            case .unchanged: return syncVersion == base
            }
        }
    }

    struct Conflict: Decodable, Equatable {
        enum Code: String, Codable {
            case syncConflict = "sync_conflict"
            case backendDeleted = "backend_deleted"
        }

        let stableId: String
        let code: Code
        let serverSyncVersion: Int
        let clientBaseSyncVersion: Int
        let conflictingFields: [String]
    }

    struct Rejected: Decodable, Equatable {
        enum Reason: String, Decodable {
            case unknownBaseVersion = "unknown_base_version"
            case duplicateStableId = "duplicate_stable_id"
        }

        let stableId: String
        let error: Reason
    }

    let upserted: Int
    let accepted: [Accepted]?
    let conflicts: [Conflict]
    let rejected: [Rejected]
    let routeUnavailable: Bool

    static let disabledRoute = Self(upserted: 0, routeUnavailable: true)

    private enum CodingKeys: String, CodingKey {
        case upserted, accepted, conflicts, rejected
    }

    init(
        upserted: Int,
        accepted: [Accepted]? = nil,
        conflicts: [Conflict] = [],
        rejected: [Rejected] = [],
        routeUnavailable: Bool = false
    ) {
        self.upserted = upserted
        self.accepted = accepted
        self.conflicts = conflicts
        self.rejected = rejected
        self.routeUnavailable = routeUnavailable
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        if container.contains(.accepted) {
            upserted = try container.decode(Int.self, forKey: .upserted)
            accepted = try container.decode([Accepted].self, forKey: .accepted)
            conflicts = try container.decode([Conflict].self, forKey: .conflicts)
            rejected = try container.decode([Rejected].self, forKey: .rejected)
        } else {
            upserted = try container.decodeIfPresent(Int.self, forKey: .upserted) ?? 0
            accepted = nil
            conflicts = []
            rejected = []
        }
        routeUnavailable = false
    }
}

protocol WebCDLDeviceRecordProjection: Encodable {
    var id: String { get }
    var createdAt: String { get set }
    var updatedAt: String { get set }
}

extension WebCDLDeviceRecordProjection {
    func projectionFingerprint() -> String? {
        var projection = self
        projection.createdAt = ""
        projection.updatedAt = ""
        guard let data = try? WebCDLSyncCoding.makeEncoder().encode(projection) else { return nil }
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }
}

protocol WebCDLDeviceRecordEnvelope: Encodable {
    associatedtype Record: WebCDLDeviceRecordProjection
    var record: Record { get }
    var baseSyncVersion: Int { get }
}

// MARK: - DoctorContact batch models

struct WebCDLDoctorContactRecord: WebCDLDeviceRecordProjection, Equatable {
    var id: String
    var doctorDisplayName: String
    var emailTo: String
    var emailCC: String?
    var sendDailyReport: Bool
    var preferredTimezone: String?
    var createdAt: String
    var updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case doctorDisplayName
        case emailTo
        case emailCC
        case sendDailyReport
        case preferredTimezone
        case createdAt
        case updatedAt
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        try container.encode(doctorDisplayName, forKey: .doctorDisplayName)
        try container.encode(emailTo, forKey: .emailTo)
        if let emailCC = emailCC {
            try container.encode(emailCC, forKey: .emailCC)
        } else {
            try container.encodeNil(forKey: .emailCC)
        }
        try container.encode(sendDailyReport, forKey: .sendDailyReport)
        if let preferredTimezone = preferredTimezone {
            try container.encode(preferredTimezone, forKey: .preferredTimezone)
        } else {
            try container.encodeNil(forKey: .preferredTimezone)
        }
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
    }
}

struct WebCDLDoctorContactSyncMeta: Encodable, Equatable {
    var stableId: String
    var syncVersion: Int
    var createdAt: String
    var updatedAt: String
    var baseSyncVersion: Int
    var updateSource: String
    var sourceDeviceId: String?

    enum CodingKeys: String, CodingKey {
        case stableId
        case syncVersion
        case createdAt
        case updatedAt
        case deletedAt
        case lastSyncedAt
        case baseSyncVersion
        case updateSource
        case sourceDeviceId
        case updatedByUserId
        case conflict
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(stableId, forKey: .stableId)
        try container.encode(syncVersion, forKey: .syncVersion)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
        try container.encodeNil(forKey: .deletedAt)
        try container.encodeNil(forKey: .lastSyncedAt)
        try container.encode(baseSyncVersion, forKey: .baseSyncVersion)
        try container.encode(updateSource, forKey: .updateSource)
        if let sourceDeviceId = sourceDeviceId {
            try container.encode(sourceDeviceId, forKey: .sourceDeviceId)
        } else {
            try container.encodeNil(forKey: .sourceDeviceId)
        }
        try container.encodeNil(forKey: .updatedByUserId)
        try container.encodeNil(forKey: .conflict)
    }
}

struct WebCDLDoctorContactEnvelope: WebCDLDeviceRecordEnvelope, Equatable {
    var contractVersion: Int
    var recordType: String
    var record: WebCDLDoctorContactRecord
    var sync: WebCDLDoctorContactSyncMeta
    var baseSyncVersion: Int { sync.baseSyncVersion }
}

struct WebCDLDoctorContactBatchRequest: Encodable, Equatable {
    var doctorContacts: [WebCDLDoctorContactEnvelope]
}

typealias WebCDLDoctorContactBatchResponse = WebCDLDeviceRecordBatchResponse

// MARK: - PendingReview batch models

struct WebCDLPendingReviewItem: Encodable, Equatable {
    var stableId: String
    var conflictingFields: [String]
    var serverSyncVersion: Int?
    var clientBaseSyncVersion: Int?
    var reason: String
    var detectedAt: String?
    var deviceId: String?

    enum CodingKeys: String, CodingKey {
        case stableId
        case conflictingFields
        case serverSyncVersion
        case clientBaseSyncVersion
        case reason
        case detectedAt
        case deviceId
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(stableId, forKey: .stableId)
        try container.encode(conflictingFields, forKey: .conflictingFields)
        if let serverSyncVersion = serverSyncVersion {
            try container.encode(serverSyncVersion, forKey: .serverSyncVersion)
        } else {
            try container.encodeNil(forKey: .serverSyncVersion)
        }
        if let clientBaseSyncVersion = clientBaseSyncVersion {
            try container.encode(clientBaseSyncVersion, forKey: .clientBaseSyncVersion)
        } else {
            try container.encodeNil(forKey: .clientBaseSyncVersion)
        }
        try container.encode(reason, forKey: .reason)
        if let detectedAt = detectedAt {
            try container.encode(detectedAt, forKey: .detectedAt)
        } else {
            try container.encodeNil(forKey: .detectedAt)
        }
        if let deviceId = deviceId {
            try container.encode(deviceId, forKey: .deviceId)
        } else {
            try container.encodeNil(forKey: .deviceId)
        }
    }
}

struct WebCDLPendingReviewBatchRequest: Encodable, Equatable {
    var contractVersion: Int
    var recordType: String
    var deviceId: String
    var capturedAt: String
    var items: [WebCDLPendingReviewItem]
}

struct WebCDLPendingReviewBatchResponse: Decodable, Equatable {
    var replaced: Bool

    enum CodingKeys: String, CodingKey {
        case replaced
    }

    init(replaced: Bool) {
        self.replaced = replaced
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        replaced = try container.decodeIfPresent(Bool.self, forKey: .replaced) ?? false
    }
}

// MARK: - Patient batch models

struct WebCDLPatientRecord: WebCDLDeviceRecordProjection, Decodable, Equatable {
    var id: String
    var last4: String
    var riskLevel: String
    var displayKey: String
    var createdAt: String
    var updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case last4
        case riskLevel
        case displayKey
        case createdAt
        case updatedAt
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        try container.encode(last4, forKey: .last4)
        try container.encode(riskLevel, forKey: .riskLevel)
        try container.encode(displayKey, forKey: .displayKey)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
    }
}

struct WebCDLPatientSyncMeta: Encodable, Equatable {
    var stableId: String
    var syncVersion: Int
    var createdAt: String
    var updatedAt: String
    var baseSyncVersion: Int
    var updateSource: String
    var sourceDeviceId: String?

    enum CodingKeys: String, CodingKey {
        case stableId
        case syncVersion
        case createdAt
        case updatedAt
        case deletedAt
        case lastSyncedAt
        case baseSyncVersion
        case updateSource
        case sourceDeviceId
        case updatedByUserId
        case conflict
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(stableId, forKey: .stableId)
        try container.encode(syncVersion, forKey: .syncVersion)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
        try container.encodeNil(forKey: .deletedAt)
        try container.encodeNil(forKey: .lastSyncedAt)
        try container.encode(baseSyncVersion, forKey: .baseSyncVersion)
        try container.encode(updateSource, forKey: .updateSource)
        if let sourceDeviceId = sourceDeviceId {
            try container.encode(sourceDeviceId, forKey: .sourceDeviceId)
        } else {
            try container.encodeNil(forKey: .sourceDeviceId)
        }
        try container.encodeNil(forKey: .updatedByUserId)
        try container.encodeNil(forKey: .conflict)
    }
}

struct WebCDLPatientEnvelope: WebCDLDeviceRecordEnvelope, Equatable {
    var contractVersion: Int
    var recordType: String
    var record: WebCDLPatientRecord
    var sync: WebCDLPatientSyncMeta
    var baseSyncVersion: Int { sync.baseSyncVersion }
}

struct WebCDLPatientBatchRequest: Encodable, Equatable {
    var patients: [WebCDLPatientEnvelope]
}

typealias WebCDLPatientBatchResponse = WebCDLDeviceRecordBatchResponse

// MARK: - TaskItem batch models

struct WebCDLTaskItemRecord: WebCDLDeviceRecordProjection, Decodable, Equatable {
    var id: String
    var patientId: String?
    var dueDate: String?
    var status: String
    var createdAt: String
    var updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case patientId
        case dueDate
        case status
        case createdAt
        case updatedAt
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        if let patientId = patientId {
            try container.encode(patientId, forKey: .patientId)
        } else {
            try container.encodeNil(forKey: .patientId)
        }
        if let dueDate = dueDate {
            try container.encode(dueDate, forKey: .dueDate)
        } else {
            try container.encodeNil(forKey: .dueDate)
        }
        try container.encode(status, forKey: .status)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
    }
}

struct WebCDLTaskItemSyncMeta: Encodable, Equatable {
    var stableId: String
    var syncVersion: Int
    var createdAt: String
    var updatedAt: String
    var baseSyncVersion: Int
    var updateSource: String
    var sourceDeviceId: String?

    enum CodingKeys: String, CodingKey {
        case stableId
        case syncVersion
        case createdAt
        case updatedAt
        case deletedAt
        case lastSyncedAt
        case baseSyncVersion
        case updateSource
        case sourceDeviceId
        case updatedByUserId
        case conflict
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(stableId, forKey: .stableId)
        try container.encode(syncVersion, forKey: .syncVersion)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
        try container.encodeNil(forKey: .deletedAt)
        try container.encodeNil(forKey: .lastSyncedAt)
        try container.encode(baseSyncVersion, forKey: .baseSyncVersion)
        try container.encode(updateSource, forKey: .updateSource)
        if let sourceDeviceId = sourceDeviceId {
            try container.encode(sourceDeviceId, forKey: .sourceDeviceId)
        } else {
            try container.encodeNil(forKey: .sourceDeviceId)
        }
        try container.encodeNil(forKey: .updatedByUserId)
        try container.encodeNil(forKey: .conflict)
    }
}

struct WebCDLTaskItemEnvelope: WebCDLDeviceRecordEnvelope, Equatable {
    var contractVersion: Int
    var recordType: String
    var record: WebCDLTaskItemRecord
    var sync: WebCDLTaskItemSyncMeta
    var baseSyncVersion: Int { sync.baseSyncVersion }
}

struct WebCDLTaskItemBatchRequest: Encodable, Equatable {
    var taskItems: [WebCDLTaskItemEnvelope]
}

typealias WebCDLTaskItemBatchResponse = WebCDLDeviceRecordBatchResponse

// MARK: - OperationalAsset batch models

struct WebCDLOperationalAssetRecord: WebCDLDeviceRecordProjection, Decodable, Equatable {
    var id: String
    var templateKey: String?
    var name: String
    var categoryKey: String
    var statusKey: String
    var manufacturer: String?
    var modelName: String?
    var serialNumber: String?
    var assetTag: String?
    var location: String?
    var systemURL: String?
    var vendorName: String?
    var installedAt: String?
    var calibrationDueAt: String?
    var preventiveMaintenanceDueAt: String?
    var serviceFollowUpAt: String?
    var warrantyExpiresAt: String?
    var licenseRenewsAt: String?
    var recordReviewDueAt: String?
    var serviceTicketReference: String?
    var repeatedIssueCount: Int
    var createdAt: String
    var updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case templateKey
        case name
        case categoryKey
        case statusKey
        case manufacturer
        case modelName
        case serialNumber
        case assetTag
        case location
        case systemURL
        case vendorName
        case installedAt
        case calibrationDueAt
        case preventiveMaintenanceDueAt
        case serviceFollowUpAt
        case warrantyExpiresAt
        case licenseRenewsAt
        case recordReviewDueAt
        case serviceTicketReference
        case repeatedIssueCount
        case createdAt
        case updatedAt
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        if let templateKey = templateKey {
            try container.encode(templateKey, forKey: .templateKey)
        } else {
            try container.encodeNil(forKey: .templateKey)
        }
        try container.encode(name, forKey: .name)
        try container.encode(categoryKey, forKey: .categoryKey)
        try container.encode(statusKey, forKey: .statusKey)
        if let manufacturer = manufacturer {
            try container.encode(manufacturer, forKey: .manufacturer)
        } else {
            try container.encodeNil(forKey: .manufacturer)
        }
        if let modelName = modelName {
            try container.encode(modelName, forKey: .modelName)
        } else {
            try container.encodeNil(forKey: .modelName)
        }
        if let serialNumber = serialNumber {
            try container.encode(serialNumber, forKey: .serialNumber)
        } else {
            try container.encodeNil(forKey: .serialNumber)
        }
        if let assetTag = assetTag {
            try container.encode(assetTag, forKey: .assetTag)
        } else {
            try container.encodeNil(forKey: .assetTag)
        }
        if let location = location {
            try container.encode(location, forKey: .location)
        } else {
            try container.encodeNil(forKey: .location)
        }
        if let systemURL = systemURL {
            try container.encode(systemURL, forKey: .systemURL)
        } else {
            try container.encodeNil(forKey: .systemURL)
        }
        if let vendorName = vendorName {
            try container.encode(vendorName, forKey: .vendorName)
        } else {
            try container.encodeNil(forKey: .vendorName)
        }
        if let installedAt = installedAt {
            try container.encode(installedAt, forKey: .installedAt)
        } else {
            try container.encodeNil(forKey: .installedAt)
        }
        if let calibrationDueAt = calibrationDueAt {
            try container.encode(calibrationDueAt, forKey: .calibrationDueAt)
        } else {
            try container.encodeNil(forKey: .calibrationDueAt)
        }
        if let preventiveMaintenanceDueAt = preventiveMaintenanceDueAt {
            try container.encode(preventiveMaintenanceDueAt, forKey: .preventiveMaintenanceDueAt)
        } else {
            try container.encodeNil(forKey: .preventiveMaintenanceDueAt)
        }
        if let serviceFollowUpAt = serviceFollowUpAt {
            try container.encode(serviceFollowUpAt, forKey: .serviceFollowUpAt)
        } else {
            try container.encodeNil(forKey: .serviceFollowUpAt)
        }
        if let warrantyExpiresAt = warrantyExpiresAt {
            try container.encode(warrantyExpiresAt, forKey: .warrantyExpiresAt)
        } else {
            try container.encodeNil(forKey: .warrantyExpiresAt)
        }
        if let licenseRenewsAt = licenseRenewsAt {
            try container.encode(licenseRenewsAt, forKey: .licenseRenewsAt)
        } else {
            try container.encodeNil(forKey: .licenseRenewsAt)
        }
        if let recordReviewDueAt = recordReviewDueAt {
            try container.encode(recordReviewDueAt, forKey: .recordReviewDueAt)
        } else {
            try container.encodeNil(forKey: .recordReviewDueAt)
        }
        if let serviceTicketReference = serviceTicketReference {
            try container.encode(serviceTicketReference, forKey: .serviceTicketReference)
        } else {
            try container.encodeNil(forKey: .serviceTicketReference)
        }
        try container.encode(repeatedIssueCount, forKey: .repeatedIssueCount)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
    }
}

struct WebCDLOperationalAssetSyncMeta: Encodable, Equatable {
    var stableId: String
    var syncVersion: Int
    var createdAt: String
    var updatedAt: String
    var baseSyncVersion: Int
    var updateSource: String
    var sourceDeviceId: String?

    enum CodingKeys: String, CodingKey {
        case stableId
        case syncVersion
        case createdAt
        case updatedAt
        case deletedAt
        case lastSyncedAt
        case baseSyncVersion
        case updateSource
        case sourceDeviceId
        case updatedByUserId
        case conflict
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(stableId, forKey: .stableId)
        try container.encode(syncVersion, forKey: .syncVersion)
        try container.encode(createdAt, forKey: .createdAt)
        try container.encode(updatedAt, forKey: .updatedAt)
        try container.encodeNil(forKey: .deletedAt)
        try container.encodeNil(forKey: .lastSyncedAt)
        try container.encode(baseSyncVersion, forKey: .baseSyncVersion)
        try container.encode(updateSource, forKey: .updateSource)
        if let sourceDeviceId = sourceDeviceId {
            try container.encode(sourceDeviceId, forKey: .sourceDeviceId)
        } else {
            try container.encodeNil(forKey: .sourceDeviceId)
        }
        try container.encodeNil(forKey: .updatedByUserId)
        try container.encodeNil(forKey: .conflict)
    }
}

struct WebCDLOperationalAssetEnvelope: WebCDLDeviceRecordEnvelope, Equatable {
    var contractVersion: Int
    var recordType: String
    var record: WebCDLOperationalAssetRecord
    var sync: WebCDLOperationalAssetSyncMeta
    var baseSyncVersion: Int { sync.baseSyncVersion }
}

struct WebCDLOperationalAssetBatchRequest: Encodable, Equatable {
    var operationalAssets: [WebCDLOperationalAssetEnvelope]
}

typealias WebCDLOperationalAssetBatchResponse = WebCDLDeviceRecordBatchResponse

// MARK: - Service

enum WebCDLDeviceRecordPushService {
    static let batchMaxSize = 50

    // MARK: Batch builders

    static func projection(of contact: DoctorContact, formatter: ISO8601DateFormatter) -> WebCDLDoctorContactRecord {
        let trimmedName = contact.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedEmail = contact.emailTo.trimmingCharacters(in: .whitespacesAndNewlines)
        let idString = contact.id.uuidString.lowercased()
        let trimmedEmailCC: String? = contact.emailCC.flatMap { raw in
            let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }
        let trimmedTimezone: String? = contact.preferredTimezone.flatMap { raw in
            let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }
        return WebCDLDoctorContactRecord(
            id: idString,
            doctorDisplayName: trimmedName,
            emailTo: trimmedEmail,
            emailCC: trimmedEmailCC,
            sendDailyReport: contact.sendDailyReport,
            preferredTimezone: trimmedTimezone,
            createdAt: formatter.string(from: contact.createdAt),
            updatedAt: formatter.string(from: contact.updatedAt)
        )
    }

    static func buildDoctorContactBatches(
        contacts: [DoctorContact],
        sourceDeviceId: String,
        state: WebCDLDeviceRecordSyncState
    ) -> [WebCDLDoctorContactBatchRequest] {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        var seen: Set<String> = []
        let envelopes: [WebCDLDoctorContactEnvelope] = contacts.compactMap { contact in
            guard canPushContact(contact) else { return nil }
            let record = projection(of: contact, formatter: formatter)
            guard !record.doctorDisplayName.isEmpty, !record.emailTo.isEmpty else { return nil }
            let idString = record.id
            guard seen.insert(idString).inserted,
                  let fingerprint = record.projectionFingerprint(),
                  let base = state.pushBase(for: .doctorContact, stableId: idString, fingerprint: fingerprint) else {
                return nil
            }
            let sync = WebCDLDoctorContactSyncMeta(
                stableId: idString,
                syncVersion: max(1, base),
                createdAt: formatter.string(from: contact.createdAt),
                updatedAt: formatter.string(from: contact.updatedAt),
                baseSyncVersion: base,
                updateSource: "iphone",
                sourceDeviceId: sourceDeviceId
            )
            return WebCDLDoctorContactEnvelope(
                contractVersion: 1,
                recordType: "doctorContact",
                record: record,
                sync: sync
            )
        }

        guard !envelopes.isEmpty else { return [] }

        var batches: [WebCDLDoctorContactBatchRequest] = []
        var offset = 0
        while offset < envelopes.count {
            let end = min(offset + batchMaxSize, envelopes.count)
            let chunk = Array(envelopes[offset..<end])
            batches.append(WebCDLDoctorContactBatchRequest(doctorContacts: chunk))
            offset = end
        }
        return batches
    }

    static func buildPendingReviewBatch(
        items: [WebCDLSyncConflictReviewItem],
        deviceId: String,
        capturedAt: Date
    ) -> WebCDLPendingReviewBatchRequest {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let projectedItems: [WebCDLPendingReviewItem] = items.map { item in
            WebCDLPendingReviewItem(
                stableId: item.stableId.uuidString.lowercased(),
                conflictingFields: item.fieldNamesChanged,
                serverSyncVersion: item.serverSyncVersion,
                clientBaseSyncVersion: item.localKnownSyncVersion,
                reason: item.rawReason,
                detectedAt: item.detectedAt.map { formatter.string(from: $0) },
                deviceId: deviceId
            )
        }
        return WebCDLPendingReviewBatchRequest(
            contractVersion: 1,
            recordType: "pendingReviewProjection",
            deviceId: deviceId,
            capturedAt: formatter.string(from: capturedAt),
            items: projectedItems
        )
    }

    static func projection(of patient: Patient, formatter: ISO8601DateFormatter) -> WebCDLPatientRecord {
        let trimmedLast4 = patient.last4.trimmingCharacters(in: .whitespacesAndNewlines)
        let idString = patient.id.uuidString.lowercased()
        let displayKey = String(patient.displayLabel.prefix(120))
        let trimmedDisplayKey = displayKey.trimmingCharacters(in: .whitespacesAndNewlines)
        return WebCDLPatientRecord(
            id: idString,
            last4: trimmedLast4,
            riskLevel: patient.riskLevel.rawValue,
            displayKey: trimmedDisplayKey,
            createdAt: formatter.string(from: patient.createdAt),
            updatedAt: formatter.string(from: patient.updatedAt)
        )
    }

    static func buildPatientBatches(
        patients: [Patient],
        sourceDeviceId: String,
        state: WebCDLDeviceRecordSyncState
    ) -> [WebCDLPatientBatchRequest] {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        var seen: Set<String> = []
        let envelopes: [WebCDLPatientEnvelope] = patients.compactMap { patient in
            let record = projection(of: patient, formatter: formatter)
            guard Patient.isValidLast4(record.last4), !record.displayKey.isEmpty else { return nil }
            let idString = record.id
            guard seen.insert(idString).inserted,
                  let fingerprint = record.projectionFingerprint(),
                  let base = state.pushBase(for: .patient, stableId: idString, fingerprint: fingerprint) else {
                return nil
            }
            let sync = WebCDLPatientSyncMeta(
                stableId: idString,
                syncVersion: max(1, base),
                createdAt: formatter.string(from: patient.createdAt),
                updatedAt: formatter.string(from: patient.updatedAt),
                baseSyncVersion: base,
                updateSource: "iphone",
                sourceDeviceId: sourceDeviceId
            )
            return WebCDLPatientEnvelope(
                contractVersion: 1,
                recordType: "patient",
                record: record,
                sync: sync
            )
        }

        guard !envelopes.isEmpty else { return [] }

        var batches: [WebCDLPatientBatchRequest] = []
        var offset = 0
        while offset < envelopes.count {
            let end = min(offset + batchMaxSize, envelopes.count)
            let chunk = Array(envelopes[offset..<end])
            batches.append(WebCDLPatientBatchRequest(patients: chunk))
            offset = end
        }
        return batches
    }

    static func projection(of item: TaskItem, formatter: ISO8601DateFormatter) -> WebCDLTaskItemRecord {
        let idString = item.id.uuidString.lowercased()
        let patientIdString: String? = item.patientID.map { $0.uuidString.lowercased() }
        let dueDateString: String? = item.dueDate.map { formatter.string(from: $0) }
        return WebCDLTaskItemRecord(
            id: idString,
            patientId: patientIdString,
            dueDate: dueDateString,
            status: item.taskStatus.rawValue,
            createdAt: formatter.string(from: item.createdAt),
            updatedAt: formatter.string(from: item.updatedAt)
        )
    }

    static func buildTaskItemBatches(
        taskItems: [TaskItem],
        sourceDeviceId: String,
        state: WebCDLDeviceRecordSyncState
    ) -> [WebCDLTaskItemBatchRequest] {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        var seen: Set<String> = []
        let envelopes: [WebCDLTaskItemEnvelope] = taskItems.compactMap { item in
            let record = projection(of: item, formatter: formatter)
            let idString = record.id
            guard seen.insert(idString).inserted,
                  let fingerprint = record.projectionFingerprint(),
                  let base = state.pushBase(for: .taskItem, stableId: idString, fingerprint: fingerprint) else {
                return nil
            }
            let sync = WebCDLTaskItemSyncMeta(
                stableId: idString,
                syncVersion: max(1, base),
                createdAt: formatter.string(from: item.createdAt),
                updatedAt: formatter.string(from: item.updatedAt),
                baseSyncVersion: base,
                updateSource: "iphone",
                sourceDeviceId: sourceDeviceId
            )
            return WebCDLTaskItemEnvelope(
                contractVersion: 1,
                recordType: "taskItem",
                record: record,
                sync: sync
            )
        }

        guard !envelopes.isEmpty else { return [] }

        var batches: [WebCDLTaskItemBatchRequest] = []
        var offset = 0
        while offset < envelopes.count {
            let end = min(offset + batchMaxSize, envelopes.count)
            let chunk = Array(envelopes[offset..<end])
            batches.append(WebCDLTaskItemBatchRequest(taskItems: chunk))
            offset = end
        }
        return batches
    }

    static func projection(of asset: OperationalAsset, formatter: ISO8601DateFormatter) -> WebCDLOperationalAssetRecord {
        let trimmedName = asset.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let idString = asset.id.uuidString.lowercased()
        let trimmedTemplateKey: String? = asset.templateKey.flatMap { raw in
            let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }
        return WebCDLOperationalAssetRecord(
            id: idString,
            templateKey: trimmedTemplateKey,
            name: trimmedName,
            categoryKey: asset.categoryKey,
            statusKey: asset.statusKey,
            manufacturer: asset.manufacturer,
            modelName: asset.modelName,
            serialNumber: asset.serialNumber,
            assetTag: asset.assetTag,
            location: asset.location,
            systemURL: asset.systemURL,
            vendorName: asset.vendorName,
            installedAt: asset.installedAt.map { formatter.string(from: $0) },
            calibrationDueAt: asset.calibrationDueAt.map { formatter.string(from: $0) },
            preventiveMaintenanceDueAt: asset.preventiveMaintenanceDueAt.map { formatter.string(from: $0) },
            serviceFollowUpAt: asset.serviceFollowUpAt.map { formatter.string(from: $0) },
            warrantyExpiresAt: asset.warrantyExpiresAt.map { formatter.string(from: $0) },
            licenseRenewsAt: asset.licenseRenewsAt.map { formatter.string(from: $0) },
            recordReviewDueAt: asset.recordReviewDueAt.map { formatter.string(from: $0) },
            serviceTicketReference: asset.serviceTicketReference,
            repeatedIssueCount: asset.repeatedIssueCount,
            createdAt: formatter.string(from: asset.createdAt),
            updatedAt: formatter.string(from: asset.updatedAt)
        )
    }

    static func buildOperationalAssetBatches(
        assets: [OperationalAsset],
        sourceDeviceId: String,
        state: WebCDLDeviceRecordSyncState
    ) -> [WebCDLOperationalAssetBatchRequest] {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        var seen: Set<String> = []
        let envelopes: [WebCDLOperationalAssetEnvelope] = assets.compactMap { asset in
            let record = projection(of: asset, formatter: formatter)
            guard !record.name.isEmpty else { return nil }
            let idString = record.id
            guard seen.insert(idString).inserted,
                  let fingerprint = record.projectionFingerprint(),
                  let base = state.pushBase(for: .operationalAsset, stableId: idString, fingerprint: fingerprint) else {
                return nil
            }
            let sync = WebCDLOperationalAssetSyncMeta(
                stableId: idString,
                syncVersion: max(1, base),
                createdAt: formatter.string(from: asset.createdAt),
                updatedAt: formatter.string(from: asset.updatedAt),
                baseSyncVersion: base,
                updateSource: "iphone",
                sourceDeviceId: sourceDeviceId
            )
            return WebCDLOperationalAssetEnvelope(
                contractVersion: 1,
                recordType: "operationalAsset",
                record: record,
                sync: sync
            )
        }

        guard !envelopes.isEmpty else { return [] }

        var batches: [WebCDLOperationalAssetBatchRequest] = []
        var offset = 0
        while offset < envelopes.count {
            let end = min(offset + batchMaxSize, envelopes.count)
            let chunk = Array(envelopes[offset..<end])
            batches.append(WebCDLOperationalAssetBatchRequest(operationalAssets: chunk))
            offset = end
        }
        return batches
    }

    // The runner can be recreated between syncs. Keep these guards for the app session.
    @MainActor private static var legacyScopes: Set<String> = []

    @MainActor
    static func push(
        in context: ModelContext,
        client: WebCDLDeviceRecordPushClienting,
        store: WebCDLDeviceRecordSyncStateStore,
        sourceDeviceId: String,
        canContinue: () -> Bool
    ) async throws {
        let scope = store.sessionScope
        guard canContinue(), !legacyScopes.contains(scope),
              WebCDLDeviceRecordSyncStateStore.beginOperation(scope: scope) else { return }
        defer { WebCDLDeviceRecordSyncStateStore.endOperation(scope: scope) }

        let contacts = (try? context.fetch(FetchDescriptor<DoctorContact>())) ?? []
        let contactBatches = buildDoctorContactBatches(
            contacts: contacts, sourceDeviceId: sourceDeviceId, state: try store.load()
        )
        let contactsByID = Dictionary(grouping: contacts) { $0.id.uuidString.lowercased() }
        guard try await pushBatches(
            contactBatches, items: \.doctorContacts, type: .doctorContact, store: store,
            canContinue: canContinue, localRecords: contacts,
            canSend: { id in
                contactsByID[id]?.allSatisfy { !$0.isDeleted && canPushContact($0) } == true
            },
            post: client.postDoctorContactBatch
        ) else { return }

        let patients = (try? context.fetch(FetchDescriptor<Patient>())) ?? []
        guard try await pushBatches(
            buildPatientBatches(patients: patients, sourceDeviceId: sourceDeviceId, state: try store.load()),
            items: \.patients, type: .patient, store: store, canContinue: canContinue,
            localRecords: patients, post: client.postPatientBatch
        ) else { return }

        let tasks = (try? context.fetch(FetchDescriptor<TaskItem>())) ?? []
        guard try await pushBatches(
            buildTaskItemBatches(taskItems: tasks, sourceDeviceId: sourceDeviceId, state: try store.load()),
            items: \.taskItems, type: .taskItem, store: store, canContinue: canContinue,
            localRecords: tasks, post: client.postTaskItemBatch
        ) else { return }

        let assets = (try? context.fetch(FetchDescriptor<OperationalAsset>())) ?? []
        _ = try await pushBatches(
            buildOperationalAssetBatches(assets: assets, sourceDeviceId: sourceDeviceId, state: try store.load()),
            items: \.operationalAssets, type: .operationalAsset, store: store, canContinue: canContinue,
            localRecords: assets, post: client.postOperationalAssetBatch
        )
    }

    @MainActor
    private static func pushBatches<Request, Envelope: WebCDLDeviceRecordEnvelope, Local: WebCDLDeviceRecordLocal>(
        _ batches: [Request],
        items: WritableKeyPath<Request, [Envelope]>,
        type: WebCDLDeviceRecordType,
        store: WebCDLDeviceRecordSyncStateStore,
        canContinue: () -> Bool,
        localRecords: [Local],
        canSend: (String) -> Bool = { _ in true },
        post: (Request) async throws -> WebCDLDeviceRecordBatchResponse
    ) async throws -> Bool {
        let records = Dictionary(grouping: localRecords) { $0.id.uuidString.lowercased() }
        let revisions = records.compactMapValues { $0.count == 1 ? $0.first?.updatedAt : nil }
        for var batch in batches {
            guard canContinue() else { return false }
            batch[keyPath: items] = batch[keyPath: items].filter { item in
                let id = item.record.id
                guard let local = records[id]?.first, let revision = revisions[id] else { return false }
                return !local.isDeleted && local.id.uuidString.lowercased() == id &&
                    local.updatedAt == revision && canSend(id)
            }
            let submitted = batch[keyPath: items]
            guard !submitted.isEmpty else { continue }
            let before = try store.load()
            var inFlight = before
            for item in submitted {
                let id = item.record.id
                guard var entry = before[type, id], let updatedAt = revisions[id],
                      let fingerprint = item.record.projectionFingerprint() else {
                    throw WebCDLSyncError.invalidResponse
                }
                entry.needsFullPull = .unconfirmedBatch
                entry.submission = .init(fingerprint: fingerprint, updatedAt: updatedAt)
                inFlight[type, id] = entry
            }
            // Persist before awaiting transport so an interruption or lost reply still fences reconciliation.
            try store.save(inFlight)

            func clearUnsent() throws {
                var current = try store.load()
                for item in submitted {
                    let id = item.record.id
                    if current[type, id] == inFlight[type, id] { current[type, id] = before[type, id] }
                }
                try store.save(current)
            }

            let response: WebCDLDeviceRecordBatchResponse
            do {
                response = try await post(batch)
            } catch {
                guard canContinue() else { return false }
                // A partial batch may have committed before the 5xx or before the reply was lost.
                switch error as? WebCDLSyncError {
                case .serverUnavailable?, .invalidResponse?, .networkUnavailable?, nil:
                    return false
                default:
                    try clearUnsent()
                    return true
                }
            }
            guard canContinue() else { return false }
            if response.routeUnavailable {
                try clearUnsent()
                return true
            }
            guard let accepted = response.accepted else {
                legacyScopes.insert(store.sessionScope)
                return false
            }
            try apply(
                accepted: accepted, conflicts: response.conflicts, rejected: response.rejected,
                submitted: submitted, type: type, store: store
            )
        }
        return true
    }

    private static func apply<Envelope: WebCDLDeviceRecordEnvelope>(
        accepted: [WebCDLDeviceRecordBatchResponse.Accepted],
        conflicts: [WebCDLDeviceRecordBatchResponse.Conflict],
        rejected: [WebCDLDeviceRecordBatchResponse.Rejected],
        submitted: [Envelope],
        type: WebCDLDeviceRecordType,
        store: WebCDLDeviceRecordSyncStateStore
    ) throws {
        let acceptedByID = Dictionary(grouping: accepted) { $0.stableId.lowercased() }
        let conflictsByID = Dictionary(grouping: conflicts) { $0.stableId.lowercased() }
        let rejectedByID = Dictionary(grouping: rejected) { $0.stableId.lowercased() }
        var state = try store.load()
        for item in submitted {
            let id = item.record.id
            let acceptedItems = acceptedByID[id] ?? []
            let conflictItems = conflictsByID[id] ?? []
            let rejectedItems = rejectedByID[id] ?? []
            var entry = state[type, id] ?? .init()
            if acceptedItems.count + conflictItems.count + rejectedItems.count != 1 {
                entry.needsFullPull = .unconfirmedBatch
            } else if let result = acceptedItems.first,
                      result.matches(base: item.baseSyncVersion),
                      let fingerprint = item.record.projectionFingerprint() {
                entry = .init(
                    serverSyncVersion: result.syncVersion,
                    acceptedBaseline: .init(syncVersion: result.syncVersion, fingerprint: fingerprint)
                )
            } else if let conflict = conflictItems.first, conflict.serverSyncVersion > 0,
                      conflict.clientBaseSyncVersion == item.baseSyncVersion {
                entry.serverSyncVersion = conflict.serverSyncVersion
                entry.needsFullPull = nil
                entry.needsReview = .init(
                    code: conflict.code,
                    clientBaseSyncVersion: conflict.clientBaseSyncVersion,
                    conflictingFields: Array(Set(conflict.conflictingFields).intersection(type.conflictFields)).sorted()
                )
            } else if rejectedItems.first?.error == .unknownBaseVersion {
                entry.serverSyncVersion = nil
                entry.needsFullPull = .unknownBaseVersion
            } else {
                // A duplicate rejection is unexpected after local deduplication.
                entry.needsFullPull = .unconfirmedBatch
            }
            state[type, id] = entry
        }
        try store.save(state)
    }

    private static func canPushContact(_ contact: DoctorContact) -> Bool {
        contact.clinicAuthorityScope == nil && contact.clinicReviewReason == nil &&
            contact.clinicKeptOnPhoneScope == nil
    }

    static func pushPendingReviewsIfSupported(
        items: [WebCDLSyncConflictReviewItem],
        client: WebCDLSyncClienting,
        deviceId: String,
        capturedAt: Date
    ) async -> String {
        guard let pushClient = client as? WebCDLDeviceRecordPushClienting else {
            return "0 pending reviews pushed (client does not support device record push)"
        }
        let batch = buildPendingReviewBatch(items: items, deviceId: deviceId, capturedAt: capturedAt)
        do {
            _ = try await pushClient.postPendingReviewBatch(batch)
            return "\(items.count) pending reviews pushed"
        } catch {
            return "pending reviews push failed: \(safeErrorLabel(error))"
        }
    }

    // MARK: Private helpers

    private static func safeErrorLabel(_ error: Error) -> String {
        if let syncError = error as? WebCDLSyncError {
            return syncError.userMessage
        }
        return "network error"
    }

    static func isoFormatter() -> ISO8601DateFormatter {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }
}
