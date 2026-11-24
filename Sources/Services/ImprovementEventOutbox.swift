import Foundation

enum ImprovementOutboxError: Error, Equatable {
    case invalidAcknowledgement
    case invalidBatch
    /// Turning collection off would delete queued events, but the caller did not confirm the exact current count.
    case queuedEventDeletionNotConfirmed(queuedEventCount: Int)
    /// The queue file could not be read yet (for example before first unlock). Nothing was changed.
    case storageUnavailable
    /// The number of events awaiting account confirmation changed since the confirmation was shown. Nothing was stamped.
    case unstampedConfirmationStale(currentCount: Int)
    /// The queue file is valid JSON in the outbox shape (an `events` array) but this app version cannot decode it
    /// (for example an event value written by a newer build). The file is kept byte-for-byte in place; nothing was
    /// recorded, reserved or deleted. Only `setAsideUnreadableQueueFile` may move it aside (never delete it).
    case unreadableByThisVersion
    /// `setAsideUnreadableQueueFile` refused: the queue file is no longer the unreadable file the user confirmed
    /// (it now loads, is missing or damaged, or its event count or bytes changed). Nothing was moved, written or
    /// turned off; refresh the status and ask again.
    case unreadableQueueFileChanged
}

/// Why the queue is currently unavailable. In both cases the file is kept exactly as it is and loading is retried.
enum ImprovementQueueUnavailableReason: Equatable, Sendable {
    /// The file could not be read (device locked before first unlock, storage busy, permission), or a damaged file
    /// could not be moved aside yet.
    case storageBusy
    /// The file is outbox-shaped JSON that this app version cannot decode.
    case unreadableByThisVersion
}

enum ImprovementAckResult: Equatable { case acknowledged, alreadyAcknowledged }

struct ImprovementEventBatchV1: Codable, Equatable, Sendable {
    static let schemaVersion = "ccm.improvementEventBatch.v1"
    let schemaVersion: String
    let events: [ImprovementEventEnvelopeV1]

    init(events: [ImprovementEventEnvelopeV1], schemaVersion: String = ImprovementEventBatchV1.schemaVersion) throws {
        guard schemaVersion == Self.schemaVersion, (1...100).contains(events.count) else {
            throw ImprovementOutboxError.invalidBatch
        }
        self.schemaVersion = schemaVersion
        self.events = events
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try self.init(
            events: try container.decode([ImprovementEventEnvelopeV1].self, forKey: .events),
            schemaVersion: try container.decode(String.self, forKey: .schemaVersion)
        )
    }

    private enum CodingKeys: String, CodingKey { case schemaVersion, events }
}

struct ImprovementEventBatchReservationV1: Codable, Equatable, Sendable {
    let reservationId: UUID
    let batch: ImprovementEventBatchV1
}

/// Which queued events an upload run may send.
enum ImprovementUploadEligibility: Equatable, Sendable {
    /// Only events stamped with exactly this capture identity (see `ImprovementCaptureIdentity`).
    case captureIdentity(String)
    /// Every queued event. Used only by the unbound service initializer (tests and callers that manage their own
    /// connection); `ImprovementEventUploadService.live` always binds and therefore never uses this.
    case unrestricted
}

/// Cheap queue counts for the upload loop: O(n) dictionary lookups, no JSON encoding.
struct ImprovementOutboxUploadCounts: Equatable, Sendable {
    let storageUnavailable: Bool
    let collectionEnabled: Bool
    /// Every queued event, whatever its stamp.
    let queued: Int
    /// Queued events the given eligibility may upload now: matching stamp and inside the server's accepted
    /// `occurredAt` window (see `ImprovementEventOutbox.isInsideServerWindow`).
    let eligible: Int
    /// Queued events stamped with a different capture identity (another account, or no account signed in now).
    let heldOtherIdentity: Int
    /// Queued events with no stamp (recorded before stamping existed or without a verifiable connection).
    let awaitingConfirmation: Int
    /// Queued events this eligibility could upload by stamp but whose `occurredAt` is outside the server window
    /// (for `.unrestricted`: every out-of-window event). Kept on the phone; never reserved.
    var heldOutsideServerWindow: Int = 0
    /// Part of `awaitingConfirmation` recorded by this build when no capture identity could be confirmed (signed out,
    /// or the saved session could not be read); the rest is legacy.
    var awaitingNoIdentity: Int = 0
}

enum ImprovementCollectionState: Equatable, Sendable {
    case on, off, storageUnavailable, unreadableByThisVersion
    /// Collection is on but new events are refused because the queue is at its storage cap. Nothing was deleted.
    case pausedForStorage
}

struct ImprovementOutboxStatus: Equatable, Sendable {
    let collectionEnabled: Bool
    let queuedEventCount: Int
    let queuedByteCount: Int
    let activeBatchEventCount: Int
    let droppedEventCount: Int
    let recoveredCorruptionCount: Int
    let configurationVersion: String
    let appVersion: String
    let buildVersion: String
    let parserVersion: String
    let modelLabel: String
    let uploadStatus: String
    let rollbackStatus: String
    /// The queue file could not be read yet; events on disk are kept and loading is retried.
    let storageUnavailable: Bool
    /// Set when `storageUnavailable` is true.
    let storageUnavailableReason: ImprovementQueueUnavailableReason?
    /// True when the currently saved connection has a verifiable capture identity.
    let currentIdentityAvailable: Bool
    let eligibleEventCount: Int
    let heldOtherIdentityEventCount: Int
    let awaitingConfirmationEventCount: Int
    /// The queue is at its count or byte cap, so new events are refused. Nothing was deleted and the opt-in flag is
    /// unchanged; it clears once acknowledged uploads bring the queue back under the caps. Derived, not persisted.
    let collectionPausedForStorage: Bool
    /// Queued events (any stamp) whose `occurredAt` is outside the server's accepted window (older than 90 days, or
    /// more than 5 minutes in the future). They are kept on the phone and never reserved or uploaded. Overlaps the
    /// identity counts above; `eligibleEventCount` excludes them. Derived, not persisted.
    let heldOutsideServerWindowCount: Int
    /// Split of `awaitingConfirmationEventCount`: unstamped events queued before this build recorded capture
    /// identities (legacy) ...
    let awaitingLegacyEventCount: Int
    /// ... and unstamped events this build recorded when it couldn't confirm the signed-in account (signed out or a
    /// session read failure; no verifiable identity).
    let awaitingNoIdentityEventCount: Int
    /// Damaged (`.corrupt-`) queue files set aside next to the queue file on this iPhone (never deleted). Derived from
    /// the sibling files present in the directory, so it survives relaunch and a failed write of the fresh queue.
    let corruptFileSetAsideCount: Int
    /// Unreadable-by-this-version (`.unreadable-`) queue files the user set aside on this iPhone (never deleted).
    /// Derived from the directory like `corruptFileSetAsideCount`.
    let unreadableFileSetAsideCount: Int
    /// While `storageUnavailableReason == .unreadableByThisVersion`: the number of entries in the unreadable file's
    /// `events` array, which `setAsideUnreadableQueueFile` must be confirmed with. 0 otherwise.
    let unreadableEventCount: Int
    /// While `storageUnavailableReason == .unreadableByThisVersion`: SHA-256 (hex) of the unreadable file's bytes as
    /// last read, passed back to `setAsideUnreadableQueueFile` so only the file the user saw is moved. Nil otherwise.
    let unreadableFileDigest: String?

    init(
        collectionEnabled: Bool,
        queuedEventCount: Int,
        queuedByteCount: Int,
        activeBatchEventCount: Int,
        droppedEventCount: Int,
        recoveredCorruptionCount: Int,
        configurationVersion: String,
        appVersion: String,
        buildVersion: String,
        parserVersion: String,
        modelLabel: String,
        uploadStatus: String,
        rollbackStatus: String,
        storageUnavailable: Bool = false,
        currentIdentityAvailable: Bool = false,
        eligibleEventCount: Int = 0,
        heldOtherIdentityEventCount: Int = 0,
        awaitingConfirmationEventCount: Int = 0,
        storageUnavailableReason: ImprovementQueueUnavailableReason? = nil,
        collectionPausedForStorage: Bool = false,
        heldOutsideServerWindowCount: Int = 0,
        awaitingLegacyEventCount: Int? = nil,
        awaitingNoIdentityEventCount: Int = 0,
        corruptFileSetAsideCount: Int = 0,
        unreadableFileSetAsideCount: Int = 0,
        unreadableEventCount: Int = 0,
        unreadableFileDigest: String? = nil
    ) {
        self.collectionPausedForStorage = collectionPausedForStorage
        self.heldOutsideServerWindowCount = heldOutsideServerWindowCount
        self.awaitingNoIdentityEventCount = awaitingNoIdentityEventCount
        self.awaitingLegacyEventCount = awaitingLegacyEventCount ?? max(0, awaitingConfirmationEventCount - awaitingNoIdentityEventCount)
        self.corruptFileSetAsideCount = corruptFileSetAsideCount
        self.unreadableFileSetAsideCount = unreadableFileSetAsideCount
        self.unreadableEventCount = unreadableEventCount
        self.unreadableFileDigest = unreadableFileDigest
        self.storageUnavailableReason = storageUnavailable ? (storageUnavailableReason ?? .storageBusy) : nil
        self.collectionEnabled = collectionEnabled
        self.queuedEventCount = queuedEventCount
        self.queuedByteCount = queuedByteCount
        self.activeBatchEventCount = activeBatchEventCount
        self.droppedEventCount = droppedEventCount
        self.recoveredCorruptionCount = recoveredCorruptionCount
        self.configurationVersion = configurationVersion
        self.appVersion = appVersion
        self.buildVersion = buildVersion
        self.parserVersion = parserVersion
        self.modelLabel = modelLabel
        self.uploadStatus = uploadStatus
        self.rollbackStatus = rollbackStatus
        self.storageUnavailable = storageUnavailable
        self.currentIdentityAvailable = currentIdentityAvailable
        self.eligibleEventCount = eligibleEventCount
        self.heldOtherIdentityEventCount = heldOtherIdentityEventCount
        self.awaitingConfirmationEventCount = awaitingConfirmationEventCount
    }
}

/// Local, bounded queue of enum-only improvement events.
///
/// Capture-identity binding (#162 F1):
/// - Each newly recorded event is stamped with the capture identity of the saved connection at record time
///   (`captureIdentity()`), or left unstamped when none is verifiable.
/// - Stamps live in a side map in the persisted file (`captureIdentityGroups`), never in the event envelope or a
///   batch, so the server never receives them.
/// - Upload selects only events whose stamp equals the run's bound identity. Events stamped for another identity
///   are held (never deleted by upload logic) until that identity returns.
/// - Unstamped events, including every event queued before this build, are held until the user explicitly confirms
///   "Upload N earlier events as <account>?" (`confirmUnstampedEvents`), which stamps them with the current identity.
///   They are never auto-stamped and never auto-deleted.
/// - Unsent events (queued or inside the active reservation) leave ONLY via acknowledgement of a server-accepted
///   batch whose reservation ID and event IDs match exactly, or via the count-confirmed opt-out
///   (`setCollectionEnabled(false, confirmedDeletionOfQueuedEventCount:)`). There is no time-based expiry: an event
///   recorded long ago is kept until one of those two paths removes it. The 5 MB bound and "Queue storage" measure
///   the full file as written, side map included.
/// - Bounds (10,000 events / 5 MB) never evict an event that is already queued (#162 round 4, P1/P2); the storage cap
///   pauses collection instead:
///   - `record` refuses the incoming event when admitting it would exceed either bound. It returns false, counts it
///     in `droppedEventCount` ("Dropped after bounds"), writes nothing (the counter reaches disk with the next write)
///     and sets "collection paused: storage full" (`ImprovementOutboxStatus.collectionPausedForStorage`). The user's
///     opt-in flag is not changed and the opt-out purge is never used. While paused, `record` refuses (and counts)
///     without encoding. The pause is in memory only and is recomputed on load and after every acknowledgement,
///     confirmation, opt-out and reservation release (round 6, Astra P2): it clears when the file is back under both caps.
///   - Loading a file that is over either bound (including the reservation's duplicate copies) keeps every event and
///     the reservation and does not rewrite the file to shrink it. Collection starts paused until it drains.
///   - `dequeueBatch` never evicts. A reservation duplicates its events in the file, so reserving may take the file
///     past the byte bound; that is allowed (the load path no longer evicts) and the excess is temporary: it is
///     removed when the batch is acknowledged.
/// - Server window (#162 round 5, P1): the server rejects a whole batch if any event's `occurredAt` is <= now - 90 days
///   or > now + 5 minutes. `dequeueBatch` therefore reserves only events inside that window (by the injectable `now`
///   clock) and releases a persisted reservation containing an out-of-window event. Out-of-window events are HELD on
///   the phone with their stamps (never deleted, evicted or rewritten) and counted in
///   `ImprovementOutboxStatus.heldOutsideServerWindowCount`; they leave only via the confirmed opt-out.
/// - Undecodable file (#162 round 6, Riley P2), classified by shape:
///   - Valid JSON object with an `events` array that fails typed decoding (for example an enum value written by a
///     newer build): never deleted, moved or rewritten; the outbox stays unavailable (`unreadableByThisVersion`) and
///     keeps retrying, like a read failure. The ONLY way it leaves its place is the move-only
///     `setAsideUnreadableQueueFile(confirmedEventCount:expectedDigest:)`, which re-reads the file under the lock,
///     requires it to still be that unreadable file, moves it aside byte-identical to `<name>.unreadable-...` (never
///     deletes it) and continues with an empty queue and collection off. The ordinary opt-out
///     (`setCollectionEnabled(false, ...)`) never touches it and throws `storageUnavailable` while it is in place.
///   - Not JSON (truncated, garbage, empty) or JSON that is not an outbox-shaped object: moved aside byte-identical to
///     a sibling `<name>.corrupt-<UTC yyyyMMdd'T'HHmmss'Z'>-<short uuid>.<ext>` (never overwriting an existing file,
///     never deleting), `recoveredCorruptionCount` = max(salvaged counter + 1, in-memory counter + 1, `.corrupt-`
///     siblings present) (saturating), then an empty queue and the outbox becomes available. If the move fails the outbox stays unavailable and writes nothing.
///   - Set-aside counts (`corruptFileSetAsideCount`, `unreadableFileSetAsideCount`) are derived from the sibling
///     files present in the directory, not from a persisted counter.
final class ImprovementEventOutbox {
    static let shared = ImprovementEventOutbox(
        retryingFileURL: nil,
        captureIdentity: { ImprovementCaptureIdentity.savedConnectionHash() }
    )

    static let maximumEventCount = 10_000
    static let maximumByteCount = 5 * 1024 * 1024
    static let defaultRetryInterval: TimeInterval = 3

    typealias DataReader = (URL) throws -> Data
    typealias CaptureIdentityProvider = () -> String?
    /// Moves a file (source, destination). Must fail rather than overwrite an existing destination, like
    /// `FileManager.moveItem(at:to:)`. Injectable so tests can simulate a failed move.
    typealias FileMover = (URL, URL) throws -> Void

    private static let collectionEnabledDefaultsKey = "improvement.collection-enabled.v1"
    /// Configured URL; nil means the default Application Support location, resolved when loading.
    private let configuredFileURL: URL?
    private var fileURL: URL?
    private let defaults: UserDefaults
    private let lock = NSLock()
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder
    private let readData: DataReader
    private let captureIdentity: CaptureIdentityProvider
    private let retryInterval: TimeInterval
    private let now: () -> Date
    /// `maximumByteCount` in the app; injectable so tests can exercise the boundary without a 5 MB file.
    private let byteLimit: Int
    /// `maximumEventCount` in the app; injectable so tests can exercise the count bound without 10,000 events.
    private let eventCountLimit: Int
    private var state: PersistedState
    /// Capture identity per queued event ID. Persisted as `PersistedState.captureIdentityGroups`; in memory the
    /// state's own field is always nil and the groups are rebuilt from this map whenever the file is measured or written.
    private var stamps: [UUID: String] = [:]
    /// Queued event IDs this build recorded while no capture identity was available (signed out). Persisted as
    /// `PersistedState.noIdentityEventIDs`. An unstamped event NOT in this set was queued before stamping existed.
    private var noIdentityIDs: Set<UUID> = []
    private let moveFile: FileMover
    /// `events` count of the file that is `unreadableByThisVersion`, for `setAsideUnreadableQueueFile`. Nil otherwise.
    private var unreadableEventCount: Int?
    /// SHA-256 hex of that file's bytes as last read. Nil otherwise.
    private var unreadableFileDigest: String?
    private var storageAvailable = false
    private var unavailableReason: ImprovementQueueUnavailableReason = .storageBusy
    private var lastLoadAttempt: Date?
    /// "Collection paused: storage full". In memory only; see the class comment.
    private var pausedForStorage = false

    /// Loads once and throws on a read or decode failure without deleting or rewriting the file (used by tests and
    /// callers that handle unavailability themselves).
    init(
        fileURL: URL? = nil,
        defaults: UserDefaults = .standard,
        readData: @escaping DataReader = { try Data(contentsOf: $0) },
        captureIdentity: @escaping CaptureIdentityProvider = { nil },
        maximumByteCount: Int = ImprovementEventOutbox.maximumByteCount,
        maximumEventCount: Int = ImprovementEventOutbox.maximumEventCount,
        now: @escaping () -> Date = Date.init,
        moveFile: @escaping FileMover = { try FileManager.default.moveItem(at: $0, to: $1) }
    ) throws {
        self.configuredFileURL = fileURL
        self.defaults = defaults
        self.readData = readData
        self.moveFile = moveFile
        self.captureIdentity = captureIdentity
        self.byteLimit = maximumByteCount
        self.eventCountLimit = maximumEventCount
        self.retryInterval = Self.defaultRetryInterval
        self.now = now
        self.encoder = Self.wireEncoder()
        self.decoder = Self.wireDecoder()
        self.state = PersistedState()
        try loadLocked()
    }

    /// Never throws (F4). If the existing file cannot be read (data protection before first unlock, storage busy),
    /// the outbox starts unavailable: it records, reserves, stamps and deletes nothing and never writes the file.
    /// Every public entry point retries loading, at most once per `retryInterval`, until the read succeeds.
    init(
        retryingFileURL fileURL: URL?,
        defaults: UserDefaults = .standard,
        readData: @escaping DataReader = { try Data(contentsOf: $0) },
        captureIdentity: @escaping CaptureIdentityProvider = { nil },
        retryInterval: TimeInterval = ImprovementEventOutbox.defaultRetryInterval,
        now: @escaping () -> Date = Date.init,
        maximumByteCount: Int = ImprovementEventOutbox.maximumByteCount,
        maximumEventCount: Int = ImprovementEventOutbox.maximumEventCount,
        moveFile: @escaping FileMover = { try FileManager.default.moveItem(at: $0, to: $1) }
    ) {
        self.configuredFileURL = fileURL
        self.defaults = defaults
        self.readData = readData
        self.moveFile = moveFile
        self.captureIdentity = captureIdentity
        self.byteLimit = maximumByteCount
        self.eventCountLimit = maximumEventCount
        self.retryInterval = max(0, retryInterval)
        self.now = now
        self.encoder = Self.wireEncoder()
        self.decoder = Self.wireDecoder()
        self.state = PersistedState()
        lock.lock()
        _ = ensureLoadedLocked()
        lock.unlock()
    }

    /// Appends `event` (stamped with the current capture identity, if any). Never evicts a queued event: if admitting
    /// it would exceed either bound it is refused (false, `droppedEventCount` + 1, nothing written) and collection is
    /// paused for storage; while paused every record is refused the same way without encoding. On a write failure
    /// the full pre-admission state (events, stamps, reservation, counters) is restored and false is returned.
    @discardableResult
    func record(_ event: ImprovementEventEnvelopeV1) -> Bool {
        // Skip the keychain read entirely when collection is off; the flag is re-checked under the lock.
        guard collectionEnabledLocked() else { return false }
        // Read outside the lock: the live provider reads the keychain.
        let stamp = captureIdentity()
        lock.lock()
        defer { lock.unlock() }
        guard ensureLoadedLocked(), collectionEnabledLocked(),
              !state.events.contains(where: { $0.eventId == event.eventId }) else {
            return false
        }
        guard !pausedForStorage else {
            state.droppedEventCount = Self.saturatingIncrement(state.droppedEventCount)
            return false
        }
        let previousState = state
        let previousStamps = stamps
        let previousNoIdentityIDs = noIdentityIDs
        state.events.append(event)
        if let stamp {
            stamps[event.eventId] = stamp
        } else {
            // Recorded while signed out under this build: distinguishes it from a legacy (pre-stamping) event.
            noIdentityIDs.insert(event.eventId)
        }
        guard isWithinBoundsLocked() else {
            state = previousState
            stamps = previousStamps
            noIdentityIDs = previousNoIdentityIDs
            state.droppedEventCount = Self.saturatingIncrement(state.droppedEventCount)
            pausedForStorage = true
            return false
        }
        do {
            try persistLocked()
            return true
        } catch {
            state = previousState
            stamps = previousStamps
            noIdentityIDs = previousNoIdentityIDs
            return false
        }
    }

    /// Unrestricted form kept for existing callers and tests.
    func dequeueBatch(limit: Int = 100) throws -> ImprovementEventBatchReservationV1? {
        try dequeueBatch(limit: limit, eligibility: .unrestricted)
    }

    /// Returns the persisted reservation when all of its events are eligible and inside the server window; otherwise
    /// releases it (its events stay queued with their stamps; nothing is deleted) and reserves up to `limit` eligible
    /// in-window events in queue order. Out-of-window events are skipped and kept.
    ///
    /// Releasing rather than holding a foreign reservation keeps it from blocking this account's own events until it
    /// expires. It is safe: only one run exists at a time, so no POST can be in flight for it; a late acknowledgement
    /// for the released reservation ID throws `invalidAcknowledgement` and removes nothing; and if that batch did
    /// reach the server, its events are re-sent later under their own identity and deduplicated by event ID.
    func dequeueBatch(limit: Int, eligibility: ImprovementUploadEligibility) throws -> ImprovementEventBatchReservationV1? {
        lock.lock()
        defer { lock.unlock() }
        guard ensureLoadedLocked(), collectionEnabledLocked() else { return nil }
        let current = now()
        let previousReservation = state.activeReservation
        if let activeReservation = previousReservation {
            if activeReservation.batch.events.allSatisfy({
                isEligibleLocked($0.eventId, eligibility) && Self.isInsideServerWindow($0.occurredAt, now: current)
            }) {
                return activeReservation
            }
            state.activeReservation = nil
        }
        let didRelease = previousReservation != nil
        let events = Array(state.events.lazy.filter {
            self.isEligibleLocked($0.eventId, eligibility) && Self.isInsideServerWindow($0.occurredAt, now: current)
        }.prefix(max(1, min(limit, 100))))
        guard !events.isEmpty else {
            if didRelease {
                do {
                    try persistLocked()
                } catch {
                    state.activeReservation = previousReservation
                    throw error
                }
                // Round 6 Astra P2: the released reservation's duplicate copies left the file; the pause may clear.
                recomputeStoragePauseLocked()
            }
            return nil
        }
        let reservation = ImprovementEventBatchReservationV1(
            reservationId: UUID(),
            batch: try ImprovementEventBatchV1(events: events)
        )
        state.activeReservation = reservation
        do {
            try persistLocked()
        } catch {
            state.activeReservation = previousReservation
            throw error
        }
        // A replaced reservation can shrink (or grow) the file; derive the pause from what was written.
        if didRelease { recomputeStoragePauseLocked() }
        return reservation
    }

    func encodedBatch(for reservationId: UUID) throws -> Data {
        lock.lock()
        defer { lock.unlock() }
        guard let activeReservation = state.activeReservation,
              activeReservation.reservationId == reservationId else {
            throw ImprovementOutboxError.invalidBatch
        }
        return try encoder.encode(activeReservation.batch)
    }

    @discardableResult
    func acknowledge(reservationId: UUID, eventIDs: [UUID]) throws -> ImprovementAckResult {
        lock.lock()
        defer { lock.unlock() }
        if state.acknowledgedReservationIDs.contains(reservationId) { return .alreadyAcknowledged }
        guard let reservation = state.activeReservation,
              reservation.reservationId == reservationId,
              Set(eventIDs) == Set(reservation.batch.events.map(\.eventId)),
              eventIDs.count == reservation.batch.events.count else {
            throw ImprovementOutboxError.invalidAcknowledgement
        }
        let previousState = state
        let acknowledged = Set(eventIDs)
        state.events.removeAll { acknowledged.contains($0.eventId) }
        state.activeReservation = nil
        state.acknowledgedReservationIDs.append(reservationId)
        state.acknowledgedReservationIDs = Array(state.acknowledgedReservationIDs.suffix(50))
        do {
            try persistLocked()
        } catch {
            state = previousState
            throw error
        }
        recomputeStoragePauseLocked()
        return .acknowledged
    }

    /// Number of queued events whose IDs are in `eventIDs`. Read-only; used by the upload run's progress guard.
    func queuedEventCount(matching eventIDs: Set<UUID>) -> Int {
        lock.lock()
        defer { lock.unlock() }
        guard !eventIDs.isEmpty else { return 0 }
        return state.events.reduce(into: 0) { count, event in
            if eventIDs.contains(event.eventId) { count += 1 }
        }
    }

    func uploadCounts(eligibility: ImprovementUploadEligibility) -> ImprovementOutboxUploadCounts {
        lock.lock()
        defer { lock.unlock() }
        guard ensureLoadedLocked() else {
            return ImprovementOutboxUploadCounts(
                storageUnavailable: true, collectionEnabled: false,
                queued: 0, eligible: 0, heldOtherIdentity: 0, awaitingConfirmation: 0
            )
        }
        let enabled = collectionEnabledLocked()
        switch eligibility {
        case .unrestricted:
            let current = now()
            let inWindow = state.events.reduce(into: 0) { count, event in
                if Self.isInsideServerWindow(event.occurredAt, now: current) { count += 1 }
            }
            return ImprovementOutboxUploadCounts(
                storageUnavailable: false, collectionEnabled: enabled,
                queued: state.events.count, eligible: inWindow, heldOtherIdentity: 0, awaitingConfirmation: 0,
                heldOutsideServerWindow: state.events.count - inWindow
            )
        case let .captureIdentity(identity):
            let counts = identityCountsLocked(currentIdentity: identity)
            return ImprovementOutboxUploadCounts(
                storageUnavailable: false, collectionEnabled: enabled,
                queued: state.events.count, eligible: counts.eligible,
                heldOtherIdentity: counts.held, awaitingConfirmation: counts.awaiting,
                heldOutsideServerWindow: counts.ownOutsideWindow,
                awaitingNoIdentity: counts.awaitingNoIdentity
            )
        }
    }

    /// Cheap check for the settings list row (no encoding, no keychain read).
    func collectionState() -> ImprovementCollectionState {
        lock.lock()
        defer { lock.unlock() }
        guard ensureLoadedLocked() else {
            return unavailableReason == .unreadableByThisVersion ? .unreadableByThisVersion : .storageUnavailable
        }
        guard collectionEnabledLocked() else { return .off }
        return pausedForStorage ? .pausedForStorage : .on
    }

    /// Stamps every unstamped queued event with `identity`, only after the user confirmed exactly
    /// `expectedCount` events ("Upload N earlier events as <account>?"). A different current count throws
    /// `unstampedConfirmationStale` and changes nothing. Stamping only adds stamps and never deletes or evicts an
    /// event. It may take the file past the byte bound (#162 round 5, P2: otherwise a full queue of unstamped events
    /// could never upload); collection is then paused for storage until acknowledged uploads drain the queue.
    /// Returns the number of events stamped.
    @discardableResult
    func confirmUnstampedEvents(expectedCount: Int, as identity: String) throws -> Int {
        lock.lock()
        defer { lock.unlock() }
        guard ensureLoadedLocked() else { throw ImprovementOutboxError.storageUnavailable }
        guard !identity.isEmpty else { throw ImprovementOutboxError.invalidBatch }
        let unstamped = state.events.filter { stamps[$0.eventId] == nil }.map(\.eventId)
        guard unstamped.count == expectedCount else {
            throw ImprovementOutboxError.unstampedConfirmationStale(currentCount: unstamped.count)
        }
        guard !unstamped.isEmpty else { return 0 }
        let previousStamps = stamps
        for eventID in unstamped {
            stamps[eventID] = identity
        }
        do {
            try persistLocked()
        } catch {
            stamps = previousStamps
            throw error
        }
        // `persistLocked` dropped the now-stamped IDs from `noIdentityIDs`.
        recomputeStoragePauseLocked()
        return unstamped.count
    }

    /// Turning collection on only sets the flag; queued state is not read, changed or rewritten.
    ///
    /// Turning collection off deletes unsent events (privacy contract: opting out removes unsent events), so it
    /// requires `confirmedDeletionOfQueuedEventCount` to equal the current queued count. When the queue is empty
    /// no confirmation is needed. A missing or stale confirmation throws
    /// `ImprovementOutboxError.queuedEventDeletionNotConfirmed` and changes nothing: collection stays on and
    /// every queued event and reservation is kept. The flag is flipped only after the purge is persisted, so a
    /// failed write can never leave collection off with the events still on disk.
    ///
    /// While the queue file cannot be read both directions throw `storageUnavailable` and change nothing, so an
    /// opt-out can never flip the flag while the unread events remain on disk. This includes a file that is
    /// `unreadableByThisVersion`; only `setAsideUnreadableQueueFile` may move that file (it never deletes).
    func setCollectionEnabled(_ enabled: Bool, confirmedDeletionOfQueuedEventCount confirmedCount: Int? = nil) throws {
        lock.lock()
        defer { lock.unlock() }
        guard ensureLoadedLocked() else {
            throw ImprovementOutboxError.storageUnavailable
        }
        guard !enabled else {
            defaults.set(true, forKey: Self.collectionEnabledDefaultsKey)
            return
        }
        let queuedEventCount = state.events.count
        let isConfirmed = confirmedCount.map { $0 == queuedEventCount } ?? (queuedEventCount == 0)
        guard isConfirmed else {
            throw ImprovementOutboxError.queuedEventDeletionNotConfirmed(queuedEventCount: queuedEventCount)
        }
        let previousState = state
        let previousStamps = stamps
        let previousNoIdentityIDs = noIdentityIDs
        state.events.removeAll()
        state.activeReservation = nil
        state.acknowledgedReservationIDs.removeAll()
        stamps.removeAll()
        noIdentityIDs.removeAll()
        do {
            try persistLocked()
        } catch {
            state = previousState
            stamps = previousStamps
            noIdentityIDs = previousNoIdentityIDs
            throw error
        }
        recomputeStoragePauseLocked()
        defaults.set(false, forKey: Self.collectionEnabledDefaultsKey)
    }

    /// Move-only (never deletes, clears or rewrites events): sets the queue file that this app version cannot read
    /// aside byte-identical to `<name>.unreadable-<UTC>-<short uuid>.<ext>` and turns collection off.
    ///
    /// Under the lock it re-reads the file at the queue path (ignoring the retry interval) and proceeds only if the
    /// queue is not loaded and the bytes are STILL outbox-shaped JSON that this version cannot decode, with exactly
    /// `confirmedEventCount` entries in `events` and the same SHA-256 as `expectedDigest`, the digest of the file shown
    /// to the user (`ImprovementOutboxStatus.unreadableFileDigest`); the digest is required and always compared.
    /// Otherwise (the queue loads now, the file is missing, damaged, or its count or bytes differ) it throws
    /// `unreadableQueueFileChanged` and changes nothing; a read failure throws `storageUnavailable` and changes nothing;
    /// a failed move throws its error and changes nothing.
    func setAsideUnreadableQueueFile(confirmedEventCount: Int, expectedDigest: String) throws {
        lock.lock()
        defer { lock.unlock() }
        // A loaded queue is readable: this path must never touch it (the ordinary opt-out owns deletion).
        guard !storageAvailable else { throw ImprovementOutboxError.unreadableQueueFileChanged }
        let resolvedURL = try configuredFileURL ?? Self.defaultFileURL()
        let data: Data
        do {
            data = try readData(resolvedURL)
        } catch where Self.isDefiniteFileNotFound(error) {
            lastLoadAttempt = nil
            throw ImprovementOutboxError.unreadableQueueFileChanged
        } catch {
            throw ImprovementOutboxError.storageUnavailable
        }
        let digest = Self.sha256Hex(data)
        let stillUnreadable: Bool
        if (try? decoder.decode(PersistedState.self, from: data)) != nil {
            stillUnreadable = false
        } else if case let .unreadableByThisVersion(eventCount, _) = Self.classifyUndecodable(data) {
            stillUnreadable = eventCount == confirmedEventCount && expectedDigest == digest
        } else {
            stillUnreadable = false
        }
        guard stillUnreadable else {
            // Let the next status/entry point re-load and re-classify immediately.
            lastLoadAttempt = nil
            throw ImprovementOutboxError.unreadableQueueFileChanged
        }
        _ = try quarantineFileLocked(at: resolvedURL, label: "unreadable")
        fileURL = resolvedURL
        state = PersistedState()
        stamps = [:]
        noIdentityIDs = []
        unreadableEventCount = nil
        unreadableFileDigest = nil
        storageAvailable = true
        defaults.set(false, forKey: Self.collectionEnabledDefaultsKey)
        // The unreadable events are no longer at the queue path (they are in the set-aside file), so collection is
        // off whether or not this write of the empty queue succeeds; a later write retries it.
        try? persistLocked()
        recomputeStoragePauseLocked()
    }

    func status() -> ImprovementOutboxStatus {
        // Read outside the lock: the live provider reads the keychain.
        let currentIdentity = captureIdentity()
        lock.lock()
        defer { lock.unlock() }
        let available = ensureLoadedLocked()
        let counts = available ? identityCountsLocked(currentIdentity: currentIdentity) : IdentityCounts()
        let setAside = setAsideFileCountsLocked()
        let showUnreadable = !available && unavailableReason == .unreadableByThisVersion
        return ImprovementOutboxStatus(
            collectionEnabled: available && collectionEnabledLocked(),
            queuedEventCount: state.events.count,
            queuedByteCount: encodedByteCountLocked(),
            activeBatchEventCount: state.activeReservation?.batch.events.count ?? 0,
            droppedEventCount: state.droppedEventCount,
            recoveredCorruptionCount: state.recoveredCorruptionCount,
            configurationVersion: "local-foundation-v1",
            appVersion: bundleValue(for: "CFBundleShortVersionString"),
            buildVersion: bundleValue(for: "CFBundleVersion"),
            parserVersion: "parser-v1",
            modelLabel: "Not configured",
            uploadStatus: "Manual only; verified account scope required",
            rollbackStatus: "No local configuration deployment",
            storageUnavailable: !available,
            currentIdentityAvailable: currentIdentity != nil,
            eligibleEventCount: counts.eligible,
            heldOtherIdentityEventCount: counts.held,
            awaitingConfirmationEventCount: counts.awaiting,
            storageUnavailableReason: available ? nil : unavailableReason,
            collectionPausedForStorage: available && pausedForStorage,
            heldOutsideServerWindowCount: counts.outsideWindow,
            awaitingLegacyEventCount: counts.awaitingLegacy,
            awaitingNoIdentityEventCount: counts.awaitingNoIdentity,
            corruptFileSetAsideCount: setAside.corrupt,
            unreadableFileSetAsideCount: setAside.unreadable,
            unreadableEventCount: showUnreadable ? (unreadableEventCount ?? 0) : 0,
            unreadableFileDigest: showUnreadable ? unreadableFileDigest : nil
        )
    }

    /// Counts the distinct `<name>.corrupt-*.<ext>` and `<name>.unreadable-*.<ext>` siblings of the queue file
    /// (written only by `quarantineFileLocked`). Read-only; 0 when the directory cannot be listed.
    private func setAsideFileCountsLocked(near queueURL: URL? = nil) -> (corrupt: Int, unreadable: Int) {
        guard let url = queueURL ?? fileURL ?? configuredFileURL ?? (try? Self.defaultFileURL()),
              let names = try? FileManager.default.contentsOfDirectory(atPath: url.deletingLastPathComponent().path) else {
            return (0, 0)
        }
        let base = url.deletingPathExtension().lastPathComponent
        let suffix = "." + (url.pathExtension.isEmpty ? "json" : url.pathExtension)
        var corrupt = 0
        var unreadable = 0
        for name in Set(names) where name.hasSuffix(suffix) {
            if name.hasPrefix("\(base).corrupt-") {
                corrupt += 1
            } else if name.hasPrefix("\(base).unreadable-") {
                unreadable += 1
            }
        }
        return (corrupt, unreadable)
    }

    /// Client copy of the CURRENT server `validEventWindow`: an event is accepted iff
    /// now - `maximumAge` < occurredAt <= now + `maximumFutureSkew` (90 days back, 5 minutes ahead). This is the single
    /// definition used for reserving, counting and copy.
    ///
    /// A pending server change may remove the lower (90-day) bound. When that ships, relax `maximumAge` here (or drop
    /// the lower check) so held old events become uploadable; until then the client must match the deployed server,
    /// or a whole batch is rejected.
    static let serverEventWindow: (maximumAge: TimeInterval, maximumFutureSkew: TimeInterval) = (90 * 24 * 60 * 60, 5 * 60)

    /// Mirrors the server's `validEventWindow` (see `serverEventWindow`).
    static func isInsideServerWindow(_ occurredAt: Date, now: Date) -> Bool {
        occurredAt > now.addingTimeInterval(-serverEventWindow.maximumAge) &&
            occurredAt <= now.addingTimeInterval(serverEventWindow.maximumFutureSkew)
    }

    // MARK: - Private

    private struct IdentityCounts {
        var eligible = 0
        var held = 0
        var awaiting = 0
        var awaitingLegacy = 0
        var awaitingNoIdentity = 0
        var outsideWindow = 0
        /// Stamped with the current identity but outside the server window.
        var ownOutsideWindow = 0
    }

    /// `held` and `awaiting` partition events by stamp regardless of time (`awaiting` = `awaitingLegacy` +
    /// `awaitingNoIdentity`); `eligible` counts only current-identity events inside the server window;
    /// `outsideWindow` counts every out-of-window event (any stamp).
    private func identityCountsLocked(currentIdentity: String?) -> IdentityCounts {
        let current = now()
        var counts = IdentityCounts()
        for event in state.events {
            let inWindow = Self.isInsideServerWindow(event.occurredAt, now: current)
            if !inWindow { counts.outsideWindow += 1 }
            guard let stamp = stamps[event.eventId] else {
                counts.awaiting += 1
                if noIdentityIDs.contains(event.eventId) {
                    counts.awaitingNoIdentity += 1
                } else {
                    counts.awaitingLegacy += 1
                }
                continue
            }
            if let currentIdentity, stamp == currentIdentity {
                if inWindow { counts.eligible += 1 } else { counts.ownOutsideWindow += 1 }
            } else {
                counts.held += 1
            }
        }
        return counts
    }

    private func isEligibleLocked(_ eventID: UUID, _ eligibility: ImprovementUploadEligibility) -> Bool {
        switch eligibility {
        case .unrestricted:
            return true
        case let .captureIdentity(identity):
            return stamps[eventID] == identity
        }
    }

    private func collectionEnabledLocked() -> Bool {
        guard defaults.object(forKey: Self.collectionEnabledDefaultsKey) != nil else { return true }
        return defaults.bool(forKey: Self.collectionEnabledDefaultsKey)
    }

    /// True when the queue is loaded. While unavailable, retries the load at most once per `retryInterval`
    /// (immediately if the clock moved backwards).
    private func ensureLoadedLocked() -> Bool {
        if storageAvailable { return true }
        let current = now()
        if let lastLoadAttempt {
            let elapsed = current.timeIntervalSince(lastLoadAttempt)
            if elapsed >= 0, elapsed < retryInterval { return false }
        }
        lastLoadAttempt = current
        do {
            try loadLocked()
            return true
        } catch {
            return false
        }
    }

    /// Reads and decodes the queue. On a read failure or an outbox-shaped file this version cannot decode, the outbox
    /// stays unavailable with an empty in-memory state and the file is left exactly as it was (P1: one undecodable
    /// event must never erase the rest of the queue). A damaged (non-JSON / non-outbox) file is moved aside and an
    /// empty queue starts; if that move fails the outbox stays unavailable.
    private func loadLocked() throws {
        do {
            try loadUnclassifiedLocked()
        } catch {
            unavailableReason = (error as? ImprovementOutboxError) == .unreadableByThisVersion
                ? .unreadableByThisVersion
                : .storageBusy
            throw error
        }
    }

    private func loadUnclassifiedLocked() throws {
        unreadableEventCount = nil
        unreadableFileDigest = nil
        let resolvedURL = try configuredFileURL ?? Self.defaultFileURL()
        var loadedState: PersistedState
        var setAside = false
        switch try Self.loadState(from: resolvedURL, decoder: decoder, readData: readData) {
        case let .decoded(decoded):
            loadedState = decoded
        case let .unreadableByThisVersion(eventCount, digest):
            // Kept in place, byte-identical; only `setAsideUnreadableQueueFile` may move it.
            unreadableEventCount = eventCount
            unreadableFileDigest = digest
            throw ImprovementOutboxError.unreadableByThisVersion
        case let .damaged(previousRecoveredCount):
            // Round 6 Riley P2: not JSON or not outbox-shaped. Move it aside (never delete); a failed move throws and
            // the outbox stays unavailable without writing.
            _ = try quarantineFileLocked(at: resolvedURL, label: "corrupt")
            loadedState = PersistedState()
            // A non-JSON file salvages no counter, so also count up from the in-memory counter and never report fewer
            // recoveries than `.corrupt-` files present (successive recoveries must not reset to 1).
            loadedState.recoveredCorruptionCount = max(
                Self.saturatingIncrement(previousRecoveredCount),
                Self.saturatingIncrement(state.recoveredCorruptionCount),
                setAsideFileCountsLocked(near: resolvedURL).corrupt
            )
            setAside = true
        }
        var loadedStamps: [UUID: String] = [:]
        for group in loadedState.captureIdentityGroups ?? [] {
            for eventID in group.eventIDs {
                loadedStamps[eventID] = group.identity
            }
        }
        loadedState.captureIdentityGroups = nil
        let loadedNoIdentityIDs = Set(loadedState.noIdentityEventIDs ?? [])
        loadedState.noIdentityEventIDs = nil

        fileURL = resolvedURL
        state = loadedState
        stamps = loadedStamps
        noIdentityIDs = loadedNoIdentityIDs
        storageAvailable = true
        // A decoded file is never removed or rewritten by load: no expiry, and an over-bound file keeps every event
        // and its reservation (#162 round 4, P1). Load only derives whether collection starts paused for storage.
        // After setting a damaged file aside, the empty queue (with the counters) is written to the original path.
        if setAside { try? persistLocked() }
        recomputeStoragePauseLocked()
    }

    /// Moves `url` to a new sibling `<name>.<label>-<UTC yyyyMMdd'T'HHmmss'Z'>-<short uuid>.<ext>` with its bytes
    /// unchanged. Never overwrites (an existing destination is refused, and the mover must refuse too) and never
    /// deletes. Throws if the move fails; the file then stays where it was.
    private func quarantineFileLocked(at url: URL, label: String) throws -> URL {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "UTC")
        formatter.dateFormat = "yyyyMMdd'T'HHmmss'Z'"
        let timestamp = formatter.string(from: now())
        let shortID = UUID().uuidString.prefix(8).lowercased()
        let pathExtension = url.pathExtension.isEmpty ? "json" : url.pathExtension
        let name = "\(url.deletingPathExtension().lastPathComponent).\(label)-\(timestamp)-\(shortID).\(pathExtension)"
        let destination = url.deletingLastPathComponent().appendingPathComponent(name)
        guard !FileManager.default.fileExists(atPath: destination.path) else {
            throw CocoaError(.fileWriteFileExists)
        }
        try moveFile(url, destination)
        return destination
    }

    /// Read-only check used at admission; never removes anything. Count first so a full queue skips encoding.
    private func isWithinBoundsLocked() -> Bool {
        state.events.count <= eventCountLimit && encodedByteCountLocked() <= byteLimit
    }

    /// Paused unless the queue is strictly under both caps (room for at least one more event by count, and the file
    /// below the byte cap). Read-only; never removes anything. Count first so a full queue skips encoding.
    private func recomputeStoragePauseLocked() {
        pausedForStorage = !(state.events.count < eventCountLimit && encodedByteCountLocked() < byteLimit)
    }

    /// Byte size of exactly what `persistLocked` writes, capture-identity side map included, so the 5 MB bound and
    /// "Queue storage" match the file on disk.
    private func encodedByteCountLocked() -> Int {
        (try? encoder.encode(persistedRepresentationLocked().state).count) ?? 0
    }

    /// The on-disk representation of the current queue, the stamps that still belong to a queued event, and the
    /// recorded-without-identity IDs that still belong to a queued unstamped event.
    private func persistedRepresentationLocked() -> (
        state: PersistedState, liveStamps: [UUID: String], liveNoIdentityIDs: Set<UUID>
    ) {
        let stampSnapshot = captureIdentityGroupsLocked()
        var persisted = state
        persisted.captureIdentityGroups = stampSnapshot.groups
        // Queue order (deterministic); nil when empty so a legacy-only queue keeps the earlier format.
        var noIdentityList: [UUID] = []
        if !noIdentityIDs.isEmpty {
            for event in state.events where stamps[event.eventId] == nil && noIdentityIDs.contains(event.eventId) {
                noIdentityList.append(event.eventId)
            }
        }
        persisted.noIdentityEventIDs = noIdentityList.isEmpty ? nil : noIdentityList
        return (persisted, stampSnapshot.liveStamps, Set(noIdentityList))
    }

    /// Stamp groups for the queued events, in queue order of first appearance (deterministic), plus the stamps that
    /// still belong to a queued event. Nil groups when nothing is stamped, so an unstamped queue is written in exactly
    /// the pre-#162 format.
    private func captureIdentityGroupsLocked() -> (groups: [CaptureIdentityGroup]?, liveStamps: [UUID: String]) {
        var groups: [CaptureIdentityGroup] = []
        var indexByIdentity: [String: Int] = [:]
        var liveStamps: [UUID: String] = [:]
        for event in state.events {
            guard let identity = stamps[event.eventId] else { continue }
            liveStamps[event.eventId] = identity
            if let index = indexByIdentity[identity] {
                groups[index].eventIDs.append(event.eventId)
            } else {
                indexByIdentity[identity] = groups.count
                groups.append(CaptureIdentityGroup(identity: identity, eventIDs: [event.eventId]))
            }
        }
        return (groups.isEmpty ? nil : groups, liveStamps)
    }

    /// Never writes while the queue is unavailable, so an unreadable file is never replaced.
    private func persistLocked() throws {
        guard storageAvailable, let fileURL else { return }
        let directoryURL = fileURL.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        try FileManager.default.setAttributes(
            [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
            ofItemAtPath: directoryURL.path
        )
        let representation = persistedRepresentationLocked()
        let data = try encoder.encode(representation.state)
        let temporaryURL = directoryURL.appendingPathComponent(".\(fileURL.lastPathComponent).\(UUID().uuidString).tmp")
        try data.write(to: temporaryURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        if FileManager.default.fileExists(atPath: fileURL.path) {
            _ = try FileManager.default.replaceItemAt(fileURL, withItemAt: temporaryURL)
        } else {
            try FileManager.default.moveItem(at: temporaryURL, to: fileURL)
        }
        // Committed: forget stamps (and no-identity markers) of events that are no longer queued or now stamped.
        stamps = representation.liveStamps
        noIdentityIDs = representation.liveNoIdentityIDs
    }

    private func bundleValue(for key: String) -> String {
        (Bundle.main.object(forInfoDictionaryKey: key) as? String) ?? "unknown"
    }

    static func wireEncoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }

    static func wireDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }

    private static func defaultFileURL() throws -> URL {
        guard let applicationSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
            throw CocoaError(.fileNoSuchFile)
        }
        return applicationSupport.appendingPathComponent("ClinicCaseManager", isDirectory: true).appendingPathComponent("improvement-events-v1.json")
    }

    private enum LoadedFile {
        case decoded(PersistedState)
        /// Outbox-shaped JSON (an object with an `events` array) that fails typed decoding; SHA-256 hex of its bytes.
        case unreadableByThisVersion(eventCount: Int, digest: String)
        /// Not JSON, or JSON that is not an outbox-shaped object. The counter is salvaged when present and plausible.
        case damaged(previousRecoveredCount: Int)
    }

    /// Salvaged counters from a damaged file above this are discarded as implausible (treated as 0).
    static let maximumSalvagedCounter = 1_000_000_000

    /// `value + 1`, clamped at `Int.max` (never traps on a counter read from disk).
    static func saturatingIncrement(_ value: Int) -> Int {
        let (sum, overflow) = value.addingReportingOverflow(1)
        return overflow ? Int.max : sum
    }

    /// A counter salvaged from damaged JSON: kept only when it is a non-negative integer no larger than
    /// `maximumSalvagedCounter`; anything else (negative, absurd, non-integer) is discarded as 0.
    static func salvagedCounter(_ value: Any?) -> Int {
        guard let count = value as? Int, (0...maximumSalvagedCounter).contains(count) else { return 0 }
        return count
    }

    static func sha256Hex(_ data: Data) -> String {
        ImprovementSHA256.hexDigest(data)
    }

    private static func loadState(
        from fileURL: URL,
        decoder: JSONDecoder,
        readData: DataReader
    ) throws -> LoadedFile {
        // Read directly instead of asking `fileExists(atPath:)`, which also answers false when existence cannot be
        // determined (for example an inaccessible parent directory). Only a definite "no such file" starts an empty
        // queue; any other read failure is not corruption: propagate it and leave the file exactly as it is.
        let data: Data
        do {
            data = try readData(fileURL)
        } catch where isDefiniteFileNotFound(error) {
            return .decoded(PersistedState())
        }
        do {
            return .decoded(try decoder.decode(PersistedState.self, from: data))
        } catch {
            return classifyUndecodable(data)
        }
    }

    /// P1: outbox-shaped bytes that do not decode (for example one event with an enum value from a newer build) are
    /// never moved automatically: the queue stays unavailable until a build that can read it opens it. Anything else
    /// (truncated, non-JSON, a non-object, or an object without an `events` array) cannot be a readable queue for any
    /// build and is classified as damaged.
    private static func classifyUndecodable(_ data: Data) -> LoadedFile {
        guard let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            return .damaged(previousRecoveredCount: 0)
        }
        guard let events = object["events"] as? [Any] else {
            return .damaged(previousRecoveredCount: salvagedCounter(object["recoveredCorruptionCount"]))
        }
        return .unreadableByThisVersion(eventCount: events.count, digest: sha256Hex(data))
    }

    /// True only for an explicit file-not-found error (Cocoa "no such file" or POSIX ENOENT). Permission, data
    /// protection and other I/O errors return false so the caller keeps the existing file untouched.
    static func isDefiniteFileNotFound(_ error: Error) -> Bool {
        let nsError = error as NSError
        if nsError.domain == NSCocoaErrorDomain {
            return nsError.code == CocoaError.fileReadNoSuchFile.rawValue ||
                nsError.code == CocoaError.fileNoSuchFile.rawValue
        }
        if nsError.domain == NSPOSIXErrorDomain {
            return nsError.code == Int(POSIXErrorCode.ENOENT.rawValue)
        }
        return false
    }

    /// One capture identity and the queued event IDs stamped with it. Local only; never uploaded.
    struct CaptureIdentityGroup: Codable, Equatable {
        let identity: String
        var eventIDs: [UUID]
    }

    /// On-disk format. Existing keys and types are unchanged so queues written by earlier builds decode intact.
    /// `captureIdentityGroups` is Optional: synthesized Codable decodes it with `decodeIfPresent` (absent in older
    /// files) and omits it when nil, so an unstamped queue is written byte-for-byte in the earlier format. Older builds
    /// ignore the key; their rewrite drops it and the events fall back to awaiting confirmation (nothing is lost).
    /// `noIdentityEventIDs` (round 6) is Optional the same way: absent in older files, omitted when nil, ignored by
    /// older builds (an older rewrite makes no-identity events look legacy; nothing lost).
    private struct PersistedState: Codable {
        var events: [ImprovementEventEnvelopeV1] = []
        var activeReservation: ImprovementEventBatchReservationV1?
        var acknowledgedReservationIDs: [UUID] = []
        var droppedEventCount = 0
        var recoveredCorruptionCount = 0
        var captureIdentityGroups: [CaptureIdentityGroup]?
        /// Unstamped queued events recorded by this build while no capture identity was available.
        var noIdentityEventIDs: [UUID]?
    }
}
