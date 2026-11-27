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

/// What the upload loop needs from the outbox. Deliberately excludes `status()` (which JSON-encodes the whole queue
/// for its byte count): the loop uses the cheap `uploadCounts(eligibility:)` instead (#162 F2).
protocol ImprovementEventOutboxUploading: AnyObject {
    func uploadCounts(eligibility: ImprovementUploadEligibility) -> ImprovementOutboxUploadCounts
    func dequeueBatch(limit: Int, eligibility: ImprovementUploadEligibility) throws -> ImprovementEventBatchReservationV1?
    func encodedBatch(for reservationId: UUID) throws -> Data
    func acknowledge(reservationId: UUID, eventIDs: [UUID]) throws -> ImprovementAckResult
    func queuedEventCount(matching eventIDs: Set<UUID>) -> Int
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
    /// Receives the run's connection binding (nil when no identity provider is configured).
    typealias BoundRemoteClientFactory = (ImprovementUploadConnectionBinding?) throws -> any ImprovementEventRemoteClient

    private let outbox: any ImprovementEventOutboxUploading
    /// Async so the live check can read the SwiftUI-editable settings on the main actor.
    private let hasSavedOIDCConfiguration: () async -> Bool
    private let currentConnectionIdentity: ImprovementUploadConnectionBinding.IdentityProvider?
    private let makeRemoteClient: BoundRemoteClientFactory
    private let batchLimit: Int
    let maxBatchesPerRun: Int

    /// Unbound form (tests and callers that manage their own connection). No connection-change detection and no
    /// capture-identity filtering: it uploads with `.unrestricted` eligibility. `live` never uses this form.
    init(
        outbox: any ImprovementEventOutboxUploading,
        hasSavedOIDCConfiguration: @escaping () async -> Bool,
        makeRemoteClient: @escaping RemoteClientFactory,
        batchLimit: Int = 100,
        maxBatchesPerRun: Int? = nil
    ) {
        self.init(
            outbox: outbox,
            hasSavedOIDCConfiguration: hasSavedOIDCConfiguration,
            currentConnectionIdentity: nil,
            makeBoundRemoteClient: { _ in try makeRemoteClient() },
            batchLimit: batchLimit,
            maxBatchesPerRun: maxBatchesPerRun
        )
    }

    /// Bound form. When `currentConnectionIdentity` is set, each run captures the identity before its first request,
    /// stops with `.connectionChanged` before reserving or posting if it changes, and hands the binding to the client
    /// factory so every request's token is checked against it (see `ImprovementUploadConnectionBinding`).
    /// The run uploads only events stamped with the bound capture identity; it stops with `.identityUnverifiable`
    /// when the signed-in subject cannot be read, and with `.heldForAccount` when no queued event belongs to it.
    init(
        outbox: any ImprovementEventOutboxUploading,
        hasSavedOIDCConfiguration: @escaping () async -> Bool,
        currentConnectionIdentity: ImprovementUploadConnectionBinding.IdentityProvider?,
        makeBoundRemoteClient: @escaping BoundRemoteClientFactory,
        batchLimit: Int = 100,
        maxBatchesPerRun: Int? = nil
    ) {
        self.outbox = outbox
        self.hasSavedOIDCConfiguration = hasSavedOIDCConfiguration
        self.currentConnectionIdentity = currentConnectionIdentity
        self.makeRemoteClient = makeBoundRemoteClient
        let clampedBatchLimit = max(1, min(batchLimit, 100))
        self.batchLimit = clampedBatchLimit
        self.maxBatchesPerRun = max(1, maxBatchesPerRun ?? Self.defaultMaxBatchesPerRun(batchLimit: clampedBatchLimit))
    }

    /// Enough batches to drain a full outbox (10,000 events) plus one, so a run is always bounded.
    static func defaultMaxBatchesPerRun(batchLimit: Int) -> Int {
        let limit = max(1, min(batchLimit, 100))
        return (ImprovementEventOutbox.maximumEventCount + limit - 1) / limit + 1
    }

    static func live(
        outbox: ImprovementEventOutbox = .shared,
        settings: WebCDLSyncConnectionSettings = .shared
    ) -> ImprovementEventUploadService {
        ImprovementEventUploadService(
            outbox: outbox,
            hasSavedOIDCConfiguration: {
                await MainActor.run { settings.hasSavedOIDCConfigurationForImprovementUpload }
            },
            currentConnectionIdentity: {
                // `backendURL` is @Published and edited by SwiftUI on the main thread; read it there.
                await MainActor.run { settings.improvementUploadConnectionIdentity }
            },
            makeBoundRemoteClient: { binding in
                guard let binding else { throw WebCDLSyncError.invalidBackendURL }
                // The base URL is the saved backend captured for this run, not whatever is in the edit field later.
                return try WebCDLSyncClient(
                    baseURLString: binding.boundIdentity.backendURL,
                    authTokenProvider: {
                        try await binding.boundAccessToken {
                            try await settings.validOIDCAccessTokenForImprovementUpload()
                        }
                    }
                )
            }
        )
    }

    /// Single-batch upload (one reservation per call). Kept for compatibility; the settings screen uses `uploadAll`.
    func uploadNow() async -> ImprovementUploadOutcome {
        let client: any ImprovementEventRemoteClient
        let binding: ImprovementUploadConnectionBinding?
        let eligibility: ImprovementUploadEligibility
        switch await preflight() {
        case let .stopped(reason):
            return Self.singleBatchOutcome(for: reason)
        case let .ready(readyClient, readyBinding, readyEligibility):
            client = readyClient
            binding = readyBinding
            eligibility = readyEligibility
        }

        switch await uploadNextBatch(client: client, binding: binding, eligibility: eligibility, alreadyAcknowledgedThisRun: []) {
        case .empty:
            let counts = outbox.uploadCounts(eligibility: eligibility)
            return counts.queued > 0
                ? Self.singleBatchOutcome(for: Self.heldReason(counts))
                : .noEvents
        case let .stopped(reason):
            return Self.singleBatchOutcome(for: reason)
        case let .uploaded(receipt, _, _):
            return .uploaded(accepted: receipt.accepted, duplicates: receipt.duplicates)
        }
    }

    /// Uploads batches of at most `batchLimit` events until the queue is empty or the first failure.
    ///
    /// - Account scope is verified once per run with `GET /v1/improvement/config`; every POST is still
    ///   authenticated with a freshly provided token and scope-checked by the server.
    /// - Events leave the device only through `acknowledge` after a receipt that matches that exact reservation.
    /// - Any failure stops the run without removing anything. The reserved batch stays persisted, so the next
    ///   run re-sends the same event IDs (the server deduplicates by event ID; acknowledge is idempotent).
    /// - The run is bound to the connection that passed preflight; if the saved backend, account or sign-in
    ///   changes, it stops with `.connectionChanged` before reserving or sending anything else.
    /// - The loop is bounded by `maxBatchesPerRun`. It stops with `.noProgress` when an acknowledged batch's events
    ///   are still queued afterwards, when an event acknowledged earlier in this run is offered again, or when an
    ///   acknowledgement removed nothing and the queue did not shrink. A flat queue alone is not treated as
    ///   no progress, because events recorded during the run legitimately refill it; the batch cap bounds that case.
    /// - Once an acknowledged batch leaves no eligible event the run is `.completed`, even if it was cancelled
    ///   meanwhile. Reported remaining counts are every queued event, including ones held for another account or
    ///   awaiting confirmation; those are never sent or removed by this run.
    /// - Queue counts come from `uploadCounts` (no JSON encoding), never `status()`.
    func uploadAll(
        onProgress: ((ImprovementUploadProgress) async -> Void)? = nil
    ) async -> ImprovementUploadRunOutcome {
        let client: any ImprovementEventRemoteClient
        let binding: ImprovementUploadConnectionBinding?
        let eligibility: ImprovementUploadEligibility
        switch await preflight() {
        case let .stopped(reason):
            return .failed(reason, remainingEventCount: outbox.uploadCounts(eligibility: .unrestricted).queued)
        case let .ready(readyClient, readyBinding, readyEligibility):
            client = readyClient
            binding = readyBinding
            eligibility = readyEligibility
        }

        var batchesCompleted = 0
        var accepted = 0
        var duplicates = 0
        var lastRemaining = 0 // always set by the first loop iteration before it is read (maxBatchesPerRun >= 1)
        var lastEligible = 0
        var acknowledgedThisRun = Set<UUID>()

        func progress(remaining: Int) -> ImprovementUploadProgress {
            ImprovementUploadProgress(
                batchesCompleted: batchesCompleted,
                accepted: accepted,
                duplicates: duplicates,
                remainingEventCount: remaining
            )
        }

        func stop(_ reason: ImprovementUploadStopReason) -> ImprovementUploadRunOutcome {
            let remaining = outbox.uploadCounts(eligibility: eligibility).queued
            guard batchesCompleted > 0 else { return .failed(reason, remainingEventCount: remaining) }
            return .partial(progress(remaining: remaining), stoppedBy: reason)
        }

        /// Every eligible event was acknowledged. If only this account's out-of-window events remain (round 6,
        /// Astra P3), the run reports that dedicated reason rather than plain completion; nothing else changes.
        func drained(_ counts: ImprovementOutboxUploadCounts) -> ImprovementUploadRunOutcome {
            if Self.heldReason(counts) == .heldOutsideServerWindow {
                return .partial(progress(remaining: counts.queued), stoppedBy: .heldOutsideServerWindow)
            }
            return .completed(progress(remaining: counts.queued))
        }

        for _ in 0..<maxBatchesPerRun {
            // Checked before dequeue so a cancelled or rebound run never creates a fresh reservation.
            if Task.isCancelled { return stop(.cancelled) }
            if let binding, !(await binding.isStillBound()) { return stop(.connectionChanged) }

            let remainingBefore = outbox.uploadCounts(eligibility: eligibility).queued
            switch await uploadNextBatch(
                client: client,
                binding: binding,
                eligibility: eligibility,
                alreadyAcknowledgedThisRun: acknowledgedThisRun
            ) {
            case .empty:
                let counts = outbox.uploadCounts(eligibility: eligibility)
                guard batchesCompleted > 0 else {
                    return counts.queued > 0 ? .failed(Self.heldReason(counts), remainingEventCount: counts.queued) : .noEvents
                }
                return drained(counts)
            case let .stopped(reason):
                return stop(reason)
            case let .uploaded(receipt, eventIDs, ackResult):
                batchesCompleted += 1
                accepted += receipt.accepted
                duplicates += receipt.duplicates
                acknowledgedThisRun.formUnion(eventIDs)
                let counts = outbox.uploadCounts(eligibility: eligibility)
                lastRemaining = counts.queued
                lastEligible = counts.eligible
                let acknowledgedEventsStillQueued = outbox.queuedEventCount(matching: Set(eventIDs)) > 0
                let acknowledgementRemovedNothing = ackResult == .alreadyAcknowledged && lastRemaining >= remainingBefore
                if acknowledgedEventsStillQueued || acknowledgementRemovedNothing {
                    return .partial(progress(remaining: lastRemaining), stoppedBy: .noProgress)
                }
                await onProgress?(progress(remaining: lastRemaining))
                // The last eligible batch was acknowledged: report completion even if cancellation arrived meanwhile.
                if lastEligible == 0 { return drained(counts) }
            }
        }

        guard lastEligible > 0 else { return drained(outbox.uploadCounts(eligibility: eligibility)) }
        return .partial(progress(remaining: lastRemaining), stoppedBy: .batchLimitReached)
    }

    /// Round 6 Astra P3: no queued event of this account can be sent now. When this account still has events that
    /// are only outside the server window (and none awaits confirmation), say so instead of "another account".
    private static func heldReason(_ counts: ImprovementOutboxUploadCounts) -> ImprovementUploadStopReason {
        counts.heldOutsideServerWindow > 0 && counts.awaitingConfirmation == 0 ? .heldOutsideServerWindow : .heldForAccount
    }

    // MARK: - Shared steps

    private enum Preflight {
        case ready(any ImprovementEventRemoteClient, ImprovementUploadConnectionBinding?, ImprovementUploadEligibility)
        case stopped(ImprovementUploadStopReason)
    }

    private enum BatchStep {
        case uploaded(receipt: ImprovementEventUploadReceiptV1, eventIDs: [UUID], ackResult: ImprovementAckResult)
        case empty
        case stopped(ImprovementUploadStopReason)
    }

    private func preflight() async -> Preflight {
        let initialCounts = outbox.uploadCounts(eligibility: .unrestricted)
        guard !initialCounts.storageUnavailable else { return .stopped(.queueUnavailable) }
        guard initialCounts.collectionEnabled else { return .stopped(.collectionDisabled) }
        guard await hasSavedOIDCConfiguration() else { return .stopped(.oidcConfigurationRequired) }
        // Bind before the first request so the config check, too, runs against the captured connection.
        var binding: ImprovementUploadConnectionBinding?
        var eligibility = ImprovementUploadEligibility.unrestricted
        if let currentConnectionIdentity {
            switch await ImprovementUploadConnectionBinding.capture(currentIdentity: currentConnectionIdentity) {
            case .noConnection:
                return .stopped(.oidcConfigurationRequired)
            case .subjectUnavailable:
                // Hold everything: without a readable subject no queued event can be matched to this sign-in.
                return .stopped(.identityUnverifiable)
            case let .bound(captured, captureIdentity):
                binding = captured
                eligibility = .captureIdentity(captureIdentity)
                // Nothing belongs to this account: stop before any request rather than verify scope for nothing.
                let counts = outbox.uploadCounts(eligibility: eligibility)
                if counts.queued > 0, counts.eligible == 0 { return .stopped(Self.heldReason(counts)) }
            }
        }
        do {
            let client = try makeRemoteClient(binding)
            let config = try await client.fetchImprovementConfig()
            guard config.isValidExactScopeResponse else { return .stopped(.retainedForRetry) }
            if let binding, !(await binding.isStillBound()) { return .stopped(.connectionChanged) }
            return .ready(client, binding, eligibility)
        } catch {
            return .stopped(stopReason(for: error))
        }
    }

    private func uploadNextBatch(
        client: any ImprovementEventRemoteClient,
        binding: ImprovementUploadConnectionBinding?,
        eligibility: ImprovementUploadEligibility,
        alreadyAcknowledgedThisRun: Set<UUID>
    ) async -> BatchStep {
        let reservation: ImprovementEventBatchReservationV1
        let encodedBatch: Data
        do {
            guard let nextReservation = try outbox.dequeueBatch(limit: batchLimit, eligibility: eligibility) else {
                let counts = outbox.uploadCounts(eligibility: eligibility)
                if counts.storageUnavailable { return .stopped(.queueUnavailable) }
                return counts.collectionEnabled ? .empty : .stopped(.collectionDisabled)
            }
            reservation = nextReservation
            guard alreadyAcknowledgedThisRun.isDisjoint(with: reservation.batch.events.map(\.eventId)) else {
                return .stopped(.noProgress)
            }
            encodedBatch = try outbox.encodedBatch(for: reservation.reservationId)
        } catch {
            return .stopped(.retainedForRetry)
        }

        guard outbox.uploadCounts(eligibility: eligibility).collectionEnabled else { return .stopped(.collectionDisabled) }
        // The reservation above is durable, so stopping here only defers the same batch to the next run.
        if let binding, !(await binding.isStillBound()) { return .stopped(.connectionChanged) }

        do {
            let receipt = try await client.postImprovementEventBatch(encodedBatch: encodedBatch)
            // Acknowledge only when this exact reservation's receipt was received and matches,
            // even if the task was cancelled while the request was in flight.
            guard receipt.matches(eventCount: reservation.batch.events.count) else {
                return .stopped(.retainedForRetry)
            }
            let eventIDs = reservation.batch.events.map(\.eventId)
            let ackResult = try outbox.acknowledge(reservationId: reservation.reservationId, eventIDs: eventIDs)
            return .uploaded(receipt: receipt, eventIDs: eventIDs, ackResult: ackResult)
        } catch {
            return .stopped(stopReason(for: error))
        }
    }

    private func stopReason(for error: Error) -> ImprovementUploadStopReason {
        // The bound token provider refused to supply a token; nothing was sent with it.
        if error is ImprovementUploadConnectionChangedError { return .connectionChanged }
        // WebCDLSyncClient maps URLError.cancelled / CancellationError to .networkUnavailable,
        // so the task's cancellation flag is checked first.
        if Task.isCancelled || error is CancellationError { return .cancelled }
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
        case .conflict, .cursorReset, .payloadTooLarge, .invalidResponse:
            return .retainedForRetry
        }
    }

    private static func singleBatchOutcome(for reason: ImprovementUploadStopReason) -> ImprovementUploadOutcome {
        switch reason {
        case .collectionDisabled: return .collectionDisabled
        case .oidcConfigurationRequired, .connectionChanged: return .oidcConfigurationRequired
        case .authenticationRequired, .identityUnverifiable: return .authenticationRequired
        case .exactScopeRequired: return .exactScopeRequired
        case .unavailable, .queueUnavailable, .heldForAccount, .heldOutsideServerWindow: return .unavailable
        case .networkUnavailable: return .networkUnavailable
        case .retainedForRetry, .cancelled, .noProgress, .batchLimitReached, .alreadyRunning:
            return .retainedForRetry
        }
    }
}
