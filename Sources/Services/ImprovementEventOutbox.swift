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
    /// The queue file was read but its contents could not be decoded by this app version (for example an event
    /// value written by a newer build). The file is kept byte-for-byte; nothing was recorded, reserved or deleted.
    case unreadableByThisVersion
}

/// Why the queue is currently unavailable. In both cases the file is kept exactly as it is and loading is retried.
enum ImprovementQueueUnavailableReason: Equatable, Sendable {
    /// The file could not be read (device locked before first unlock, storage busy, permission).
    case storageBusy
    /// The file was read but this app version cannot decode it.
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
        heldOutsideServerWindowCount: Int = 0
    ) {
        self.collectionPausedForStorage = collectionPausedForStorage
        self.heldOutsideServerWindowCount = heldOutsideServerWindowCount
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
///     without encoding. The pause is in memory only and is recomputed on load and after every acknowledgement or
///     opt-out: it clears when the queue is back under both caps.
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
/// - A file that reads but does not decode (for example an enum value written by a newer build) is never deleted or
///   rewritten: the outbox stays unavailable (`unreadableByThisVersion`) and keeps retrying, like a read failure.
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
        maximumEventCount: Int = ImprovementEventOutbox.maximumEventCount
    ) throws {
        self.configuredFileURL = fileURL
        self.defaults = defaults
        self.readData = readData
        self.captureIdentity = captureIdentity
        self.byteLimit = maximumByteCount
        self.eventCountLimit = maximumEventCount
        self.retryInterval = Self.defaultRetryInterval
        self.now = Date.init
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
        maximumEventCount: Int = ImprovementEventOutbox.maximumEventCount
    ) {
        self.configuredFileURL = fileURL
        self.defaults = defaults
        self.readData = readData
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
            state.droppedEventCount += 1
            return false
        }
        let previousState = state
        let previousStamps = stamps
        state.events.append(event)
        if let stamp { stamps[event.eventId] = stamp }
        guard isWithinBoundsLocked() else {
            state = previousState
            stamps = previousStamps
            state.droppedEventCount += 1
            pausedForStorage = true
            return false
        }
        do {
            try persistLocked()
            return true
        } catch {
            state = previousState
            stamps = previousStamps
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
                queued: state.events.count, eligible: inWindow, heldOtherIdentity: 0, awaitingConfirmation: 0
            )
        case let .captureIdentity(identity):
            let counts = identityCountsLocked(currentIdentity: identity)
            return ImprovementOutboxUploadCounts(
                storageUnavailable: false, collectionEnabled: enabled,
                queued: state.events.count, eligible: counts.eligible,
                heldOtherIdentity: counts.held, awaitingConfirmation: counts.awaiting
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
    /// While the queue file is unreadable both directions throw `storageUnavailable` and change nothing, so an
    /// opt-out can never flip the flag while the unread events remain on disk.
    func setCollectionEnabled(_ enabled: Bool, confirmedDeletionOfQueuedEventCount confirmedCount: Int? = nil) throws {
        lock.lock()
        defer { lock.unlock() }
        guard ensureLoadedLocked() else { throw ImprovementOutboxError.storageUnavailable }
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
        state.events.removeAll()
        state.activeReservation = nil
        state.acknowledgedReservationIDs.removeAll()
        stamps.removeAll()
        do {
            try persistLocked()
        } catch {
            state = previousState
            stamps = previousStamps
            throw error
        }
        recomputeStoragePauseLocked()
        defaults.set(false, forKey: Self.collectionEnabledDefaultsKey)
    }

    func status() -> ImprovementOutboxStatus {
        // Read outside the lock: the live provider reads the keychain.
        let currentIdentity = captureIdentity()
        lock.lock()
        defer { lock.unlock() }
        let available = ensureLoadedLocked()
        let counts = available
            ? identityCountsLocked(currentIdentity: currentIdentity)
            : (eligible: 0, held: 0, awaiting: 0, outsideWindow: 0)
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
            heldOutsideServerWindowCount: counts.outsideWindow
        )
    }

    /// Mirrors the server's `validEventWindow`: accepted iff now - 90 days < occurredAt <= now + 5 minutes.
    static func isInsideServerWindow(_ occurredAt: Date, now: Date) -> Bool {
        occurredAt > now.addingTimeInterval(-90 * 24 * 60 * 60) && occurredAt <= now.addingTimeInterval(5 * 60)
    }

    // MARK: - Private

    /// `held` and `awaiting` partition events by stamp regardless of time; `eligible` counts only current-identity
    /// events inside the server window; `outsideWindow` counts every out-of-window event (any stamp).
    private func identityCountsLocked(currentIdentity: String?) -> (eligible: Int, held: Int, awaiting: Int, outsideWindow: Int) {
        let current = now()
        var eligible = 0
        var held = 0
        var awaiting = 0
        var outsideWindow = 0
        for event in state.events {
            let inWindow = Self.isInsideServerWindow(event.occurredAt, now: current)
            if !inWindow { outsideWindow += 1 }
            guard let stamp = stamps[event.eventId] else {
                awaiting += 1
                continue
            }
            if let currentIdentity, stamp == currentIdentity {
                if inWindow { eligible += 1 }
            } else {
                held += 1
            }
        }
        return (eligible, held, awaiting, outsideWindow)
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

    /// Reads, decodes, prunes and bounds the queue. On any failure, including bytes that read but do not decode, the
    /// outbox stays unavailable with an empty in-memory state and the file is left exactly as it was (P1: one
    /// undecodable event must never erase the rest of the queue).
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
        let resolvedURL = try configuredFileURL ?? Self.defaultFileURL()
        // `recoveredCorruptionCount` is kept as persisted; it is no longer incremented because nothing is deleted.
        var loadedState = try Self.loadState(from: resolvedURL, decoder: decoder, readData: readData)
        var loadedStamps: [UUID: String] = [:]
        for group in loadedState.captureIdentityGroups ?? [] {
            for eventID in group.eventIDs {
                loadedStamps[eventID] = group.identity
            }
        }
        loadedState.captureIdentityGroups = nil

        fileURL = resolvedURL
        state = loadedState
        stamps = loadedStamps
        storageAvailable = true
        // Load never removes or rewrites anything: no expiry, and an over-bound file keeps every event and its
        // reservation (#162 round 4, P1). It only derives whether collection starts paused for storage.
        recomputeStoragePauseLocked()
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

    /// The on-disk representation of the current queue and the stamps that still belong to a queued event.
    private func persistedRepresentationLocked() -> (state: PersistedState, liveStamps: [UUID: String]) {
        let stampSnapshot = captureIdentityGroupsLocked()
        var persisted = state
        persisted.captureIdentityGroups = stampSnapshot.groups
        return (persisted, stampSnapshot.liveStamps)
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
        // Committed: forget stamps of events that are no longer queued.
        stamps = representation.liveStamps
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

    private static func loadState(
        from fileURL: URL,
        decoder: JSONDecoder,
        readData: DataReader
    ) throws -> PersistedState {
        // Read directly instead of asking `fileExists(atPath:)`, which also answers false when existence cannot be
        // determined (for example an inaccessible parent directory). Only a definite "no such file" starts an empty
        // queue; any other read failure is not corruption: propagate it and leave the file exactly as it is.
        let data: Data
        do {
            data = try readData(fileURL)
        } catch where isDefiniteFileNotFound(error) {
            return PersistedState()
        }
        do {
            return try decoder.decode(PersistedState.self, from: data)
        } catch {
            // P1: bytes that read but do not decode (for example one event with an enum value from a newer build)
            // are never deleted or replaced. The queue stays unavailable until a build that can read it opens it.
            throw ImprovementOutboxError.unreadableByThisVersion
        }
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
    private struct PersistedState: Codable {
        var events: [ImprovementEventEnvelopeV1] = []
        var activeReservation: ImprovementEventBatchReservationV1?
        var acknowledgedReservationIDs: [UUID] = []
        var droppedEventCount = 0
        var recoveredCorruptionCount = 0
        var captureIdentityGroups: [CaptureIdentityGroup]?
    }
}
