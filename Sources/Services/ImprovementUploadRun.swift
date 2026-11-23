import Foundation

/// Progress of a multi-batch improvement upload run. Counts only; never event contents.
struct ImprovementUploadProgress: Equatable, Sendable {
    let batchesCompleted: Int
    let accepted: Int
    let duplicates: Int
    /// Queued event count on this device after the most recent acknowledged batch.
    let remainingEventCount: Int

    var eventsUploaded: Int { accepted + duplicates }
}

enum ImprovementUploadStopReason: String, Codable, Equatable, CaseIterable, Sendable {
    case collectionDisabled
    case oidcConfigurationRequired
    case authenticationRequired
    case exactScopeRequired
    case unavailable
    case networkUnavailable
    case retainedForRetry
    case cancelled
    case noProgress
    case batchLimitReached
    case alreadyRunning
    /// The saved backend, account or Microsoft Entra sign-in changed after the run was verified.
    case connectionChanged

    /// Fixed explanation. The "events remain on this device" clause is appended by the outcome message
    /// so the remaining count is stated exactly once.
    var sentence: String {
        switch self {
        case .collectionDisabled:
            return "Collection is off."
        case .oidcConfigurationRequired:
            return "Connect and verify Microsoft Entra web sync before uploading."
        case .authenticationRequired:
            return "The saved sign-in is no longer valid. Sign in again before uploading."
        case .exactScopeRequired:
            return "The backend could not verify one exact account scope."
        case .unavailable:
            return "Improvement upload is unavailable."
        case .networkUnavailable:
            return "The backend could not be reached."
        case .retainedForRetry:
            return "The upload result could not be verified."
        case .cancelled:
            return "The upload was stopped before it finished."
        case .noProgress:
            return "Events the server already confirmed were still queued, so the upload stopped."
        case .batchLimitReached:
            return "This run reached its batch limit. Tap Upload now again to continue."
        case .alreadyRunning:
            return "An upload is already running."
        case .connectionChanged:
            return "The web sync connection or sign-in changed during the upload, so nothing more was sent."
        }
    }

    /// Short form for the Upload status row.
    var shortLabel: String {
        switch self {
        case .collectionDisabled: return "collection off"
        case .oidcConfigurationRequired: return "web sync setup required"
        case .authenticationRequired: return "sign-in required"
        case .exactScopeRequired: return "account scope not verified"
        case .unavailable: return "upload unavailable"
        case .networkUnavailable: return "backend unreachable"
        case .retainedForRetry: return "result not verified"
        case .cancelled: return "stopped"
        case .noProgress: return "no progress"
        case .batchLimitReached: return "batch limit reached"
        case .alreadyRunning: return "already running"
        case .connectionChanged: return "connection changed"
        }
    }
}

enum ImprovementUploadRunOutcome: Equatable, Sendable {
    /// At least one batch was acknowledged and the queue was drained.
    case completed(ImprovementUploadProgress)
    /// Nothing was queued.
    case noEvents
    /// At least one batch was acknowledged, then the run stopped. Unsent events stay on this device.
    case partial(ImprovementUploadProgress, stoppedBy: ImprovementUploadStopReason)
    /// The run stopped before any batch was acknowledged. Nothing was removed.
    case failed(ImprovementUploadStopReason, remainingEventCount: Int)

    var remainingEventCount: Int {
        switch self {
        case let .completed(progress), let .partial(progress, _):
            return progress.remainingEventCount
        case .noEvents:
            return 0
        case let .failed(_, remainingEventCount):
            return remainingEventCount
        }
    }

    var eventsUploaded: Int {
        switch self {
        case let .completed(progress), let .partial(progress, _):
            return progress.eventsUploaded
        case .noEvents, .failed:
            return 0
        }
    }

    var stopReason: ImprovementUploadStopReason? {
        switch self {
        case let .partial(_, reason), let .failed(reason, _):
            return reason
        case .completed, .noEvents:
            return nil
        }
    }

    var isFailure: Bool {
        switch self {
        case .completed, .noEvents:
            return false
        case .partial, .failed:
            return true
        }
    }

    /// Totals count only batches whose matching server receipt was received and acknowledged on this device.
    /// A batch whose response was lost may already be stored on the server; it stays queued here and is re-sent
    /// (the server reports it as already received), so failure messages never claim the server has nothing.
    var message: String {
        let base: String
        switch self {
        case let .completed(progress):
            base = "Upload complete: server confirmed \(Self.events(progress.eventsUploaded)) in \(Self.batches(progress.batchesCompleted)) (\(progress.accepted) accepted, \(progress.duplicates) already received)."
        case .noEvents:
            base = "No queued improvement events to upload."
        case let .partial(progress, reason):
            base = "Server confirmed \(Self.events(progress.eventsUploaded)) in \(Self.batches(progress.batchesCompleted)), then stopped: \(reason.sentence)"
        case let .failed(reason, _):
            base = "\(reason.sentence) No batches were acknowledged on this device."
        }
        return base + Self.remainingClause(remainingEventCount)
    }

    /// Appended to every message whenever anything is still queued.
    static func remainingClause(_ count: Int) -> String {
        guard count > 0 else { return "" }
        return count == 1
            ? " 1 queued event remains on this device."
            : " \(count) queued events remain on this device."
    }

    private static func events(_ count: Int) -> String {
        count == 1 ? "1 event" : "\(count) events"
    }

    private static func batches(_ count: Int) -> String {
        count == 1 ? "1 batch" : "\(count) batches"
    }
}

/// Last-run summary for the Upload status row. Enums and integers only; stored in UserDefaults under its own key,
/// never in the outbox file.
struct ImprovementUploadLastRun: Codable, Equatable, Sendable {
    enum Kind: String, Codable, Sendable { case completed, noEvents, partial, failed }

    static let defaultsKey = "improvement.upload-last-run.v1"
    static let neverRunStatusLabel = "Manual only; verified account scope required"

    let kind: Kind
    let eventsUploaded: Int
    let remainingEventCount: Int
    let stopReason: ImprovementUploadStopReason?
    let finishedAt: Date

    init(
        kind: Kind,
        eventsUploaded: Int,
        remainingEventCount: Int,
        stopReason: ImprovementUploadStopReason?,
        finishedAt: Date
    ) {
        self.kind = kind
        self.eventsUploaded = eventsUploaded
        self.remainingEventCount = remainingEventCount
        self.stopReason = stopReason
        self.finishedAt = finishedAt
    }

    init(outcome: ImprovementUploadRunOutcome, finishedAt: Date = Date()) {
        let kind: Kind
        switch outcome {
        case .completed: kind = .completed
        case .noEvents: kind = .noEvents
        case .partial: kind = .partial
        case .failed: kind = .failed
        }
        self.init(
            kind: kind,
            eventsUploaded: outcome.eventsUploaded,
            remainingEventCount: outcome.remainingEventCount,
            stopReason: outcome.stopReason,
            finishedAt: finishedAt
        )
    }

    var statusLabel: String {
        let remaining = remainingEventCount > 0 ? "; \(remainingEventCount) remain on device" : ""
        let reason = stopReason?.shortLabel ?? "stopped"
        switch kind {
        case .completed:
            return "Manual; last run: \(eventsUploaded) confirmed\(remaining)"
        case .noEvents:
            return "Manual; last run: nothing to upload\(remaining)"
        case .partial:
            return "Manual; last run: \(eventsUploaded) confirmed, then \(reason)\(remaining)"
        case .failed:
            return "Manual; last run: no batch acknowledged (\(reason))\(remaining)"
        }
    }

    static func load(from defaults: UserDefaults = .standard) -> ImprovementUploadLastRun? {
        guard let data = defaults.data(forKey: defaultsKey) else { return nil }
        return try? JSONDecoder().decode(ImprovementUploadLastRun.self, from: data)
    }

    func save(to defaults: UserDefaults = .standard) {
        guard let data = try? JSONEncoder().encode(self) else { return }
        defaults.set(data, forKey: Self.defaultsKey)
    }
}
