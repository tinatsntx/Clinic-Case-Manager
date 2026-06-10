import Foundation
import SwiftData

// MARK: - Protocol

protocol WebCDLDeviceRecordPushClienting {
    func postDoctorContactBatch(_ request: WebCDLDoctorContactBatchRequest) async throws -> WebCDLDoctorContactBatchResponse
    func postPendingReviewBatch(_ request: WebCDLPendingReviewBatchRequest) async throws -> WebCDLPendingReviewBatchResponse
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
