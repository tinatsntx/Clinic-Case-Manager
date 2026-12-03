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
    /// The opt-out refused because the set-aside sibling files present now are not exactly the ones the dialog named
    /// (`expectedSetAsideFileNames`), or the unconfirmed (no-dialog) opt-out found set-aside files. Nothing was
    /// deleted or turned off; re-show the dialog with `current`.
    case setAsideFilesChanged(current: ImprovementOptOutConfirmation)
}

/// What the opt-out dialog names, captured together under the outbox lock: the live queued count and the sorted
/// names of the set-aside sibling files. Passed back to `setCollectionEnabled(false, ...)`, which revalidates both.
struct ImprovementOptOutConfirmation: Equatable, Sendable {
    let queuedEventCount: Int
    /// Sorted file names (last path components) of the validated set-aside siblings of the queue file.
    let setAsideFileNames: [String]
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
    let appVersion: String
    let buildVersion: String
    let uploadStatus: String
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
    /// Queued events (any stamp) whose `occurredAt` is outside the client upload window (179 days or older, i.e. the
    /// server's 180 days minus a 1-day clock margin, or more than 5 minutes in the future). They are kept on the phone and never reserved or uploaded. Overlaps the
    /// identity counts above; `eligibleEventCount` excludes them. Derived, not persisted.
    let heldOutsideServerWindowCount: Int
    /// Split of `awaitingConfirmationEventCount`: unstamped events queued before this build recorded capture
    /// identities (legacy) ...
    let awaitingLegacyEventCount: Int
    /// ... and unstamped events this build recorded when it couldn't confirm the signed-in account (signed out or a
    /// session read failure; no verifiable identity).
    let awaitingNoIdentityEventCount: Int
    /// Damaged (`.corrupt-`) queue files set aside next to the queue file on this iPhone. Derived from the sibling
    /// files present in the directory, so it survives relaunch and a failed write of the fresh queue. Removed only by
    /// the count-confirmed opt-out or the set-aside retention bound (see `ImprovementEventOutbox`).
    let corruptFileSetAsideCount: Int
    /// Unreadable-by-this-version (`.unreadable-`) queue files the user set aside on this iPhone. Derived from the
    /// directory and removed like `corruptFileSetAsideCount`.
    let unreadableFileSetAsideCount: Int
    /// While `storageUnavailableReason == .unreadableByThisVersion`: the number of entries in the unreadable file's
    /// `events` array, which `setAsideUnreadableQueueFile` must be confirmed with. 0 otherwise.
    let unreadableEventCount: Int
    /// While `storageUnavailableReason == .unreadableByThisVersion`: SHA-256 (hex) of the unreadable file's bytes as
    /// last read, passed back to `setAsideUnreadableQueueFile` so only the file the user saw is moved. Nil otherwise.
    let unreadableFileDigest: String?
    /// Sorted names of the set-aside sibling files counted above (both kinds). Informational; the opt-out dialog
    /// captures its own copy live via `ImprovementEventOutbox.optOutConfirmation()`.
    let setAsideFileNames: [String]

    init(
        collectionEnabled: Bool,
        queuedEventCount: Int,
        queuedByteCount: Int,
        activeBatchEventCount: Int,
        droppedEventCount: Int,
        recoveredCorruptionCount: Int,
        appVersion: String,
        buildVersion: String,
        uploadStatus: String,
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
        unreadableFileDigest: String? = nil,
        setAsideFileNames: [String] = []
    ) {
        self.setAsideFileNames = setAsideFileNames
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
        self.appVersion = appVersion
        self.buildVersion = buildVersion
        self.uploadStatus = uploadStatus
        self.storageUnavailable = storageUnavailable
        self.currentIdentityAvailable = currentIdentityAvailable
        self.eligibleEventCount = eligibleEventCount
        self.heldOtherIdentityEventCount = heldOtherIdentityEventCount
        self.awaitingConfirmationEventCount = awaitingConfirmationEventCount
    }
}

/// What the count-confirmed opt-out did with the set-aside (`.corrupt-` / `.unreadable-`) sibling files.
struct ImprovementOptOutOutcome: Equatable, Sendable {
    var removedSetAsideFileCount = 0
    /// Set-aside files that could not be removed and are still on this iPhone. The opt-out itself (queue purge,
    /// collection off) has already succeeded; turning collection on and off again retries.
    var failedSetAsideFileCount = 0
    /// The directory could not be listed, so set-aside files could not be checked or removed (none were removed).
    /// Cleanup is incomplete; turning collection on and off again retries.
    var setAsideListingFailed = false
    /// Listed entries with an exact set-aside name whose file metadata (or file type) could not be read, so they could not be
    /// validated and were not removed (they may still be on this iPhone). Cleanup is incomplete; retry as above.
    var indeterminateSetAsideFileCount = 0

    /// True when set-aside cleanup did not fully happen and the user should be told to retry.
    var cleanupIncomplete: Bool {
        failedSetAsideFileCount > 0 || setAsideListingFailed || indeterminateSetAsideFileCount > 0
    }
}

/// Local, bounded queue of enum-only improvement events.
///
/// Sign-out does not touch the queue or the set-aside files: both are held across sign-out by design.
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
///   recorded long ago is kept until one of those two paths removes it. This promise covers the LIVE queue only: a
///   damaged or unreadable file that was set aside (which may hold unsent events) follows the bounded set-aside
///   retention below, which the set-aside confirmation discloses. The 5 MB bound and "Queue storage" measure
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
/// - Server window (#162 round 5, P1; widened to 180 days): the server rejects a whole batch if any event's
///   `occurredAt` is <= now - 180 days or > now + 5 minutes (see `serverMaximumAge` for the release-order note).
///   The client keeps a 1-day clock-lag margin (`clientClockMargin`), so `dequeueBatch` reserves only events with
///   now - 179 days < occurredAt <= now + 5 minutes (by the injectable `now` clock) and releases a persisted reservation containing an out-of-window event. Out-of-window events are HELD on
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
///     never deleting), `recoveredCorruptionCount` = max(previous cumulative counter + 1, salvaged counter + 1,
///     `.corrupt-` siblings present before this move + 1) (saturating), then an empty queue and the outbox becomes
///     available. The cumulative counter is also kept in `UserDefaults`, independent of the queue file and of the
///     (pruned) sibling files, so it is never derived downward from surviving files. If the move fails the outbox
///     stays unavailable and writes nothing.
///   - Set-aside counts (`corruptFileSetAsideCount`, `unreadableFileSetAsideCount`) are derived from the sibling
///     files present in the directory, not from a persisted counter. Only regular, non-symlink files with the exact
///     quarantine name (`<name>.<corrupt|unreadable>-<canonical UTC yyyyMMdd'T'HHmmss'Z'>-<8 lowercase hex>.<ext>`)
///     count as set-aside files; only those are ever removed or marked.
///   - Set-aside files are excluded from device backup (the live queue file is not: a restore must keep queued events),
///     both right after a set-aside and for existing set-aside files on every successful load.
///   - Set-aside retention (NEW-1): right after a new set-aside file is created, only the newest
///     `setAsideFileLimitPerKind` files of each kind are kept (by the UTC timestamp in the name, then modification
///     date), then the oldest set-aside files are removed until their total is <= `setAsideByteLimit`. The file just
///     created and the live queue file are never removed; a failed removal is ignored and retried at the next set-aside.
///   - The count-confirmed opt-out also removes the set-aside siblings, after the queue purge has succeeded, but only
///     when the current set equals exactly the names the dialog showed (`ImprovementOptOutConfirmation`).
final class ImprovementEventOutbox {
    static let shared = ImprovementEventOutbox(
        retryingFileURL: nil,
        captureIdentity: { ImprovementCaptureIdentity.savedConnectionHash() }
    )

    static let maximumEventCount = 10_000
    static let maximumByteCount = 5 * 1024 * 1024
    static let defaultRetryInterval: TimeInterval = 3
    /// Newest set-aside files kept per kind (`.corrupt-`, `.unreadable-`).
    static let setAsideFileLimitPerKind = 3
    /// Total bytes of set-aside files kept (oldest removed first; never the file just created).
    static let setAsideByteLimit = 20 * 1024 * 1024

    typealias DataReader = (URL) throws -> Data
    typealias CaptureIdentityProvider = () -> String?
    /// Moves a file (source, destination). Must fail rather than overwrite an existing destination, like
    /// `FileManager.moveItem(at:to:)`. Injectable so tests can simulate a failed move.
    typealias FileMover = (URL, URL) throws -> Void
    /// Removes one set-aside file. Never called with the live queue file. Injectable so tests can simulate a failure.
    typealias FileRemover = (URL) throws -> Void
    /// Lists the names in the queue file's directory. Injectable so tests can simulate a listing failure.
    typealias DirectoryLister = (URL) throws -> [String]
    static let defaultDirectoryLister: DirectoryLister = { try FileManager.default.contentsOfDirectory(atPath: $0.path) }
    /// The entry metadata used to validate a set-aside sibling (never follows a symlink's target).
    /// The file-type fields are tri-state: `nil` means the type was not reported (unknown), never "not a file".
    struct FileMetadata: Equatable, Sendable {
        var isRegularFile: Bool?
        var isSymbolicLink: Bool?
        var byteCount: Int
        var modificationDate: Date?
    }
    /// Reads one listed entry's metadata. Injectable so tests can simulate an unreadable entry.
    typealias FileMetadataReader = (URL) throws -> FileMetadata
    static let defaultFileMetadataReader: FileMetadataReader = { url in
        let values = try url.resourceValues(forKeys: [
            .isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey, .contentModificationDateKey
        ])
        return FileMetadata(
            isRegularFile: values.isRegularFile,
            isSymbolicLink: values.isSymbolicLink,
            byteCount: values.fileSize ?? 0,
            modificationDate: values.contentModificationDate
        )
    }

    private static let collectionEnabledDefaultsKey = "improvement.collection-enabled.v1"
    /// Cumulative damaged-file recoveries, kept apart from the queue file (which is what gets damaged) and from the
    /// pruned sibling files.
    private static let recoveredCorruptionCountDefaultsKey = "improvement.recovered-corruption-count.v1"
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
    private let removeFile: FileRemover
    private let listDirectory: DirectoryLister
    private let readFileMetadata: FileMetadataReader
    /// `setAsideFileLimitPerKind` / `setAsideByteLimit` in the app; injectable for tests.
    private let setAsideCountLimit: Int
    private let setAsideBytesLimit: Int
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
        moveFile: @escaping FileMover = { try FileManager.default.moveItem(at: $0, to: $1) },
        setAsideFileLimitPerKind: Int = ImprovementEventOutbox.setAsideFileLimitPerKind,
        setAsideByteLimit: Int = ImprovementEventOutbox.setAsideByteLimit,
        removeFile: @escaping FileRemover = { try FileManager.default.removeItem(at: $0) },
        listDirectory: @escaping DirectoryLister = ImprovementEventOutbox.defaultDirectoryLister,
        readFileMetadata: @escaping FileMetadataReader = ImprovementEventOutbox.defaultFileMetadataReader
    ) throws {
        self.configuredFileURL = fileURL
        self.defaults = defaults
        self.readData = readData
        self.moveFile = moveFile
        self.removeFile = removeFile
        self.listDirectory = listDirectory
        self.readFileMetadata = readFileMetadata
        self.setAsideCountLimit = max(1, setAsideFileLimitPerKind)
        self.setAsideBytesLimit = max(0, setAsideByteLimit)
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
        moveFile: @escaping FileMover = { try FileManager.default.moveItem(at: $0, to: $1) },
        setAsideFileLimitPerKind: Int = ImprovementEventOutbox.setAsideFileLimitPerKind,
        setAsideByteLimit: Int = ImprovementEventOutbox.setAsideByteLimit,
        removeFile: @escaping FileRemover = { try FileManager.default.removeItem(at: $0) },
        listDirectory: @escaping DirectoryLister = ImprovementEventOutbox.defaultDirectoryLister,
        readFileMetadata: @escaping FileMetadataReader = ImprovementEventOutbox.defaultFileMetadataReader
    ) {
        self.configuredFileURL = fileURL
        self.defaults = defaults
        self.readData = readData
        self.moveFile = moveFile
        self.removeFile = removeFile
        self.listDirectory = listDirectory
        self.readFileMetadata = readFileMetadata
        self.setAsideCountLimit = max(1, setAsideFileLimitPerKind)
        self.setAsideBytesLimit = max(0, setAsideByteLimit)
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
        guard state.events.count <= eventCountLimit else {
            state = previousState
            stamps = previousStamps
            noIdentityIDs = previousNoIdentityIDs
            state.droppedEventCount = Self.saturatingIncrement(state.droppedEventCount)
            pausedForStorage = true
            return false
        }
        let representation = persistedRepresentationLocked()
        guard let encodedData = try? encoder.encode(representation.state),
              encodedData.count <= byteLimit else {
            state = previousState
            stamps = previousStamps
            noIdentityIDs = previousNoIdentityIDs
            state.droppedEventCount = Self.saturatingIncrement(state.droppedEventCount)
            pausedForStorage = true
            return false
        }
        do {
            try persistEncodedLocked(encodedData, representation: representation)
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
    ///
    /// NEW-1: set-aside `.corrupt-` / `.unreadable-` siblings are bound to the dialog. Under the lock, before anything
    /// changes, the current validated sibling set must equal `expectedSetAsideFileNames` (the names the dialog showed;
    /// default none) when `confirmedDeletionOfQueuedEventCount` is given, and must be empty for the unconfirmed
    /// (no-dialog) opt-out. Otherwise it throws `setAsideFilesChanged(current:)` and changes nothing. After the purge
    /// is persisted and collection is off, exactly those siblings are removed; nothing else in the directory is
    /// touched. A failed removal, an exact-pattern sibling whose metadata cannot be read (named in the dialog's set but
    /// never removed), or a directory that cannot be listed (nothing removed), does not throw (the opt-out already
    /// succeeded); it is reported in the returned outcome as incomplete cleanup. A queue directory that definitely does
    /// not exist yet lists as empty (complete cleanup).
    @discardableResult
    func setCollectionEnabled(
        _ enabled: Bool,
        confirmedDeletionOfQueuedEventCount confirmedCount: Int? = nil,
        expectedSetAsideFileNames: [String] = []
    ) throws -> ImprovementOptOutOutcome {
        lock.lock()
        defer { lock.unlock() }
        guard ensureLoadedLocked() else {
            throw ImprovementOutboxError.storageUnavailable
        }
        guard !enabled else {
            defaults.set(true, forKey: Self.collectionEnabledDefaultsKey)
            return ImprovementOptOutOutcome()
        }
        let queuedEventCount = state.events.count
        let isConfirmed = confirmedCount.map { $0 == queuedEventCount } ?? (queuedEventCount == 0)
        guard isConfirmed else {
            throw ImprovementOutboxError.queuedEventDeletionNotConfirmed(queuedEventCount: queuedEventCount)
        }
        // Nil when the directory cannot be listed: the opt-out still proceeds (it must never be blocked), removes no
        // sibling and reports incomplete cleanup. Names whose metadata could not be read are bound to the dialog too,
        // but are never removed (they could not be validated) and make cleanup incomplete.
        let currentListing = setAsideListingLocked()
        if let currentListing {
            let currentNames = currentListing.sortedNames
            let expectedNames = confirmedCount == nil ? [] : expectedSetAsideFileNames.sorted()
            guard currentNames == expectedNames else {
                throw ImprovementOutboxError.setAsideFilesChanged(current: ImprovementOptOutConfirmation(
                    queuedEventCount: queuedEventCount, setAsideFileNames: currentNames
                ))
            }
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
        var outcome = ImprovementOptOutOutcome()
        guard let currentListing else {
            outcome.setAsideListingFailed = true
            return outcome
        }
        outcome.indeterminateSetAsideFileCount = currentListing.indeterminate.count
        // Exactly the validated set that equals the names the dialog showed (empty for the unconfirmed path).
        for file in currentListing.files {
            if removeSetAsideFileLocked(file.url) {
                outcome.removedSetAsideFileCount += 1
            } else {
                outcome.failedSetAsideFileCount += 1
            }
        }
        return outcome
    }

    /// The live queued count and sorted set-aside sibling names, captured together under the lock, for the opt-out
    /// dialog. Nil while the queue is unavailable. Read-only. A directory that cannot be listed yields no names; the
    /// opt-out then reports incomplete cleanup (or refuses with fresh names if they become listable).
    func optOutConfirmation() -> ImprovementOptOutConfirmation? {
        lock.lock()
        defer { lock.unlock() }
        guard ensureLoadedLocked() else { return nil }
        return ImprovementOptOutConfirmation(
            queuedEventCount: state.events.count,
            setAsideFileNames: setAsideListingLocked()?.sortedNames ?? []
        )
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
        let setAsideURL = try quarantineFileLocked(at: resolvedURL, label: "unreadable")
        pruneSetAsideFilesLocked(keeping: setAsideURL, near: resolvedURL)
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
        let setAsideListing = setAsideListingLocked() ?? SetAsideListing()
        let setAside = (
            corrupt: setAsideListing.count(of: .corrupt),
            unreadable: setAsideListing.count(of: .unreadable)
        )
        let showUnreadable = !available && unavailableReason == .unreadableByThisVersion
        return ImprovementOutboxStatus(
            collectionEnabled: available && collectionEnabledLocked(),
            queuedEventCount: state.events.count,
            queuedByteCount: encodedByteCountLocked(),
            activeBatchEventCount: state.activeReservation?.batch.events.count ?? 0,
            droppedEventCount: state.droppedEventCount,
            recoveredCorruptionCount: cumulativeRecoveryCountLocked(),
            appVersion: bundleValue(for: "CFBundleShortVersionString"),
            buildVersion: bundleValue(for: "CFBundleVersion"),
            uploadStatus: "Manual only; verified account scope required",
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
            unreadableFileDigest: showUnreadable ? unreadableFileDigest : nil,
            setAsideFileNames: setAsideListing.sortedNames
        )
    }

    /// Cumulative damaged-file recoveries: the larger of the queue file's counter and the independent copy in
    /// `UserDefaults` (negative treated as 0). Never derived from the surviving sibling files.
    private func cumulativeRecoveryCountLocked() -> Int {
        max(state.recoveredCorruptionCount, defaults.integer(forKey: Self.recoveredCorruptionCountDefaultsKey), 0)
    }

    private enum SetAsideKind: String, CaseIterable {
        case corrupt
        case unreadable
    }

    private struct SetAsideFile {
        let url: URL
        let kind: SetAsideKind
        /// The UTC timestamp in the name.
        let nameDate: Date
        let modificationDate: Date?
        let byteCount: Int
    }

    /// The files next to the queue file whose name is exactly what `quarantineFileLocked` writes
    /// (`<name>.<corrupt|unreadable>-<canonical UTC yyyyMMdd'T'HHmmss'Z'>-<8 lowercase hex>.<ext>`) and that are
    /// regular files, not symlinks (see `validatedSetAsideFileLocked`). Never includes the queue file itself or anything
    /// else in the directory. Read-only; nil when the directory cannot be listed.
    private func setAsideFilesLocked(near queueURL: URL? = nil) -> [SetAsideFile]? {
        setAsideListingLocked(near: queueURL)?.files
    }

    /// One directory listing classified into validated set-aside files and exact-pattern names whose metadata could
    /// not be read (indeterminate: never removed or marked, but bound to the opt-out dialog and reported as incomplete
    /// cleanup).
    private struct SetAsideListing {
        var files: [SetAsideFile] = []
        var indeterminate: [(name: String, kind: SetAsideKind)] = []

        var sortedNames: [String] { (files.map(\.url.lastPathComponent) + indeterminate.map(\.name)).sorted() }

        func count(of kind: SetAsideKind) -> Int {
            files.filter { $0.kind == kind }.count + indeterminate.filter { $0.kind == kind }.count
        }
    }

    /// Read-only. Nil when the directory cannot be listed (access or I/O error). A directory that definitely does
    /// not exist (no such file) cannot contain siblings and lists as empty.
    private func setAsideListingLocked(near queueURL: URL? = nil) -> SetAsideListing? {
        guard let url = queueURL ?? fileURL ?? configuredFileURL ?? (try? Self.defaultFileURL()) else { return nil }
        let names: [String]
        do {
            names = try listDirectory(url.deletingLastPathComponent())
        } catch where Self.isDefiniteFileNotFound(error) {
            names = []
        } catch {
            return nil
        }
        let formatter = Self.setAsideTimestampFormatter()
        var listing = SetAsideListing()
        for name in Set(names) {
            switch setAsideEntryLocked(named: name, near: url, formatter: formatter) {
            case let .file(file):
                listing.files.append(file)
            case let .indeterminate(kind):
                listing.indeterminate.append((name, kind))
            case .notSetAside:
                break
            }
        }
        return listing
    }

    private enum SetAsideEntry {
        case file(SetAsideFile)
        /// Exact set-aside name, but its metadata could not be read (other than "no such file").
        case indeterminate(SetAsideKind)
        case notSetAside
    }

    /// The set-aside file `name` next to `queueURL`, or nil unless the name has the exact quarantine pattern with a
    /// canonical timestamp, it is not the queue file, and the entry itself is a regular file and not a symbolic link.
    /// Checked when listing and again right before any removal or backup marking.
    private func validatedSetAsideFileLocked(named name: String, near queueURL: URL, formatter: DateFormatter) -> SetAsideFile? {
        guard case let .file(file) = setAsideEntryLocked(named: name, near: queueURL, formatter: formatter) else { return nil }
        return file
    }

    /// Classifies `name`: a validated set-aside file; `indeterminate` when the name is exact but its metadata read
    /// failed (other than a definite "no such file", which means it is gone) or did not report the file type;
    /// otherwise not a set-aside file.
    private func setAsideEntryLocked(named name: String, near queueURL: URL, formatter: DateFormatter) -> SetAsideEntry {
        guard name != queueURL.lastPathComponent else { return .notSetAside }
        let base = queueURL.deletingPathExtension().lastPathComponent
        let suffix = "." + (queueURL.pathExtension.isEmpty ? "json" : queueURL.pathExtension)
        for kind in SetAsideKind.allCases {
            guard let nameDate = Self.setAsideNameDate(
                name, prefix: "\(base).\(kind.rawValue)-", suffix: suffix, formatter: formatter
            ) else { continue }
            let fileURL = queueURL.deletingLastPathComponent().appendingPathComponent(name)
            let metadata: FileMetadata
            do {
                metadata = try readFileMetadata(fileURL)
            } catch where Self.isDefiniteFileNotFound(error) {
                return .notSetAside
            } catch {
                return .indeterminate(kind)
            }
            // A known symlink or known non-regular entry is not a set-aside file; an unreported (nil) type is
            // unknown, not "not a file", so it stays bound to the dialog and is never removed.
            if metadata.isSymbolicLink == true || metadata.isRegularFile == false { return .notSetAside }
            guard metadata.isRegularFile == true, metadata.isSymbolicLink == false else { return .indeterminate(kind) }
            return .file(SetAsideFile(
                url: fileURL,
                kind: kind,
                nameDate: nameDate,
                modificationDate: metadata.modificationDate,
                byteCount: metadata.byteCount
            ))
        }
        return .notSetAside
    }

    /// The name's UTC timestamp if `name` is `<prefix><yyyyMMdd'T'HHmmss'Z'>-<8 lowercase hex><suffix>` with exact
    /// ASCII digits, the literal `T` and `Z`, and a timestamp that formats back to exactly the same 16 characters
    /// (so `20300230T...`, `20300101T246000Z` or non-ASCII digits are rejected), else nil.
    private static func setAsideNameDate(_ name: String, prefix: String, suffix: String, formatter: DateFormatter) -> Date? {
        // Scalar-exact (not canonical-equivalence) prefix and suffix match.
        let scalars = Array(name.unicodeScalars)
        let prefixScalars = Array(prefix.unicodeScalars)
        let suffixScalars = Array(suffix.unicodeScalars)
        let prefixCount = prefixScalars.count
        let suffixCount = suffixScalars.count
        guard scalars.count == prefixCount + 16 + 1 + 8 + suffixCount,
              Array(scalars[0..<prefixCount]) == prefixScalars,
              Array(scalars[(scalars.count - suffixCount)...]) == suffixScalars else { return nil }
        let middle = Array(scalars[prefixCount..<(scalars.count - suffixCount)])
        func isDigit(_ scalar: Unicode.Scalar) -> Bool { scalar.value >= 0x30 && scalar.value <= 0x39 }
        func isLowerHex(_ scalar: Unicode.Scalar) -> Bool { isDigit(scalar) || (scalar.value >= 0x61 && scalar.value <= 0x66) }
        guard middle[0..<8].allSatisfy(isDigit), middle[8] == "T",
              middle[9..<15].allSatisfy(isDigit), middle[15] == "Z",
              middle[16] == "-", middle[17...].allSatisfy(isLowerHex) else { return nil }
        var timestamp = String.UnicodeScalarView()
        timestamp.append(contentsOf: middle[0..<16])
        let text = String(timestamp)
        guard let date = formatter.date(from: text), formatter.string(from: date) == text else { return nil }
        return date
    }

    private static func setAsideTimestampFormatter() -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "UTC")
        formatter.dateFormat = "yyyyMMdd'T'HHmmss'Z'"
        return formatter
    }

    /// True when `url` is still a validated set-aside sibling of the queue file (exact name pattern with a canonical
    /// timestamp, regular file, not a symlink) and is not the live queue file. Re-checked right before removal or
    /// backup marking.
    private func isStillSetAsideFileLocked(_ url: URL, near queueURL: URL?) -> Bool {
        guard let queueURL = queueURL ?? fileURL ?? configuredFileURL ?? (try? Self.defaultFileURL()) else { return false }
        let path = url.standardizedFileURL.path
        if queueURL.standardizedFileURL.path == path { return false }
        if let liveURL = fileURL ?? configuredFileURL, liveURL.standardizedFileURL.path == path { return false }
        guard url.deletingLastPathComponent().standardizedFileURL.path
                == queueURL.deletingLastPathComponent().standardizedFileURL.path,
              let file = validatedSetAsideFileLocked(
                named: url.lastPathComponent, near: queueURL, formatter: Self.setAsideTimestampFormatter()
              ) else { return false }
        return file.url.standardizedFileURL.path == path
    }

    /// Removes one set-aside file after re-validating it (never the live queue file, a symlink or a look-alike name).
    /// Returns false when it is no longer a set-aside file or the removal failed (the file stays).
    private func removeSetAsideFileLocked(_ url: URL, near queueURL: URL? = nil) -> Bool {
        guard isStillSetAsideFileLocked(url, near: queueURL) else { return false }
        do {
            try removeFile(url)
            return true
        } catch {
            return false
        }
    }

    /// Best-effort backup exclusion for one re-validated set-aside file.
    private func excludeSetAsideFileFromBackupLocked(_ url: URL, near queueURL: URL?) {
        guard isStillSetAsideFileLocked(url, near: queueURL) else { return }
        Self.excludeFromBackup(url)
    }

    /// Applies the set-aside retention bound right after `kept` was created next to `queueURL`: newest
    /// `setAsideCountLimit` per kind, then oldest-first removal until the total is <= `setAsideBytesLimit`. Never
    /// removes `kept` or the queue file; never reads or writes queued events. Removal failures are ignored. Also marks
    /// every remaining set-aside file excluded from backup (best effort).
    private func pruneSetAsideFilesLocked(keeping kept: URL, near queueURL: URL) {
        let keptPath = kept.standardizedFileURL.path
        let queuePath = queueURL.standardizedFileURL.path
        func isKept(_ file: SetAsideFile) -> Bool { file.url.standardizedFileURL.path == keptPath }
        // Newest first, with the file just created always first.
        let files = (setAsideFilesLocked(near: queueURL) ?? []).sorted { lhs, rhs in
            if isKept(lhs) != isKept(rhs) { return isKept(lhs) }
            if lhs.nameDate != rhs.nameDate { return lhs.nameDate > rhs.nameDate }
            let lhsModified = lhs.modificationDate ?? .distantPast
            let rhsModified = rhs.modificationDate ?? .distantPast
            if lhsModified != rhsModified { return lhsModified > rhsModified }
            return lhs.url.lastPathComponent > rhs.url.lastPathComponent
        }
        var survivors: [SetAsideFile] = []
        var keptPerKind: [SetAsideKind: Int] = [:]
        for file in files {
            if !isKept(file), file.url.standardizedFileURL.path != queuePath,
               keptPerKind[file.kind, default: 0] >= setAsideCountLimit,
               removeSetAsideFileLocked(file.url, near: queueURL) {
                continue
            }
            keptPerKind[file.kind, default: 0] += 1
            survivors.append(file)
        }
        var totalBytes = survivors.reduce(0) { total, file in
            let (sum, overflow) = total.addingReportingOverflow(file.byteCount)
            return overflow ? Int.max : sum
        }
        var remaining: [SetAsideFile] = []
        for file in survivors.reversed() {
            if totalBytes > setAsideBytesLimit, !isKept(file), file.url.standardizedFileURL.path != queuePath,
               removeSetAsideFileLocked(file.url, near: queueURL) {
                totalBytes -= file.byteCount
                continue
            }
            remaining.append(file)
        }
        for file in remaining { excludeSetAsideFileFromBackupLocked(file.url, near: queueURL) }
    }

    /// Best-effort backup exclusion for every existing validated set-aside sibling (P3: set-asides created by an
    /// earlier build or before a healthy relaunch would otherwise stay eligible for backup). Never touches the live
    /// queue file; never removes anything.
    private func excludeExistingSetAsideFilesFromBackupLocked(near queueURL: URL) {
        for file in setAsideFilesLocked(near: queueURL) ?? [] {
            excludeSetAsideFileFromBackupLocked(file.url, near: queueURL)
        }
    }

    /// Best effort; a failure is ignored. Only ever called for set-aside files, never the live queue file.
    private static func excludeFromBackup(_ url: URL) {
        #if canImport(Darwin)
        var url = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? url.setResourceValues(values)
        #endif
    }

    /// The server's `validEventWindow` age cap: it rejects (the whole batch) any event with
    /// occurredAt <= serverNow - 180 days.
    ///
    /// Release order: 180 days is the server's planned capture-age cap. Today's main server still rejects events
    /// older than 90 days (and then rejects the whole batch), so the server must accept events up to 180 days old
    /// before upload is enabled with this build.
    static let serverMaximumAge: TimeInterval = 180 * 24 * 60 * 60

    /// Safety margin for a phone clock that lags the server: the client stops uploading an event 1 day before the
    /// server would consider it too old, so a slow phone clock can't send an event the server rejects.
    static let clientClockMargin: TimeInterval = 24 * 60 * 60

    /// Effective client age cap (179 days) = `serverMaximumAge` - `clientClockMargin`.
    static let clientMaximumAge: TimeInterval = serverMaximumAge - clientClockMargin

    /// The server's future-skew cap (5 minutes); the client uses it unchanged.
    static let maximumFutureSkew: TimeInterval = 5 * 60

    /// Client upload window: an event may be reserved/uploaded iff
    /// now - `clientMaximumAge` < occurredAt <= now + `maximumFutureSkew` (179 days back, 5 minutes ahead), i.e. the
    /// server's window narrowed by `clientClockMargin` on the old side. This is the single definition used for
    /// reserving, counting and copy. Events outside it are HELD on the phone (never deleted).
    static func isInsideServerWindow(_ occurredAt: Date, now: Date) -> Bool {
        occurredAt > now.addingTimeInterval(-clientMaximumAge) &&
            occurredAt <= now.addingTimeInterval(maximumFutureSkew)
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
            // Seed the independent copy from a healthy queue (for example one written before the copy existed), so
            // the cumulative count survives if this queue file is later damaged. Only ever raised, never lowered.
            if decoded.recoveredCorruptionCount > defaults.integer(forKey: Self.recoveredCorruptionCountDefaultsKey) {
                defaults.set(decoded.recoveredCorruptionCount, forKey: Self.recoveredCorruptionCountDefaultsKey)
            }
        case let .unreadableByThisVersion(eventCount, digest):
            // Kept in place, byte-identical; only `setAsideUnreadableQueueFile` may move it.
            unreadableEventCount = eventCount
            unreadableFileDigest = digest
            throw ImprovementOutboxError.unreadableByThisVersion
        case let .damaged(previousRecoveredCount):
            // Round 6 Riley P2: not JSON or not outbox-shaped. Move it aside (never delete); a failed move throws and
            // the outbox stays unavailable without writing.
            // `.corrupt-` siblings present before this move (each is an earlier recovery).
            let corruptBefore = setAsideListingLocked(near: resolvedURL)?.count(of: .corrupt) ?? 0
            let setAsideURL = try quarantineFileLocked(at: resolvedURL, label: "corrupt")
            loadedState = PersistedState()
            // A non-JSON file salvages no counter, so count up from the cumulative counter (in memory, and the copy
            // in UserDefaults that survives a damaged queue file in a fresh process), the salvaged counter and the
            // earlier `.corrupt-` files. Never derived downward from the files that survive the retention bound.
            let recovered = max(
                Self.saturatingIncrement(cumulativeRecoveryCountLocked()),
                Self.saturatingIncrement(previousRecoveredCount),
                Self.saturatingIncrement(corruptBefore)
            )
            loadedState.recoveredCorruptionCount = recovered
            defaults.set(recovered, forKey: Self.recoveredCorruptionCountDefaultsKey)
            pruneSetAsideFilesLocked(keeping: setAsideURL, near: resolvedURL)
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
        excludeExistingSetAsideFilesFromBackupLocked(near: resolvedURL)
    }

    /// Moves `url` to a new sibling `<name>.<label>-<UTC yyyyMMdd'T'HHmmss'Z'>-<short uuid>.<ext>` with its bytes
    /// unchanged. Never overwrites (an existing destination is refused, and the mover must refuse too) and never
    /// deletes. Throws if the move fails; the file then stays where it was.
    private func quarantineFileLocked(at url: URL, label: String) throws -> URL {
        let timestamp = Self.setAsideTimestampFormatter().string(from: now())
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
        let representation = persistedRepresentationLocked()
        let data = try encoder.encode(representation.state)
        try persistEncodedLocked(data, representation: representation)
    }

    private func persistEncodedLocked(
        _ data: Data,
        representation: (state: PersistedState, liveStamps: [UUID: String], liveNoIdentityIDs: Set<UUID>)
    ) throws {
        guard storageAvailable, let fileURL else { return }
        let directoryURL = fileURL.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        try FileManager.default.setAttributes(
            [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
            ofItemAtPath: directoryURL.path
        )
        let temporaryURL = directoryURL.appendingPathComponent(".\(fileURL.lastPathComponent).\(UUID().uuidString).tmp")
        // Writing to a unique temp file and swapping via replaceItemAt/moveItem is already atomic.
        try data.write(to: temporaryURL, options: [.completeFileProtectionUntilFirstUserAuthentication])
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
