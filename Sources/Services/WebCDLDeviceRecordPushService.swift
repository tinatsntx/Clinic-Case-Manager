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

// MARK: - DoctorContact batch models

struct WebCDLDoctorContactRecord: Encodable, Equatable {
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

struct WebCDLDoctorContactEnvelope: Encodable, Equatable {
    var contractVersion: Int
    var recordType: String
    var record: WebCDLDoctorContactRecord
    var sync: WebCDLDoctorContactSyncMeta
}

struct WebCDLDoctorContactBatchRequest: Encodable, Equatable {
    var doctorContacts: [WebCDLDoctorContactEnvelope]
}

struct WebCDLDoctorContactBatchResponse: Decodable, Equatable {
    var upserted: Int

    enum CodingKeys: String, CodingKey {
        case upserted
    }

    init(upserted: Int) {
        self.upserted = upserted
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        upserted = try container.decodeIfPresent(Int.self, forKey: .upserted) ?? 0
    }
}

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

struct WebCDLPatientRecord: Encodable, Equatable {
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

struct WebCDLPatientEnvelope: Encodable, Equatable {
    var contractVersion: Int
    var recordType: String
    var record: WebCDLPatientRecord
    var sync: WebCDLPatientSyncMeta
}

struct WebCDLPatientBatchRequest: Encodable, Equatable {
    var patients: [WebCDLPatientEnvelope]
}

struct WebCDLPatientBatchResponse: Decodable, Equatable {
    var upserted: Int

    enum CodingKeys: String, CodingKey {
        case upserted
    }

    init(upserted: Int) {
        self.upserted = upserted
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        upserted = try container.decodeIfPresent(Int.self, forKey: .upserted) ?? 0
    }
}

// MARK: - TaskItem batch models

struct WebCDLTaskItemRecord: Encodable, Equatable {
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

struct WebCDLTaskItemEnvelope: Encodable, Equatable {
    var contractVersion: Int
    var recordType: String
    var record: WebCDLTaskItemRecord
    var sync: WebCDLTaskItemSyncMeta
}

struct WebCDLTaskItemBatchRequest: Encodable, Equatable {
    var taskItems: [WebCDLTaskItemEnvelope]
}

struct WebCDLTaskItemBatchResponse: Decodable, Equatable {
    var upserted: Int

    enum CodingKeys: String, CodingKey {
        case upserted
    }

    init(upserted: Int) {
        self.upserted = upserted
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        upserted = try container.decodeIfPresent(Int.self, forKey: .upserted) ?? 0
    }
}

// MARK: - OperationalAsset batch models

struct WebCDLOperationalAssetRecord: Encodable, Equatable {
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

struct WebCDLOperationalAssetEnvelope: Encodable, Equatable {
    var contractVersion: Int
    var recordType: String
    var record: WebCDLOperationalAssetRecord
    var sync: WebCDLOperationalAssetSyncMeta
}

struct WebCDLOperationalAssetBatchRequest: Encodable, Equatable {
    var operationalAssets: [WebCDLOperationalAssetEnvelope]
}

struct WebCDLOperationalAssetBatchResponse: Decodable, Equatable {
    var upserted: Int

    enum CodingKeys: String, CodingKey {
        case upserted
    }

    init(upserted: Int) {
        self.upserted = upserted
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        upserted = try container.decodeIfPresent(Int.self, forKey: .upserted) ?? 0
    }
}

// MARK: - Service

enum WebCDLDeviceRecordPushService {
    static let batchMaxSize = 50

    // MARK: Batch builders

    static func buildDoctorContactBatches(
        contacts: [DoctorContact],
        sourceDeviceId: String
    ) -> [WebCDLDoctorContactBatchRequest] {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let envelopes: [WebCDLDoctorContactEnvelope] = contacts.compactMap { contact in
            let trimmedName = contact.name.trimmingCharacters(in: .whitespacesAndNewlines)
            let trimmedEmail = contact.emailTo.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmedName.isEmpty, !trimmedEmail.isEmpty else {
                return nil
            }
            let idString = contact.id.uuidString.lowercased()
            let trimmedEmailCC: String? = contact.emailCC.flatMap { raw in
                let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
                return t.isEmpty ? nil : t
            }
            let trimmedTimezone: String? = contact.preferredTimezone.flatMap { raw in
                let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
                return t.isEmpty ? nil : t
            }
            let record = WebCDLDoctorContactRecord(
                id: idString,
                doctorDisplayName: trimmedName,
                emailTo: trimmedEmail,
                emailCC: trimmedEmailCC,
                sendDailyReport: contact.sendDailyReport,
                preferredTimezone: trimmedTimezone,
                createdAt: formatter.string(from: contact.createdAt),
                updatedAt: formatter.string(from: contact.updatedAt)
            )
            let sync = WebCDLDoctorContactSyncMeta(
                stableId: idString,
                syncVersion: 1,
                createdAt: formatter.string(from: contact.createdAt),
                updatedAt: formatter.string(from: contact.updatedAt),
                baseSyncVersion: 0,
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

    // MARK: Push helpers

    static func pushDoctorContactsIfSupported(
        contacts: [DoctorContact],
        client: WebCDLSyncClienting,
        sourceDeviceId: String,
        capturedAt: Date
    ) async -> String {
        guard let pushClient = client as? WebCDLDeviceRecordPushClienting else {
            return "0 doctor contacts pushed (client does not support device record push)"
        }
        let batches = buildDoctorContactBatches(
            contacts: contacts,
            sourceDeviceId: sourceDeviceId
        )
        guard !batches.isEmpty else {
            return "0 doctor contacts pushed"
        }
        var totalUpserted = 0
        for batch in batches {
            do {
                let response = try await pushClient.postDoctorContactBatch(batch)
                totalUpserted += response.upserted
            } catch {
                return "\(totalUpserted) doctor contacts pushed before error: \(safeErrorLabel(error))"
            }
        }
        return "\(totalUpserted) doctor contacts pushed"
    }

    static func buildPatientBatches(
        patients: [Patient],
        sourceDeviceId: String
    ) -> [WebCDLPatientBatchRequest] {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let envelopes: [WebCDLPatientEnvelope] = patients.compactMap { patient in
            let trimmedLast4 = patient.last4.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmedLast4.isEmpty else {
                return nil
            }
            let idString = patient.id.uuidString.lowercased()
            let displayKey = String(patient.displayLabel.prefix(120))
            let trimmedDisplayKey = displayKey.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmedDisplayKey.isEmpty else {
                return nil
            }
            let record = WebCDLPatientRecord(
                id: idString,
                last4: trimmedLast4,
                riskLevel: patient.riskLevel.rawValue,
                displayKey: trimmedDisplayKey,
                createdAt: formatter.string(from: patient.createdAt),
                updatedAt: formatter.string(from: patient.updatedAt)
            )
            let sync = WebCDLPatientSyncMeta(
                stableId: idString,
                syncVersion: 1,
                createdAt: formatter.string(from: patient.createdAt),
                updatedAt: formatter.string(from: patient.updatedAt),
                baseSyncVersion: 0,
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

    static func buildTaskItemBatches(
        taskItems: [TaskItem],
        sourceDeviceId: String
    ) -> [WebCDLTaskItemBatchRequest] {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let envelopes: [WebCDLTaskItemEnvelope] = taskItems.map { item in
            let idString = item.id.uuidString.lowercased()
            let patientIdString: String? = item.patientID.map { $0.uuidString.lowercased() }
            let dueDateString: String? = item.dueDate.map { formatter.string(from: $0) }
            let record = WebCDLTaskItemRecord(
                id: idString,
                patientId: patientIdString,
                dueDate: dueDateString,
                status: item.taskStatus.rawValue,
                createdAt: formatter.string(from: item.createdAt),
                updatedAt: formatter.string(from: item.updatedAt)
            )
            let sync = WebCDLTaskItemSyncMeta(
                stableId: idString,
                syncVersion: 1,
                createdAt: formatter.string(from: item.createdAt),
                updatedAt: formatter.string(from: item.updatedAt),
                baseSyncVersion: 0,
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

    static func buildOperationalAssetBatches(
        assets: [OperationalAsset],
        sourceDeviceId: String
    ) -> [WebCDLOperationalAssetBatchRequest] {
        let formatter = WebCDLDeviceRecordPushService.isoFormatter()
        let envelopes: [WebCDLOperationalAssetEnvelope] = assets.compactMap { asset in
            let trimmedName = asset.name.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmedName.isEmpty else {
                return nil
            }
            let idString = asset.id.uuidString.lowercased()
            let trimmedTemplateKey: String? = asset.templateKey.flatMap { raw in
                let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
                return t.isEmpty ? nil : t
            }
            let record = WebCDLOperationalAssetRecord(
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
            let sync = WebCDLOperationalAssetSyncMeta(
                stableId: idString,
                syncVersion: 1,
                createdAt: formatter.string(from: asset.createdAt),
                updatedAt: formatter.string(from: asset.updatedAt),
                baseSyncVersion: 0,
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

    static func pushPatientsIfSupported(
        patients: [Patient],
        client: WebCDLSyncClienting,
        sourceDeviceId: String,
        capturedAt: Date
    ) async -> String {
        guard let pushClient = client as? WebCDLDeviceRecordPushClienting else {
            return "0 patients pushed (client does not support device record push)"
        }
        let batches = buildPatientBatches(
            patients: patients,
            sourceDeviceId: sourceDeviceId
        )
        guard !batches.isEmpty else {
            return "0 patients pushed"
        }
        var totalUpserted = 0
        for batch in batches {
            do {
                let response = try await pushClient.postPatientBatch(batch)
                totalUpserted += response.upserted
            } catch {
                return "\(totalUpserted) patients pushed before error: \(safeErrorLabel(error))"
            }
        }
        return "\(totalUpserted) patients pushed"
    }

    static func pushTaskItemsIfSupported(
        taskItems: [TaskItem],
        client: WebCDLSyncClienting,
        sourceDeviceId: String,
        capturedAt: Date
    ) async -> String {
        guard let pushClient = client as? WebCDLDeviceRecordPushClienting else {
            return "0 task items pushed (client does not support device record push)"
        }
        let batches = buildTaskItemBatches(
            taskItems: taskItems,
            sourceDeviceId: sourceDeviceId
        )
        guard !batches.isEmpty else {
            return "0 task items pushed"
        }
        var totalUpserted = 0
        for batch in batches {
            do {
                let response = try await pushClient.postTaskItemBatch(batch)
                totalUpserted += response.upserted
            } catch {
                return "\(totalUpserted) task items pushed before error: \(safeErrorLabel(error))"
            }
        }
        return "\(totalUpserted) task items pushed"
    }

    static func pushOperationalAssetsIfSupported(
        assets: [OperationalAsset],
        client: WebCDLSyncClienting,
        sourceDeviceId: String,
        capturedAt: Date
    ) async -> String {
        guard let pushClient = client as? WebCDLDeviceRecordPushClienting else {
            return "0 operational assets pushed (client does not support device record push)"
        }
        let batches = buildOperationalAssetBatches(
            assets: assets,
            sourceDeviceId: sourceDeviceId
        )
        guard !batches.isEmpty else {
            return "0 operational assets pushed"
        }
        var totalUpserted = 0
        for batch in batches {
            do {
                let response = try await pushClient.postOperationalAssetBatch(batch)
                totalUpserted += response.upserted
            } catch {
                return "\(totalUpserted) operational assets pushed before error: \(safeErrorLabel(error))"
            }
        }
        return "\(totalUpserted) operational assets pushed"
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

    private static func isoFormatter() -> ISO8601DateFormatter {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }
}
