import Foundation

enum WebCDLSyncFeature {
    static let isEnabled = true
}

enum WebCDLSyncCanonicalCaseValues {
    static let maxValidationRepairRetryCount = 5
    static let maxSyncPatientIdentifierLength = 80
    static let maxSyncProviderNameLength = 160
    static let maxSyncCaseTypeLength = 120
    static let maxSyncLabNameLength = 120
    static let maxSyncDoctorCaseIdLength = 120
    static let maxSyncDeliveryModeLength = 80
    static let maxSyncProductLength = 160
    static let maxSyncToothLength = 40
    static let maxSyncShadeLength = 40
    static let maxSyncFollowUpResponseSummaryLength = 2_000

    static func caseIsSyncable(_ row: CDLCaseLog) -> Bool {
        syncEligibilityIssues(for: row).isEmpty
    }

    static func syncEligibilityIssues(for row: CDLCaseLog) -> [String] {
        var issues: [String] = []
        if direction(row.direction) == nil {
            issues.append("direction")
        }
        if status(row.status) == nil {
            issues.append("status")
        }
        if priority(row.priority) == nil {
            issues.append("priority")
        }
        if !patientIdentifierIsValid(row.patientId) {
            issues.append("patient ID")
        }
        if row.patientId.trimmingCharacters(in: .whitespacesAndNewlines).count > maxSyncPatientIdentifierLength {
            issues.append("patient ID length")
        }
        if row.provider.count > maxSyncProviderNameLength {
            issues.append("provider length")
        }
        if row.caseType.count > maxSyncCaseTypeLength {
            issues.append("case type length")
        }
        let labName = row.resolvedLabName.trimmingCharacters(in: .whitespacesAndNewlines)
        if labName.isEmpty || labName.count > maxSyncLabNameLength {
            issues.append("lab length")
        }
        return issues
    }

    static func syncProjectionIsServerContractSafe(_ row: CDLCaseLog) -> Bool {
        caseIsSyncable(row)
    }

    static func direction(_ value: String) -> String? {
        switch normalized(value) {
        case "incoming":
            return "Incoming"
        case "outgoing":
            return "Outgoing"
        default:
            return nil
        }
    }

    static func status(_ value: String) -> String? {
        switch normalized(value) {
        case "intake":
            return "intake"
        case "at-cdl", "at cdl", "atcdl":
            return "at-CDL"
        case "completed":
            return "completed"
        case "rework":
            return "rework"
        case "partial-return", "partial return", "partialreturn":
            return "partial-return"
        default:
            return nil
        }
    }

    static func priority(_ value: String) -> String? {
        switch normalized(value) {
        case "routine", "urgent", "rush":
            return normalized(value)
        default:
            return nil
        }
    }

    static func patientIdentifierIsValid(_ value: String) -> Bool {
        let patientPattern = #"^[A-Z0-9 .'-]+, [A-Z][0-9]{4}$"#
        return value.trimmingCharacters(in: .whitespacesAndNewlines)
            .range(of: patientPattern, options: .regularExpression) != nil
    }

    static func optionalToothForSync(_ value: String?) -> String? {
        optionalSyncString(value, maxLength: maxSyncToothLength)
    }

    static func optionalDoctorCaseIdForSync(_ value: String?) -> String? {
        optionalSyncString(value, maxLength: maxSyncDoctorCaseIdLength)
    }

    static func optionalDeliveryModeForSync(_ value: String?) -> String? {
        optionalSyncString(value, maxLength: maxSyncDeliveryModeLength)
    }

    static func optionalProductForSync(_ value: String?) -> String? {
        optionalSyncString(value, maxLength: maxSyncProductLength)
    }

    static func optionalShadeForSync(_ value: String?) -> String? {
        optionalSyncString(value, maxLength: maxSyncShadeLength)
    }

    static func optionalFollowUpResponseSummaryForSync(_ value: String?) -> String? {
        optionalSyncString(value, maxLength: maxSyncFollowUpResponseSummaryLength)
    }

    static func validationRejectionCanBeRepairedByProjectionNormalization(_ reason: String) -> Bool {
        reason == "invalid_case_record" || reason.hasPrefix("invalid_case_record_")
    }

    private static func normalized(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private static func optionalSyncString(_ value: String?, maxLength: Int) -> String? {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        return trimmed.count <= maxLength ? trimmed : nil
    }
}

enum WebCDLSyncOperation: String, Codable, Equatable {
    case upsert
    case archive
}

struct WebCDLSyncPullRequest: Codable, Equatable {
    var clientId: String
    var sinceCursor: String?
    var limit: Int?
    var stableIds: [UUID]? = nil
}

struct WebCDLSyncPullResponse: Codable, Equatable {
    var serverTime: Date
    var nextCursor: String?
    var hasMore: Bool
    var cases: [WebCDLCaseSyncEnvelope]
    var tombstones: [WebCDLSyncTombstone]
    var feedEpoch: String? = nil
}

struct WebCDLSyncPushRequest: Codable, Equatable {
    var clientId: String
    var baseCursor: String?
    var changes: [WebCDLSyncPushChange]
    var baseFeedEpoch: String? = nil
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
    var feedEpoch: String? = nil
}

struct WebCDLDashboardSnapshotCounts: Codable, Equatable {
    var patients: Int
    var openTasks: Int
    var dueTodayTasks: Int
    var casesOpen: Int
    var overdueCases: Int
    var reviewQueue: Int
    var inHouseLab: Int
    var overdueLab: Int
    var reports: Int
    var equipmentDue: Int
    var equipmentDueSoon: Int
    var assetDataMissing: Int
}

struct WebCDLDashboardSnapshotOverdue: Codable, Equatable {
    static let currentPolicyVersion = "ios_cdl_turnaround_v1"

    var policyVersion: String
    var timeZone: String
    var caseStableIds: [String]
}

struct WebCDLDashboardSnapshotRequest: Codable, Equatable {
    var source: String
    var schemaVersion: Int
    var capturedAt: Date
    var deviceId: String?
    var counts: WebCDLDashboardSnapshotCounts
    var overdue: WebCDLDashboardSnapshotOverdue?

    init(
        capturedAt: Date,
        deviceId: String?,
        counts: WebCDLDashboardSnapshotCounts,
        overdue: WebCDLDashboardSnapshotOverdue
    ) {
        source = "iphone_dashboard"
        schemaVersion = 2
        self.capturedAt = capturedAt
        self.deviceId = deviceId
        self.counts = counts
        self.overdue = overdue
    }

    func legacyCountOnlyFallback() -> WebCDLDashboardSnapshotRequest {
        WebCDLDashboardSnapshotRequest(
            source: source,
            schemaVersion: 1,
            capturedAt: capturedAt,
            deviceId: deviceId,
            counts: counts,
            overdue: nil
        )
    }

    private init(
        source: String,
        schemaVersion: Int,
        capturedAt: Date,
        deviceId: String?,
        counts: WebCDLDashboardSnapshotCounts,
        overdue: WebCDLDashboardSnapshotOverdue?
    ) {
        self.source = source
        self.schemaVersion = schemaVersion
        self.capturedAt = capturedAt
        self.deviceId = deviceId
        self.counts = counts
        self.overdue = overdue
    }
}

struct WebCDLDashboardSnapshotResponse: Codable, Equatable {
    var snapshot: StoredWebCDLDashboardSnapshot?
}

struct StoredWebCDLDashboardSnapshot: Codable, Equatable {
    var source: String
    var schemaVersion: Int
    var capturedAt: Date
    var deviceId: String?
    var counts: WebCDLDashboardSnapshotCounts
    var overdue: WebCDLDashboardSnapshotOverdue?
    var updatedAt: Date
    var updatedByActorId: String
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

    var deniedArchiveStableId: UUID? {
        guard operation == WebCDLSyncOperation.archive.rawValue, error == "insufficient_role" else { return nil }
        return stableId
    }
}

struct WebCDLSyncTombstone: Codable, Equatable {
    var stableId: UUID
    var syncVersion: Int
    var updatedAt: Date
    var deletedAt: Date
}

struct WebCDLSyncPendingItem: Codable, Equatable {
    var stableId: UUID?
    var operation: WebCDLSyncOperation?
    var reason: String
    var serverSyncVersion: Int?
    var localBaseSyncVersion: Int?
    var fieldNamesChanged: [String]

    init(
        stableId: UUID?,
        operation: WebCDLSyncOperation?,
        reason: String,
        serverSyncVersion: Int?,
        localBaseSyncVersion: Int?,
        fieldNamesChanged: [String] = []
    ) {
        self.stableId = stableId
        self.operation = operation
        self.reason = reason
        self.serverSyncVersion = serverSyncVersion
        self.localBaseSyncVersion = localBaseSyncVersion
        self.fieldNamesChanged = fieldNamesChanged
    }

    enum CodingKeys: String, CodingKey {
        case stableId
        case operation
        case reason
        case serverSyncVersion
        case localBaseSyncVersion
        case fieldNamesChanged
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        stableId = try container.decodeIfPresent(UUID.self, forKey: .stableId)
        operation = try container.decodeIfPresent(WebCDLSyncOperation.self, forKey: .operation)
        reason = try container.decode(String.self, forKey: .reason)
        serverSyncVersion = try container.decodeIfPresent(Int.self, forKey: .serverSyncVersion)
        localBaseSyncVersion = try container.decodeIfPresent(Int.self, forKey: .localBaseSyncVersion)
        fieldNamesChanged = try container.decodeIfPresent([String].self, forKey: .fieldNamesChanged) ?? []
    }

    static func pulledCase(
        _ change: WebCDLSyncPulledCaseChange,
        reason: String
    ) -> WebCDLSyncPendingItem {
        WebCDLSyncPendingItem(
            stableId: change.stableId,
            operation: .upsert,
            reason: reason,
            serverSyncVersion: change.serverSyncVersion,
            localBaseSyncVersion: nil
        )
    }

    static func pulledTombstone(
        _ change: WebCDLSyncPulledTombstoneChange,
        reason: String
    ) -> WebCDLSyncPendingItem {
        WebCDLSyncPendingItem(
            stableId: change.stableId,
            operation: .archive,
            reason: reason,
            serverSyncVersion: change.serverSyncVersion,
            localBaseSyncVersion: nil
        )
    }

    static func applyConflict(_ conflict: WebCDLSyncApplyConflict) -> WebCDLSyncPendingItem {
        WebCDLSyncPendingItem(
            stableId: conflict.stableId,
            operation: conflict.operation,
            reason: conflict.reason,
            serverSyncVersion: conflict.serverSyncVersion,
            localBaseSyncVersion: conflict.localBaseSyncVersion,
            fieldNamesChanged: conflict.fieldNamesChanged
        )
    }

    static func pushConflict(_ conflict: WebCDLSyncConflict) -> WebCDLSyncPendingItem {
        WebCDLSyncPendingItem(
            stableId: conflict.stableId,
            operation: conflict.operation,
            reason: conflict.reason,
            serverSyncVersion: conflict.serverSyncVersion,
            localBaseSyncVersion: conflict.clientBaseSyncVersion,
            fieldNamesChanged: conflict.conflictingFields.sorted()
        )
    }

    static func rejectedPush(_ rejected: WebCDLSyncRejectedChange) -> WebCDLSyncPendingItem {
        rejectedPush(rejected, serverSyncVersion: nil)
    }

    static func rejectedPush(
        _ rejected: WebCDLSyncRejectedChange,
        serverSyncVersion: Int?
    ) -> WebCDLSyncPendingItem {
        WebCDLSyncPendingItem(
            stableId: rejected.stableId,
            operation: rejected.operation.flatMap(WebCDLSyncOperation.init(rawValue:)),
            reason: rejected.error,
            serverSyncVersion: serverSyncVersion,
            localBaseSyncVersion: nil,
            fieldNamesChanged: fieldNames(fromRejectedError: rejected.error)
        )
    }

    static func additionalPullPage() -> WebCDLSyncPendingItem {
        WebCDLSyncPendingItem(
            stableId: nil,
            operation: nil,
            reason: "additional_pull_page_pending",
            serverSyncVersion: nil,
            localBaseSyncVersion: nil
        )
    }

    private static func fieldNames(fromRejectedError error: String) -> [String] {
        let prefix = "invalid_case_record_"
        guard error.hasPrefix(prefix) else { return [] }
        let rawField = String(error.dropFirst(prefix.count))
        return rawField.isEmpty ? [] : [rawField]
    }
}

struct WebCDLCaseSyncEnvelope: Codable, Equatable {
    static let currentContractVersion = 1
    static let syntheticSmokePatientIdentifier = "SYNTHETIC, S9701"
    static let syntheticSmokeDoctorCaseId = "SYNC-SMOKE-S9701"

    var contractVersion: Int
    var recordType: String
    var record: Record
    var sync: SyncMetadata

    init(record: Record, sync: SyncMetadata) {
        contractVersion = Self.currentContractVersion
        recordType = "cdlCaseLog"
        self.record = record
        self.sync = sync
    }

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

    static func syntheticSmoke(
        stableId: UUID,
        sourceDeviceId: String?,
        now: Date,
        syncVersion: Int = 0,
        baseSyncVersion: Int = 0,
        patientIdentifier: String = Self.syntheticSmokePatientIdentifier,
        doctorCaseId: String = Self.syntheticSmokeDoctorCaseId
    ) -> WebCDLCaseSyncEnvelope {
        WebCDLCaseSyncEnvelope(
            record: Record(
                id: stableId,
                caseDate: now,
                direction: "Outgoing",
                status: "intake",
                providerName: "Synthetic Sync Smoke",
                patientIdentifier: patientIdentifier,
                caseType: "sync-smoke",
                priority: "routine",
                labName: "Synthetic Web Sync Lab",
                doctorCaseId: doctorCaseId,
                digitalCase: nil,
                deliveryMode: nil,
                product: nil,
                tooth: nil,
                shade: nil,
                shipDate: nil,
                estimatedArrivalAtCdl: nil,
                requestedReturnDate: nil,
                nextWalkoverDate: nil,
                sentToCdlAt: nil,
                receivedFromCdlAt: nil,
                completedAt: nil,
                cdlLastStatusRequestSentAt: nil,
                cdlFollowUpResponseSummary: nil,
                cdlPromisedReturnDate: nil,
                cdlFollowUpAfterDate: nil,
                cdlFollowUpRecordedAt: nil,
                cdlPartialReturnRecords: nil,
                needsReview: false
            ),
            sync: SyncMetadata(
                stableId: stableId,
                syncVersion: syncVersion,
                createdAt: now,
                updatedAt: now,
                deletedAt: nil,
                lastSyncedAt: nil,
                baseSyncVersion: baseSyncVersion,
                updateSource: "iphone",
                sourceDeviceId: sourceDeviceId,
                updatedByUserId: nil,
                conflict: nil
            )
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
        var digitalCase: Bool?
        var deliveryMode: String?
        var product: String?
        var tooth: String?
        var shade: String?
        var shipDate: Date?
        var estimatedArrivalAtCdl: Date?
        var requestedReturnDate: Date?
        var nextWalkoverDate: Date?
        var sentToCdlAt: Date?
        var receivedFromCdlAt: Date?
        var completedAt: Date?
        var cdlLastStatusRequestSentAt: Date?
        var cdlFollowUpResponseSummary: String?
        var cdlPromisedReturnDate: Date?
        var cdlFollowUpAfterDate: Date?
        var cdlFollowUpRecordedAt: Date?
        var cdlPartialReturnRecords: [String]?
        var needsReview: Bool

        init(
            id: UUID,
            caseDate: Date,
            direction: String,
            status: String,
            providerName: String,
            patientIdentifier: String,
            caseType: String,
            priority: String,
            labName: String,
            doctorCaseId: String?,
            digitalCase: Bool?,
            deliveryMode: String?,
            product: String?,
            tooth: String?,
            shade: String?,
            shipDate: Date?,
            estimatedArrivalAtCdl: Date?,
            requestedReturnDate: Date?,
            nextWalkoverDate: Date?,
            sentToCdlAt: Date?,
            receivedFromCdlAt: Date?,
            completedAt: Date?,
            cdlLastStatusRequestSentAt: Date?,
            cdlFollowUpResponseSummary: String?,
            cdlPromisedReturnDate: Date?,
            cdlFollowUpAfterDate: Date?,
            cdlFollowUpRecordedAt: Date?,
            cdlPartialReturnRecords: [String]?,
            needsReview: Bool
        ) {
            self.id = id
            self.caseDate = caseDate
            self.direction = direction
            self.status = status
            self.providerName = providerName
            self.patientIdentifier = patientIdentifier
            self.caseType = caseType
            self.priority = priority
            self.labName = labName
            self.doctorCaseId = doctorCaseId
            self.digitalCase = digitalCase
            self.deliveryMode = CDLCaseLog.trimmedValue(deliveryMode)
            self.product = product
            self.tooth = tooth
            self.shade = shade
            self.shipDate = shipDate
            self.estimatedArrivalAtCdl = estimatedArrivalAtCdl
            self.requestedReturnDate = requestedReturnDate
            self.nextWalkoverDate = nextWalkoverDate
            self.sentToCdlAt = sentToCdlAt
            self.receivedFromCdlAt = receivedFromCdlAt
            self.completedAt = completedAt
            self.cdlLastStatusRequestSentAt = cdlLastStatusRequestSentAt
            self.cdlFollowUpResponseSummary = CDLCaseLog.trimmedValue(cdlFollowUpResponseSummary)
            self.cdlPromisedReturnDate = cdlPromisedReturnDate
            self.cdlFollowUpAfterDate = cdlFollowUpAfterDate
            self.cdlFollowUpRecordedAt = cdlFollowUpRecordedAt
            self.cdlPartialReturnRecords = cdlPartialReturnRecords
            self.needsReview = needsReview
        }

        init(row: CDLCaseLog) {
            id = row.id
            caseDate = row.date
            direction = WebCDLSyncCanonicalCaseValues.direction(row.direction) ?? row.direction
            status = WebCDLSyncCanonicalCaseValues.status(row.status) ?? row.status
            providerName = row.provider
            patientIdentifier = row.patientId.trimmingCharacters(in: .whitespacesAndNewlines)
            caseType = row.caseType
            priority = WebCDLSyncCanonicalCaseValues.priority(row.priority) ?? row.priority
            labName = row.resolvedLabName
            doctorCaseId = WebCDLSyncCanonicalCaseValues.optionalDoctorCaseIdForSync(row.docCaseId)
            digitalCase = row.digitalCase
            deliveryMode = WebCDLSyncCanonicalCaseValues.optionalDeliveryModeForSync(row.deliveryMode)
            product = WebCDLSyncCanonicalCaseValues.optionalProductForSync(row.product)
            tooth = WebCDLSyncCanonicalCaseValues.optionalToothForSync(row.tooth)
            shade = WebCDLSyncCanonicalCaseValues.optionalShadeForSync(row.shade)
            shipDate = row.shipDate
            estimatedArrivalAtCdl = row.estimatedArrivalAtCdl
            requestedReturnDate = row.requestedReturnDate
            nextWalkoverDate = row.nextWalkoverDate
            sentToCdlAt = row.sentToCdlAt
            receivedFromCdlAt = row.receivedFromCdlAt
            completedAt = row.completedAt
            cdlLastStatusRequestSentAt = row.cdlLastStatusRequestSentAt
            cdlFollowUpResponseSummary = WebCDLSyncCanonicalCaseValues
                .optionalFollowUpResponseSummaryForSync(row.cdlFollowUpResponseSummary)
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
            try encodeNullable(doctorCaseId, forKey: .doctorCaseId, into: &container)
            try encodeNullable(digitalCase, forKey: .digitalCase, into: &container)
            try encodeNullable(deliveryMode, forKey: .deliveryMode, into: &container)
            try encodeNullable(product, forKey: .product, into: &container)
            try encodeNullable(tooth, forKey: .tooth, into: &container)
            try encodeNullable(shade, forKey: .shade, into: &container)
            try encodeNullable(shipDate, forKey: .shipDate, into: &container)
            try encodeNullable(estimatedArrivalAtCdl, forKey: .estimatedArrivalAtCdl, into: &container)
            try encodeNullable(requestedReturnDate, forKey: .requestedReturnDate, into: &container)
            try encodeNullable(nextWalkoverDate, forKey: .nextWalkoverDate, into: &container)
            try encodeNullable(sentToCdlAt, forKey: .sentToCdlAt, into: &container)
            try encodeNullable(receivedFromCdlAt, forKey: .receivedFromCdlAt, into: &container)
            try encodeNullable(completedAt, forKey: .completedAt, into: &container)
            try encodeNullable(cdlLastStatusRequestSentAt, forKey: .cdlLastStatusRequestSentAt, into: &container)
            try encodeNullable(cdlFollowUpResponseSummary, forKey: .cdlFollowUpResponseSummary, into: &container)
            try encodeNullable(cdlPromisedReturnDate, forKey: .cdlPromisedReturnDate, into: &container)
            try encodeNullable(cdlFollowUpAfterDate, forKey: .cdlFollowUpAfterDate, into: &container)
            try encodeNullable(cdlFollowUpRecordedAt, forKey: .cdlFollowUpRecordedAt, into: &container)
            try encodeNullable(cdlPartialReturnRecords, forKey: .cdlPartialReturnRecords, into: &container)
            try container.encode(needsReview, forKey: .needsReview)
        }
    }

    struct SyncMetadata: Codable, Equatable {
        var stableId: UUID
        var syncVersion: Int
        var createdAt: Date
        var updatedAt: Date
        var deletedAt: Date?
        var lastSyncedAt: Date?
        var baseSyncVersion: Int?
        var updateSource: String
        var sourceDeviceId: String?
        var updatedByUserId: String?
        var conflict: ConflictMetadata?

        init(
            stableId: UUID,
            syncVersion: Int,
            createdAt: Date,
            updatedAt: Date,
            deletedAt: Date?,
            lastSyncedAt: Date?,
            baseSyncVersion: Int?,
            updateSource: String,
            sourceDeviceId: String?,
            updatedByUserId: String?,
            conflict: ConflictMetadata?
        ) {
            self.stableId = stableId
            self.syncVersion = syncVersion
            self.createdAt = createdAt
            self.updatedAt = updatedAt
            self.deletedAt = deletedAt
            self.lastSyncedAt = lastSyncedAt
            self.baseSyncVersion = baseSyncVersion
            self.updateSource = updateSource
            self.sourceDeviceId = sourceDeviceId
            self.updatedByUserId = updatedByUserId
            self.conflict = conflict
        }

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
            try encodeNullable(deletedAt, forKey: .deletedAt, into: &container)
            try encodeNullable(lastSyncedAt, forKey: .lastSyncedAt, into: &container)
            try encodeNullable(baseSyncVersion, forKey: .baseSyncVersion, into: &container)
            try container.encode(updateSource, forKey: .updateSource)
            try encodeNullable(sourceDeviceId, forKey: .sourceDeviceId, into: &container)
            try encodeNullable(updatedByUserId, forKey: .updatedByUserId, into: &container)
            try encodeNullable(conflict, forKey: .conflict, into: &container)
        }
    }

    struct ConflictMetadata: Codable, Equatable {
        var code: String
        var conflictingFields: [String]
        var serverSyncVersion: Int
        var clientBaseSyncVersion: Int?
        var resolutionRequired: Bool

        enum CodingKeys: String, CodingKey {
            case code
            case conflictingFields
            case serverSyncVersion
            case clientBaseSyncVersion
            case resolutionRequired
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encode(code, forKey: .code)
            try container.encode(conflictingFields, forKey: .conflictingFields)
            try container.encode(serverSyncVersion, forKey: .serverSyncVersion)
            try encodeNullable(clientBaseSyncVersion, forKey: .clientBaseSyncVersion, into: &container)
            try container.encode(resolutionRequired, forKey: .resolutionRequired)
        }
    }
}

private func encodeNullable<Value: Encodable, Key: CodingKey>(
    _ value: Value?,
    forKey key: Key,
    into container: inout KeyedEncodingContainer<Key>
) throws {
    if let value {
        try container.encode(value, forKey: key)
    } else {
        try container.encodeNil(forKey: key)
    }
}

struct WebCDLSyncPendingSummary: Codable, Equatable {
    var pulledChangesNeedingApply: Int
    var conflictingPulledChanges: Int
    var skippedExistingInserts: Int
    var skippedMissingUpdates: Int
    var skippedLocallyChangedUpdates: Int
    var skippedArchives: Int
    var additionalPullPages: Int
    var postPushServerChanges: Int
    var pushConflicts: Int
    var pushRejected: Int

    static let empty = WebCDLSyncPendingSummary(
        pulledChangesNeedingApply: 0,
        conflictingPulledChanges: 0,
        skippedExistingInserts: 0,
        skippedMissingUpdates: 0,
        skippedLocallyChangedUpdates: 0,
        skippedArchives: 0,
        additionalPullPages: 0,
        postPushServerChanges: 0,
        pushConflicts: 0,
        pushRejected: 0
    )

    var issueCount: Int {
        pulledChangesNeedingApply +
            conflictingPulledChanges +
            skippedExistingInserts +
            skippedMissingUpdates +
            skippedLocallyChangedUpdates +
            skippedArchives +
            additionalPullPages +
            postPushServerChanges +
            pushConflicts +
            pushRejected
    }

    var hasIssues: Bool {
        issueCount > 0
    }

    static func fromApplyPlan(
        _ plan: WebCDLSyncApplyPlan,
        hasMore: Bool
    ) -> WebCDLSyncPendingSummary {
        WebCDLSyncPendingSummary(
            pulledChangesNeedingApply: plan.inserts.count + plan.updates.count + plan.archives.count,
            conflictingPulledChanges: plan.conflicts.count,
            skippedExistingInserts: 0,
            skippedMissingUpdates: 0,
            skippedLocallyChangedUpdates: 0,
            skippedArchives: 0,
            additionalPullPages: hasMore ? 1 : 0,
            postPushServerChanges: 0,
            pushConflicts: 0,
            pushRejected: 0
        )
    }

    @MainActor
    static func fromApplyResult(
        _ result: WebCDLSyncLocalApplyResult,
        additionalPullPages: Int
    ) -> WebCDLSyncPendingSummary {
        WebCDLSyncPendingSummary(
            pulledChangesNeedingApply: 0,
            conflictingPulledChanges: result.conflicts,
            skippedExistingInserts: result.skippedExistingInserts,
            skippedMissingUpdates: result.skippedMissingUpdates,
            skippedLocallyChangedUpdates: result.skippedLocallyChangedUpdates,
            skippedArchives: result.skippedArchives,
            additionalPullPages: additionalPullPages,
            postPushServerChanges: 0,
            pushConflicts: 0,
            pushRejected: 0
        )
    }

    func adding(_ other: WebCDLSyncPendingSummary) -> WebCDLSyncPendingSummary {
        WebCDLSyncPendingSummary(
            pulledChangesNeedingApply: pulledChangesNeedingApply + other.pulledChangesNeedingApply,
            conflictingPulledChanges: conflictingPulledChanges + other.conflictingPulledChanges,
            skippedExistingInserts: skippedExistingInserts + other.skippedExistingInserts,
            skippedMissingUpdates: skippedMissingUpdates + other.skippedMissingUpdates,
            skippedLocallyChangedUpdates: skippedLocallyChangedUpdates + other.skippedLocallyChangedUpdates,
            skippedArchives: skippedArchives + other.skippedArchives,
            additionalPullPages: additionalPullPages + other.additionalPullPages,
            postPushServerChanges: postPushServerChanges + other.postPushServerChanges,
            pushConflicts: pushConflicts + other.pushConflicts,
            pushRejected: pushRejected + other.pushRejected
        )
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
    var localCasesScanned: Int
    var preparedLocalChanges: Int
    var unsyncableLocalCasesNotSent: Int
    var unchangedLocalCasesNotSent: Int
    var accepted: Int
    var conflicts: Int
    var rejected: Int
    var pendingSummary: WebCDLSyncPendingSummary
    var conflictsResolved: Int
    var resolvedUsingIPhone: Int
    var resolvedUsingWeb: Int
    var retriablePending: Int
    var nonRetriablePending: Int
    var nextRetryAt: Date?
    var lastRetryReason: String?
    var lastCursor: String?
    var completedAt: Date?
    var replayedFeed: Bool

    init(
        status: Status,
        pulledCases: Int,
        pulledTombstones: Int,
        pulledChangesPendingApply: Int,
        localCasesScanned: Int = 0,
        preparedLocalChanges: Int,
        unsyncableLocalCasesNotSent: Int = 0,
        unchangedLocalCasesNotSent: Int = 0,
        accepted: Int,
        conflicts: Int,
        rejected: Int,
        pendingSummary: WebCDLSyncPendingSummary = .empty,
        conflictsResolved: Int = 0,
        resolvedUsingIPhone: Int = 0,
        resolvedUsingWeb: Int = 0,
        retriablePending: Int = 0,
        nonRetriablePending: Int = 0,
        nextRetryAt: Date? = nil,
        lastRetryReason: String? = nil,
        lastCursor: String?,
        completedAt: Date?,
        replayedFeed: Bool = false
    ) {
        self.status = status
        self.pulledCases = pulledCases
        self.pulledTombstones = pulledTombstones
        self.pulledChangesPendingApply = pulledChangesPendingApply
        self.localCasesScanned = localCasesScanned
        self.preparedLocalChanges = preparedLocalChanges
        self.unsyncableLocalCasesNotSent = unsyncableLocalCasesNotSent
        self.unchangedLocalCasesNotSent = unchangedLocalCasesNotSent
        self.accepted = accepted
        self.conflicts = conflicts
        self.rejected = rejected
        self.pendingSummary = pendingSummary
        self.conflictsResolved = conflictsResolved
        self.resolvedUsingIPhone = resolvedUsingIPhone
        self.resolvedUsingWeb = resolvedUsingWeb
        self.retriablePending = retriablePending
        self.nonRetriablePending = nonRetriablePending
        self.nextRetryAt = nextRetryAt
        self.lastRetryReason = lastRetryReason
        self.lastCursor = lastCursor
        self.completedAt = completedAt
        self.replayedFeed = replayedFeed
    }

    static func disabled() -> WebCDLSyncSummary {
        WebCDLSyncSummary(
            status: .disabled,
            pulledCases: 0,
            pulledTombstones: 0,
            pulledChangesPendingApply: 0,
            localCasesScanned: 0,
            preparedLocalChanges: 0,
            unsyncableLocalCasesNotSent: 0,
            unchangedLocalCasesNotSent: 0,
            accepted: 0,
            conflicts: 0,
            rejected: 0,
            pendingSummary: .empty,
            conflictsResolved: 0,
            resolvedUsingIPhone: 0,
            resolvedUsingWeb: 0,
            retriablePending: 0,
            nonRetriablePending: 0,
            nextRetryAt: nil,
            lastRetryReason: nil,
            lastCursor: nil,
            completedAt: nil
        )
    }

    enum CodingKeys: String, CodingKey {
        case status
        case pulledCases
        case pulledTombstones
        case pulledChangesPendingApply
        case localCasesScanned
        case preparedLocalChanges
        case unsyncableLocalCasesNotSent
        case unchangedLocalCasesNotSent
        case accepted
        case conflicts
        case rejected
        case pendingSummary
        case conflictsResolved
        case resolvedUsingIPhone
        case resolvedUsingWeb
        case retriablePending
        case nonRetriablePending
        case nextRetryAt
        case lastRetryReason
        case lastCursor
        case completedAt
        case replayedFeed
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        status = try container.decode(Status.self, forKey: .status)
        pulledCases = try container.decode(Int.self, forKey: .pulledCases)
        pulledTombstones = try container.decode(Int.self, forKey: .pulledTombstones)
        pulledChangesPendingApply = try container.decode(Int.self, forKey: .pulledChangesPendingApply)
        localCasesScanned = try container.decodeIfPresent(Int.self, forKey: .localCasesScanned) ?? 0
        preparedLocalChanges = try container.decode(Int.self, forKey: .preparedLocalChanges)
        unsyncableLocalCasesNotSent = try container.decodeIfPresent(
            Int.self,
            forKey: .unsyncableLocalCasesNotSent
        ) ?? 0
        unchangedLocalCasesNotSent = try container.decodeIfPresent(
            Int.self,
            forKey: .unchangedLocalCasesNotSent
        ) ?? 0
        accepted = try container.decode(Int.self, forKey: .accepted)
        conflicts = try container.decode(Int.self, forKey: .conflicts)
        rejected = try container.decode(Int.self, forKey: .rejected)
        pendingSummary = try container.decodeIfPresent(
            WebCDLSyncPendingSummary.self,
            forKey: .pendingSummary
        ) ?? .empty
        conflictsResolved = try container.decodeIfPresent(Int.self, forKey: .conflictsResolved) ?? 0
        resolvedUsingIPhone = try container.decodeIfPresent(Int.self, forKey: .resolvedUsingIPhone) ?? 0
        resolvedUsingWeb = try container.decodeIfPresent(Int.self, forKey: .resolvedUsingWeb) ?? 0
        retriablePending = try container.decodeIfPresent(Int.self, forKey: .retriablePending) ?? 0
        nonRetriablePending = try container.decodeIfPresent(Int.self, forKey: .nonRetriablePending) ?? 0
        nextRetryAt = try container.decodeIfPresent(Date.self, forKey: .nextRetryAt)
        lastRetryReason = try container.decodeIfPresent(String.self, forKey: .lastRetryReason)
        lastCursor = try container.decodeIfPresent(String.self, forKey: .lastCursor)
        completedAt = try container.decodeIfPresent(Date.self, forKey: .completedAt)
        replayedFeed = try container.decodeIfPresent(Bool.self, forKey: .replayedFeed) ?? false
    }
}

extension WebCDLSyncSummary {
    func withRetrySnapshot(_ snapshot: WebCDLSyncRetrySnapshot) -> WebCDLSyncSummary {
        var copy = self
        copy.retriablePending = snapshot.retriablePending
        copy.nonRetriablePending = snapshot.nonRetriablePending
        copy.nextRetryAt = snapshot.nextRetryAt
        copy.lastRetryReason = snapshot.lastRetryReason
        return copy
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

    static func parseDate(_ value: String) -> Date? {
        fractionalFormatter.date(from: value) ?? standardFormatter.date(from: value)
    }

    static func makeDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let value = try container.decode(String.self)
            if let date = parseDate(value) {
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
