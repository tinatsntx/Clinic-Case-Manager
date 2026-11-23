import Foundation

struct ImprovementRemoteConfigV1: Decodable, Equatable, Sendable {
    static let schemaVersion = "1.0.0"

    enum Source: String, Decodable, Sendable { case builtin, release }
    enum LayoutDensity: String, Decodable, Sendable { case compact, comfortable }
    enum DefaultTab: String, Decodable, Sendable { case overview, cases, tasks, caseproof }
    enum DefaultSort: String, Decodable, Sendable {
        case updatedDescending = "updated_desc"
        case dueDateAscending = "due_date_asc"
        case priorityDescending = "priority_desc"
    }
    enum Shortcut: String, Decodable, Sendable {
        case newCase = "new_case"
        case scanPacket = "scan_packet"
        case reviewQueue = "review_queue"
        case syncStatus = "sync_status"
    }
    enum WorkflowPresentation: String, Decodable, Sendable { case guided, standard }

    let schemaVersion: String
    let configVersion: ImprovementVersionToken
    let source: Source
    let activeReleaseId: String?
    let rollbackAvailable: Bool
    let layoutDensity: LayoutDensity
    let defaultTab: DefaultTab
    let defaultSort: DefaultSort
    let optionalShortcuts: [Shortcut]
    let workflowPresentation: WorkflowPresentation

    var isValidExactScopeResponse: Bool {
        let releaseIdentityIsValid = switch source {
        case .builtin:
            activeReleaseId == nil
        case .release:
            activeReleaseId.flatMap { UUID(uuidString: $0) } != nil
        }
        return schemaVersion == Self.schemaVersion &&
            optionalShortcuts.count <= 4 &&
            Set(optionalShortcuts.map(\.rawValue)).count == optionalShortcuts.count &&
            releaseIdentityIsValid
    }
}

struct ImprovementEventUploadReceiptV1: Decodable, Equatable, Sendable {
    let schemaVersion: String
    let accepted: Int
    let duplicates: Int
    let expiredPruned: Int

    func matches(eventCount: Int) -> Bool {
        schemaVersion == ImprovementEventBatchV1.schemaVersion &&
            (0...eventCount).contains(accepted) &&
            (0...eventCount).contains(duplicates) &&
            expiredPruned >= 0 &&
            accepted + duplicates == eventCount
    }
}

protocol ImprovementEventRemoteClient {
    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1
    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1
}

protocol ImprovementEventOutboxUploading: AnyObject {
    func status() -> ImprovementOutboxStatus
    func dequeueBatch(limit: Int) throws -> ImprovementEventBatchReservationV1?
    func encodedBatch(for reservationId: UUID) throws -> Data
    func acknowledge(reservationId: UUID, eventIDs: [UUID]) throws -> ImprovementAckResult
}

/// A leniently decoded, exact-scope-checked config plus the raw response body it came from.
struct ImprovementFetchedRemoteConfigV1: Sendable {
    let config: ImprovementRemoteConfigV1
    let rawBody: Data
}

/// Config-apply transport. Separate from `ImprovementEventRemoteClient` so the upload pre-check
/// stays lenient; `ImprovementConfigurationService` runs the exact top-level key check on
/// `rawBody` before anything is applied.
protocol ImprovementConfigurationRemoteClient {
    func fetchImprovementConfigResponse() async throws -> ImprovementFetchedRemoteConfigV1
}

extension ImprovementEventOutbox: ImprovementEventOutboxUploading {}
extension WebCDLSyncClient: ImprovementEventRemoteClient {}
extension WebCDLSyncClient: ImprovementConfigurationRemoteClient {}

enum ImprovementUploadOutcome: Equatable, Sendable {
    case uploaded(accepted: Int, duplicates: Int)
    case noEvents
    case collectionDisabled
    case oidcConfigurationRequired
    case authenticationRequired
    case exactScopeRequired
    case unavailable
    case networkUnavailable
    case retainedForRetry

    var message: String {
        switch self {
        case let .uploaded(accepted, duplicates):
            return "Upload complete: \(accepted) accepted, \(duplicates) already received."
        case .noEvents:
            return "No queued improvement events to upload."
        case .collectionDisabled:
            return "Collection is off. No events were uploaded."
        case .oidcConfigurationRequired:
            return "Connect and verify Microsoft Entra web sync before uploading."
        case .authenticationRequired:
            return "The saved sign-in is no longer valid. Sign in again before uploading."
        case .exactScopeRequired:
            return "The backend could not verify one exact account scope. Queued events remain on this device."
        case .unavailable:
            return "Improvement upload is unavailable. Queued events remain on this device."
        case .networkUnavailable:
            return "The backend could not be reached. Queued events remain on this device."
        case .retainedForRetry:
            return "The upload result could not be verified. Queued events remain on this device."
        }
    }

    var isFailure: Bool {
        switch self {
        case .uploaded, .noEvents:
            return false
        case .collectionDisabled, .oidcConfigurationRequired, .authenticationRequired,
             .exactScopeRequired, .unavailable, .networkUnavailable, .retainedForRetry:
            return true
        }
    }
}

struct ImprovementEventUploadService {
    typealias RemoteClientFactory = () throws -> any ImprovementEventRemoteClient

    private let outbox: any ImprovementEventOutboxUploading
    private let hasSavedOIDCConfiguration: () -> Bool
    private let makeRemoteClient: RemoteClientFactory
    private let batchLimit: Int

    init(
        outbox: any ImprovementEventOutboxUploading,
        hasSavedOIDCConfiguration: @escaping () -> Bool,
        makeRemoteClient: @escaping RemoteClientFactory,
        batchLimit: Int = 100
    ) {
        self.outbox = outbox
        self.hasSavedOIDCConfiguration = hasSavedOIDCConfiguration
        self.makeRemoteClient = makeRemoteClient
        self.batchLimit = max(1, min(batchLimit, 100))
    }

    static func live(
        outbox: ImprovementEventOutbox = .shared,
        settings: WebCDLSyncConnectionSettings = .shared
    ) -> ImprovementEventUploadService {
        ImprovementEventUploadService(
            outbox: outbox,
            hasSavedOIDCConfiguration: {
                settings.hasSavedOIDCConfigurationForImprovementUpload
            },
            makeRemoteClient: {
                try WebCDLSyncClient(
                    baseURLString: settings.backendURL,
                    authTokenProvider: { try await settings.validOIDCAccessTokenForImprovementUpload() }
                )
            }
        )
    }

    func uploadNow() async -> ImprovementUploadOutcome {
        guard outbox.status().collectionEnabled else { return .collectionDisabled }
        guard hasSavedOIDCConfiguration() else { return .oidcConfigurationRequired }

        let client: any ImprovementEventRemoteClient
        do {
            client = try makeRemoteClient()
            let config = try await client.fetchImprovementConfig()
            guard config.isValidExactScopeResponse else { return .retainedForRetry }
        } catch {
            return outcome(for: error)
        }

        let reservation: ImprovementEventBatchReservationV1
        let encodedBatch: Data
        do {
            guard let nextReservation = try outbox.dequeueBatch(limit: batchLimit) else {
                return outbox.status().collectionEnabled ? .noEvents : .collectionDisabled
            }
            reservation = nextReservation
            encodedBatch = try outbox.encodedBatch(for: reservation.reservationId)
        } catch {
            return .retainedForRetry
        }

        guard outbox.status().collectionEnabled else { return .collectionDisabled }

        do {
            let receipt = try await client.postImprovementEventBatch(encodedBatch: encodedBatch)
            guard receipt.matches(eventCount: reservation.batch.events.count) else {
                return .retainedForRetry
            }
            _ = try outbox.acknowledge(
                reservationId: reservation.reservationId,
                eventIDs: reservation.batch.events.map(\.eventId)
            )
            return .uploaded(accepted: receipt.accepted, duplicates: receipt.duplicates)
        } catch {
            return outcome(for: error)
        }
    }

    private func outcome(for error: Error) -> ImprovementUploadOutcome {
        guard let syncError = error as? WebCDLSyncError else {
            if error is WebCDLSyncOIDCDeviceCodeAuthError { return .authenticationRequired }
            return .retainedForRetry
        }
        switch syncError {
        case .missingAuthToken, .unauthorized:
            return .authenticationRequired
        case .insufficientRole:
            return .exactScopeRequired
        case .invalidBackendURL:
            return .oidcConfigurationRequired
        case .networkUnavailable:
            return .networkUnavailable
        case .syncDisabled, .rateLimited, .serverUnavailable:
            return .unavailable
        case .conflict, .payloadTooLarge, .invalidResponse:
            return .retainedForRetry
        }
    }
}
