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
    /// The saved sign-in's account subject could not be read, so no queued event can be matched to it.
    case identityUnverifiable
    /// The queue file could not be read yet (device locked or storage busy).
    case queueUnavailable
    /// Queued events exist, but none belong to the verified account (held from another account or awaiting
    /// the user's confirmation).
    case heldForAccount
    /// This account's remaining queued events are all outside the server's accepted `occurredAt` window
    /// (round 6, Astra P3). They stay on this iPhone.
    case heldOutsideServerWindow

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
        case .identityUnverifiable:
            return ImprovementQueueCopy.signInToVerifyAccount
        case .queueUnavailable:
            return ImprovementQueueCopy.queueUnavailable
        case .heldForAccount:
            return "No queued events can be uploaded as this account; they are held from another account or awaiting your confirmation."
        case .heldOutsideServerWindow:
            return "This account's queued events are \(ImprovementQueueCopy.outsideServerWindowPhrase) and stay on this iPhone."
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
        case .identityUnverifiable: return "account not verified"
        case .queueUnavailable: return "queue unavailable"
        case .heldForAccount: return "held for another account"
        case .heldOutsideServerWindow: return "outside server time window"
        }
    }
}

/// User-facing queue copy, kept in pure logic so it is unit-tested. Counts and the local account label only.
enum ImprovementQueueCopy {
    static let queueUnavailable = "Queue temporarily unavailable (device locked or storage busy). Events are kept."
    /// P1: the file read but did not decode (for example written by a newer build). It is kept, never deleted.
    static let queueUnreadableByThisVersion = "Queue can't be read by this app version. Events are kept on this iPhone."
    static let signInToVerifyAccount = "Sign in again to verify which account these events belong to."
    /// Round 6 Riley P2: a damaged (non-JSON / non-outbox) queue file was moved aside. Only the newest set-aside files
    /// are kept (bounded by `setAsideFileLimitPerKind` / `setAsideByteLimit`), so the copy discloses that cap.
    static var damagedQueueSetAside: String {
        "A damaged queue file was set aside on this iPhone. \(setAsideCapSentence)"
    }
    /// A queue file this version couldn't decode was set aside by the user (`.unreadable-` sibling); same bounded
    /// retention as `damagedQueueSetAside`.
    static var unreadableQueueSetAside: String {
        "A queue file this app version couldn't read was set aside on this iPhone. \(setAsideCapSentence)"
    }
    /// Short form of `setAsideRetention` for the set-aside notices.
    private static var setAsideCapSentence: String {
        let megabytes = ImprovementEventOutbox.setAsideByteLimit / (1024 * 1024)
        return "Set-aside files are kept up to \(ImprovementEventOutbox.setAsideFileLimitPerKind) of each kind (\(megabytes) MB in total); older ones are removed."
    }
    /// `setAsideUnreadableQueueFile` refused because the file is no longer the one the user confirmed.
    static let unreadableQueueFileChanged = "The queue file changed since this was shown. Nothing was moved and collection is unchanged. Check the queue and try again."
    /// Why a recorded event has no capture identity: the sign-in was absent or could not be read at record time.
    static let noIdentityPhrase = "recorded when this iPhone couldn't confirm the signed-in account"
    /// Retention contract (no expiry, round 6 Riley P3): the only two ways an unsent event leaves the LIVE queue.
    /// Scoped to the queue: set-aside files have their own bounded retention (`setAsideRetention`).
    static let unsentRetention = "Unsent events in this iPhone's improvement queue stay there until they are uploaded or until you turn off collection and confirm deletion."
    /// Disclosed when the user chooses to set a file aside. Mirrors `ImprovementEventOutbox.setAsideFileLimitPerKind`
    /// and `setAsideByteLimit`.
    static var setAsideRetention: String {
        let megabytes = ImprovementEventOutbox.setAsideByteLimit / (1024 * 1024)
        return "Set-aside files are kept on this iPhone only up to \(ImprovementEventOutbox.setAsideFileLimitPerKind) of each kind and \(megabytes) MB in total (the oldest are removed first when a new one is set aside), and are removed when you turn off collection and confirm. A newly set-aside file larger than \(megabytes) MB on its own is still kept until a newer file is set aside or you turn off collection and confirm."
    }
    /// Mirrors `ImprovementEventOutbox.isInsideServerWindow`: `clientMaximumAge` (179 days = the server's 180 minus a
    /// 1-day clock margin) back, 5 minutes ahead.
    static let outsideServerWindowPhrase = "outside the upload time window (older than about 179 days, a 1-day margin inside the server's 180-day limit, or dated in the future)"

    /// Round 6 Astra P3: one count covers both too-old and future-dated events, so the copy names both.
    static func outsideServerWindowLabel(_ count: Int) -> String {
        "\(eventCount(count)) \(count == 1 ? "is" : "are") \(outsideServerWindowPhrase). \(count == 1 ? "It stays" : "They stay") on this iPhone and \(count == 1 ? "isn't" : "aren't") uploaded while outside it."
    }

    /// Opt-out while the queue file can't be read by this version: the file is moved aside on this iPhone, not
    /// deleted, and collection turns off.
    static func unreadableOptOutMessage(count: Int) -> String {
        "Turns off collection and sets the unreadable queue file (\(eventCount(count))) aside on this iPhone. It is not deleted now and is not uploaded. \(setAsideRetention)"
    }

    static func unreadableOptOutButton(count: Int) -> String {
        "Turn off and set aside \(queuedEventCount(count))"
    }

    static func unavailableMessage(_ reason: ImprovementQueueUnavailableReason?) -> String {
        reason == .unreadableByThisVersion ? queueUnreadableByThisVersion : queueUnavailable
    }

    static func eventCount(_ count: Int) -> String {
        count == 1 ? "1 event" : "\(count) events"
    }

    static func queuedEventCount(_ count: Int) -> String {
        count == 1 ? "1 queued event" : "\(count) queued events"
    }

    /// Opt-out confirmation (F3). A reserved batch may already have been stored by the server even though this
    /// device never received the confirmation, so the copy never claims nothing was uploaded.
    /// NEW-1: `setAsideFileCount` (`corruptFileSetAsideCount` + `unreadableFileSetAsideCount`) is named when > 0,
    /// because the confirmed opt-out removes those files too.
    static func optOutMessage(count: Int, setAsideFileCount: Int = 0) -> String {
        let setAside = setAsideFileCount > 0 ? " and \(setAsideQueueFileCount(setAsideFileCount))" : ""
        return "Deletes \(queuedEventCount(count)) from this iPhone\(setAside). Events already sent may have reached the server. Choose Keep collecting to leave collection on and keep the queue."
    }

    static func optOutButton(count: Int, setAsideFileCount: Int = 0) -> String {
        guard setAsideFileCount > 0 else { return "Turn off and delete \(queuedEventCount(count))" }
        return count == 0
            ? "Turn off and delete \(setAsideQueueFileCount(setAsideFileCount))"
            : "Turn off and delete \(queuedEventCount(count)) and \(setAsideQueueFileCount(setAsideFileCount))"
    }

    static func setAsideQueueFileCount(_ count: Int) -> String {
        count == 1 ? "1 set-aside queue file" : "\(count) set-aside queue files"
    }

    /// The opt-out succeeded but some set-aside files could not be removed.
    static func setAsideRemovalFailed(_ count: Int) -> String {
        "Collection is off and queued events were deleted, but \(setAsideQueueFileCount(count)) could not be removed from this iPhone. Turn collection on and off again to retry."
    }

    /// The opt-out succeeded but the folder could not be checked, so set-aside files may remain (none were removed).
    static let setAsideListingFailed = "Collection is off and queued events were deleted, but this iPhone couldn't check for set-aside queue files, so any may still be on this iPhone. Turn collection on and off again to retry."

    /// Retry copy for an incomplete set-aside cleanup; nil when cleanup completed.
    static func setAsideCleanupIncomplete(_ outcome: ImprovementOptOutOutcome) -> String? {
        if outcome.setAsideListingFailed { return setAsideListingFailed }
        // A file whose metadata couldn't be read was not removed either.
        let notRemoved = outcome.failedSetAsideFileCount + outcome.indeterminateSetAsideFileCount
        if notRemoved > 0 { return setAsideRemovalFailed(notRemoved) }
        return nil
    }

    /// `accountLabel` is `ImprovementCaptureAccount.accountDisplay` (the token's sign-in name or the generic text),
    /// never the editable local account label.
    static func legacyConfirmTitle(count: Int, accountLabel: String) -> String {
        count == 1
            ? "Upload 1 earlier event as \(accountLabel)?"
            : "Upload \(count) earlier events as \(accountLabel)?"
    }

    /// Events queued before this build recorded capture identities (legacy).
    static func legacyConfirmMessage(count: Int) -> String {
        "\(count == 1 ? "This event was" : "These events were") queued before this iPhone recorded which account captured them. Confirm only if they were captured while signed in as this account. If you choose Not now, \(count == 1 ? "it stays" : "they stay") on this iPhone until uploaded or until you turn off collection and confirm deletion."
    }

    /// Round 6 Riley P3: the confirmation states accurately which kind of unstamped events it covers.
    static func unstampedConfirmMessage(legacyCount: Int, noIdentityCount: Int) -> String {
        guard noIdentityCount > 0 else { return legacyConfirmMessage(count: legacyCount) }
        let notNow = "If you choose Not now, \(legacyCount + noIdentityCount == 1 ? "it stays" : "they stay") on this iPhone until uploaded or until you turn off collection and confirm deletion."
        let noIdentity = "\(noIdentityCount == 1 ? "1 event was" : "\(noIdentityCount) events were") \(noIdentityPhrase)"
        guard legacyCount > 0 else {
            return "\(noIdentityCount == 1 ? "This event was" : "These events were") \(noIdentityPhrase). Confirm only if they were captured by this account. \(notNow)"
        }
        let legacy = "\(legacyCount == 1 ? "1 event was" : "\(legacyCount) events were") queued before this iPhone recorded which account captured them"
        return "\(legacy); \(noIdentity). Confirm only if they were captured by this account. \(notNow)"
    }

    static func heldLabel(_ count: Int) -> String {
        "\(eventCount(count)) held from another account"
    }

    static func awaitingLabel(_ count: Int) -> String {
        "\(eventCount(count)) awaiting account confirmation"
    }

    /// Legacy part of the awaiting count.
    static func awaitingLegacyLabel(_ count: Int) -> String {
        "\(eventCount(count)) queued before this iPhone recorded which account captured them"
    }

    /// No-identity part of the awaiting count (signed out, or the saved session could not be read at record time).
    static func awaitingNoIdentityLabel(_ count: Int) -> String {
        "\(eventCount(count)) \(noIdentityPhrase)"
    }
}

/// What the settings screen does after the outbox refused an opt-out (nothing was changed; collection is still on).
enum ImprovementOptOutRetryDecision: Equatable, Sendable {
    /// Re-show the dialog with these fresh numbers and names.
    case reask(ImprovementOptOutConfirmation)
    /// Nothing left to confirm (e.g. the last event was acknowledged while the dialog was open): retry the
    /// unconfirmed opt-out, which re-checks under the outbox lock and refuses if events or set-aside files appeared.
    case performUnconfirmedOptOut
    /// The queue could not be read; collection is unchanged.
    case unavailable
    /// The unconfirmed retry was refused but the fresh snapshot is empty again; collection is unchanged (no loop).
    case unchanged

    static func after(refusalWith fresh: ImprovementOptOutConfirmation?, afterUnconfirmedRetry: Bool) -> Self {
        guard let fresh else { return .unavailable }
        if fresh.queuedEventCount > 0 || !fresh.setAsideFileNames.isEmpty { return .reask(fresh) }
        return afterUnconfirmedRetry ? .unchanged : .performUnconfirmedOptOut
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
