import Foundation

enum WebCDLSyncFeature {
    static let isEnabled = false
}

enum WebCDLSyncOperation: String, Codable, Equatable {
    case upsert
    case archive
}

struct WebCDLSyncPullRequest: Codable, Equatable {
    var clientId: String
    var sinceCursor: String?
    var limit: Int?
}

struct WebCDLSyncPullResponse: Codable, Equatable {
    var serverTime: Date
    var nextCursor: String?
    var hasMore: Bool
    var cases: [WebCDLCaseSyncEnvelope]
    var tombstones: [WebCDLSyncTombstone]
}

struct WebCDLSyncPushRequest: Codable, Equatable {
    var clientId: String
    var baseCursor: String?
    var changes: [WebCDLSyncPushChange]
}

struct WebCDLSyncPushChange: Codable, Equatable {
    var stableId: UUID
    var baseSyncVersion: Int
    var clientUpdatedAt: Date
    var operation: WebCDLSyncOperation
    var caseRecord: WebCDLCaseSyncEnvelope?

    enum CodingKeys: String, CodingKey {
        case stableId
        case baseSyncVersion
        case clientUpdatedAt
        case operation
        case caseRecord = "case"
    }
}

struct WebCDLSyncPushResponse: Codable, Equatable {
    var serverTime: Date
    var accepted: [WebCDLSyncAcceptedChange]
    var conflicts: [WebCDLSyncConflict]
    var rejected: [WebCDLSyncRejectedChange]
    var nextCursor: String?
}

struct WebCDLSyncAcceptedChange: Codable, Equatable {
    var stableId: UUID
    var operation: WebCDLSyncOperation
    var status: String
    var syncVersion: Int
    var caseRecord: WebCDLCaseSyncEnvelope?
    var tombstone: WebCDLSyncTombstone?

    enum CodingKeys: String, CodingKey {
        case stableId
        case operation
        case status
        case syncVersion
        case caseRecord = "case"
        case tombstone
    }
}

struct WebCDLSyncConflict: Codable, Equatable {
    var stableId: UUID
    var operation: WebCDLSyncOperation
    var reason: String
    var serverSyncVersion: Int
    var clientBaseSyncVersion: Int
    var conflictingFields: [String]
    var serverRecord: WebCDLCaseSyncEnvelope
    var attemptedRecord: WebCDLCaseSyncEnvelope?
}

struct WebCDLSyncRejectedChange: Codable, Equatable {
    var stableId: UUID?
    var operation: String?
    var error: String
}

struct WebCDLSyncTombstone: Codable, Equatable {
    var stableId: UUID
    var syncVersion: Int
    var updatedAt: Date
    var deletedAt: Date
}

struct WebCDLCaseSyncEnvelope: Codable, Equatable {
    static let currentContractVersion = 1

    var contractVersion: Int
    var recordType: String
    var record: Record
    var sync: SyncMetadata

    init(
        row: CDLCaseLog,
        sourceDeviceId: String?,
        syncVersion: Int,
        baseSyncVersion: Int,
        lastSyncedAt: Date? = nil
    ) {
        contractVersion = Self.currentContractVersion
        recordType = "cdlCaseLog"
        record = Record(row: row)
        sync = SyncMetadata(
            stableId: row.id,
            syncVersion: syncVersion,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            deletedAt: nil,
            lastSyncedAt: lastSyncedAt,
            baseSyncVersion: baseSyncVersion,
            updateSource: "iphone",
            sourceDeviceId: sourceDeviceId,
            updatedByUserId: nil,
            conflict: nil
        )
    }

    struct Record: Codable, Equatable {
        var id: UUID
        var caseDate: Date
        var direction: String
        var status: String
        var providerName: String
        var patientIdentifier: String
        var caseType: String
        var priority: String
        var labName: String
        var doctorCaseId: String?
        var product: String?
        var tooth: String?
        var shade: String?
        var requestedReturnDate: Date?
        var sentToCdlAt: Date?
        var receivedFromCdlAt: Date?
        var completedAt: Date?
        var needsReview: Bool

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
            product = row.product
            tooth = row.tooth
            shade = row.shade
            requestedReturnDate = row.requestedReturnDate
            sentToCdlAt = row.sentToCdlAt
            receivedFromCdlAt = row.receivedFromCdlAt
            completedAt = row.completedAt
            needsReview = row.needsReview
        }
    }

    struct SyncMetadata: Codable, Equatable {
        var stableId: UUID
        var syncVersion: Int
        var createdAt: Date
        var updatedAt: Date
        var deletedAt: Date?
        var lastSyncedAt: Date?
        var baseSyncVersion: Int
        var updateSource: String
        var sourceDeviceId: String?
        var updatedByUserId: String?
        var conflict: ConflictMetadata?
    }

    struct ConflictMetadata: Codable, Equatable {
        var code: String
        var conflictingFields: [String]
        var serverSyncVersion: Int
        var clientBaseSyncVersion: Int?
        var resolutionRequired: Bool
    }
}

struct WebCDLSyncSummary: Codable, Equatable {
    enum Status: String, Codable {
        case disabled
        case previewed
        case synced
    }

    var status: Status
    var pulledCases: Int
    var pulledTombstones: Int
    var pulledChangesPendingApply: Int
    var preparedLocalChanges: Int
    var accepted: Int
    var conflicts: Int
    var rejected: Int
    var lastCursor: String?
    var completedAt: Date?

    static func disabled() -> WebCDLSyncSummary {
        WebCDLSyncSummary(
            status: .disabled,
            pulledCases: 0,
            pulledTombstones: 0,
            pulledChangesPendingApply: 0,
            preparedLocalChanges: 0,
            accepted: 0,
            conflicts: 0,
            rejected: 0,
            lastCursor: nil,
            completedAt: nil
        )
    }
}

enum WebCDLSyncCoding {
    private static let fractionalFormatter: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private static let standardFormatter: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    static func makeEncoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        encoder.dateEncodingStrategy = .custom { date, encoder in
            var container = encoder.singleValueContainer()
            try container.encode(fractionalFormatter.string(from: date))
        }
        return encoder
    }

    static func makeDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let value = try container.decode(String.self)
            if let date = fractionalFormatter.date(from: value) ?? standardFormatter.date(from: value) {
                return date
            }
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Expected ISO 8601 date string."
            )
        }
        return decoder
    }
}
