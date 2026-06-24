import Foundation
@testable import ClinicCaseManagerAgent

struct CDLCaseSyncDTO: Codable, Equatable {
    static let currentContractVersion = 1

    let contractVersion: Int
    let recordType: String
    let record: Record
    let sync: SyncMetadata

    init(
        row: CDLCaseLog,
        updateSource: String = "iphone",
        sourceDeviceId: String? = "synthetic-device-id",
        syncVersion: Int = 1,
        baseSyncVersion: Int? = 0,
        lastSyncedAt: Date? = nil,
        deletedAt: Date? = nil,
        updatedByUserId: String? = nil,
        conflict: ConflictMetadata? = nil
    ) {
        contractVersion = Self.currentContractVersion
        recordType = "cdlCaseLog"
        record = Record(row: row)
        sync = SyncMetadata(
            stableId: row.id,
            syncVersion: syncVersion,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            deletedAt: deletedAt,
            lastSyncedAt: lastSyncedAt,
            updateSource: updateSource,
            sourceDeviceId: sourceDeviceId,
            baseSyncVersion: baseSyncVersion,
            updatedByUserId: updatedByUserId,
            conflict: conflict
        )
    }

    static func stableJSONData(for dto: CDLCaseSyncDTO) throws -> Data {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.sortedKeys]
        return try encoder.encode(dto)
    }

    struct Record: Codable, Equatable {
        let id: UUID
        let caseDate: Date
        let direction: String
        let status: String
        let providerName: String
        let patientIdentifier: String
        let caseType: String
        let priority: String
        let labName: String
        let doctorCaseId: String?
        let digitalCase: Bool?
        let deliveryMode: String?
        let product: String?
        let tooth: String?
        let shade: String?
        let shipDate: Date?
        let estimatedArrivalAtCdl: Date?
        let requestedReturnDate: Date?
        let nextWalkoverDate: Date?
        let sentToCdlAt: Date?
        let receivedFromCdlAt: Date?
        let completedAt: Date?
        let cdlLastStatusRequestSentAt: Date?
        let cdlFollowUpResponseSummary: String?
        let cdlPromisedReturnDate: Date?
        let cdlFollowUpAfterDate: Date?
        let cdlFollowUpRecordedAt: Date?
        let cdlPartialReturnRecords: [String]?
        let needsReview: Bool

        init(row: CDLCaseLog) {
            id = row.id
            caseDate = row.date
            direction = row.direction
            status = row.status
            providerName = row.provider
            patientIdentifier = row.patientId
            caseType = row.caseType
            priority = row.priority
            labName = row.resolvedLabName
            doctorCaseId = row.docCaseId
            digitalCase = row.digitalCase
            deliveryMode = CDLCaseLog.trimmedValue(row.deliveryMode)
            product = row.product
            tooth = row.tooth
            shade = row.shade
            shipDate = row.shipDate
            estimatedArrivalAtCdl = row.estimatedArrivalAtCdl
            requestedReturnDate = row.requestedReturnDate
            nextWalkoverDate = row.nextWalkoverDate
            sentToCdlAt = row.sentToCdlAt
            receivedFromCdlAt = row.receivedFromCdlAt
            completedAt = row.completedAt
            cdlLastStatusRequestSentAt = row.cdlLastStatusRequestSentAt
            cdlFollowUpResponseSummary = CDLCaseLog.trimmedValue(row.cdlFollowUpResponseSummary)
            cdlPromisedReturnDate = row.cdlPromisedReturnDate
            cdlFollowUpAfterDate = row.cdlFollowUpAfterDate
            cdlFollowUpRecordedAt = row.cdlFollowUpRecordedAt
            cdlPartialReturnRecords = row.cdlPartialReturnRecords
            needsReview = row.needsReview
        }

        enum CodingKeys: String, CodingKey {
            case id
            case caseDate
            case direction
            case status
            case providerName
            case patientIdentifier
            case caseType
            case priority
            case labName
            case doctorCaseId
            case digitalCase
            case deliveryMode
            case product
            case tooth
            case shade
            case shipDate
            case estimatedArrivalAtCdl
            case requestedReturnDate
            case nextWalkoverDate
            case sentToCdlAt
            case receivedFromCdlAt
            case completedAt
            case cdlLastStatusRequestSentAt
            case cdlFollowUpResponseSummary
            case cdlPromisedReturnDate
            case cdlFollowUpAfterDate
            case cdlFollowUpRecordedAt
            case cdlPartialReturnRecords
            case needsReview
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encode(id, forKey: .id)
            try container.encode(caseDate, forKey: .caseDate)
            try container.encode(direction, forKey: .direction)
            try container.encode(status, forKey: .status)
            try container.encode(providerName, forKey: .providerName)
            try container.encode(patientIdentifier, forKey: .patientIdentifier)
            try container.encode(caseType, forKey: .caseType)
            try container.encode(priority, forKey: .priority)
            try container.encode(labName, forKey: .labName)
            try encodeOptional(doctorCaseId, to: &container, forKey: .doctorCaseId)
            try encodeOptional(digitalCase, to: &container, forKey: .digitalCase)
            try encodeOptional(deliveryMode, to: &container, forKey: .deliveryMode)
            try encodeOptional(product, to: &container, forKey: .product)
            try encodeOptional(tooth, to: &container, forKey: .tooth)
            try encodeOptional(shade, to: &container, forKey: .shade)
            try encodeOptional(shipDate, to: &container, forKey: .shipDate)
            try encodeOptional(estimatedArrivalAtCdl, to: &container, forKey: .estimatedArrivalAtCdl)
            try encodeOptional(requestedReturnDate, to: &container, forKey: .requestedReturnDate)
            try encodeOptional(nextWalkoverDate, to: &container, forKey: .nextWalkoverDate)
            try encodeOptional(sentToCdlAt, to: &container, forKey: .sentToCdlAt)
            try encodeOptional(receivedFromCdlAt, to: &container, forKey: .receivedFromCdlAt)
            try encodeOptional(completedAt, to: &container, forKey: .completedAt)
            try encodeOptional(cdlLastStatusRequestSentAt, to: &container, forKey: .cdlLastStatusRequestSentAt)
            try encodeOptional(cdlFollowUpResponseSummary, to: &container, forKey: .cdlFollowUpResponseSummary)
            try encodeOptional(cdlPromisedReturnDate, to: &container, forKey: .cdlPromisedReturnDate)
            try encodeOptional(cdlFollowUpAfterDate, to: &container, forKey: .cdlFollowUpAfterDate)
            try encodeOptional(cdlFollowUpRecordedAt, to: &container, forKey: .cdlFollowUpRecordedAt)
            try encodeOptional(cdlPartialReturnRecords, to: &container, forKey: .cdlPartialReturnRecords)
            try container.encode(needsReview, forKey: .needsReview)
        }
    }

    struct SyncMetadata: Codable, Equatable {
        let stableId: UUID
        let syncVersion: Int
        let createdAt: Date
        let updatedAt: Date
        let deletedAt: Date?
        let lastSyncedAt: Date?
        let updateSource: String
        let sourceDeviceId: String?
        let baseSyncVersion: Int?
        let updatedByUserId: String?
        let conflict: ConflictMetadata?

        enum CodingKeys: String, CodingKey {
            case stableId
            case syncVersion
            case createdAt
            case updatedAt
            case deletedAt
            case lastSyncedAt
            case updateSource
            case sourceDeviceId
            case baseSyncVersion
            case updatedByUserId
            case conflict
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encode(stableId, forKey: .stableId)
            try container.encode(syncVersion, forKey: .syncVersion)
            try container.encode(createdAt, forKey: .createdAt)
            try container.encode(updatedAt, forKey: .updatedAt)
            try encodeOptional(deletedAt, to: &container, forKey: .deletedAt)
            try encodeOptional(lastSyncedAt, to: &container, forKey: .lastSyncedAt)
            try container.encode(updateSource, forKey: .updateSource)
            try encodeOptional(sourceDeviceId, to: &container, forKey: .sourceDeviceId)
            try encodeOptional(baseSyncVersion, to: &container, forKey: .baseSyncVersion)
            try encodeOptional(updatedByUserId, to: &container, forKey: .updatedByUserId)
            try encodeOptional(conflict, to: &container, forKey: .conflict)
        }
    }

    struct ConflictMetadata: Codable, Equatable {
        let code: String
        let conflictingFields: [String]
        let serverSyncVersion: Int
        let clientBaseSyncVersion: Int
        let resolutionRequired: Bool
    }
}

private func encodeOptional<T: Encodable, K: CodingKey>(
    _ value: T?,
    to container: inout KeyedEncodingContainer<K>,
    forKey key: K
) throws {
    if let value {
        try container.encode(value, forKey: key)
    } else {
        try container.encodeNil(forKey: key)
    }
}
