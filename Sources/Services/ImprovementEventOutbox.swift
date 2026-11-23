import Foundation

enum ImprovementOutboxError: Error, Equatable {
    case invalidAcknowledgement
    case invalidBatch
    /// Turning collection off would delete queued events, but the caller did not confirm the exact current count.
    case queuedEventDeletionNotConfirmed(queuedEventCount: Int)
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
}

final class ImprovementEventOutbox {
    static let shared: ImprovementEventOutbox = {
        (try? ImprovementEventOutbox()) ?? ImprovementEventOutbox(inMemoryDisabled: ())
    }()

    static let maximumEventCount = 10_000
    static let maximumByteCount = 5 * 1024 * 1024
    static let retention: TimeInterval = 90 * 24 * 60 * 60

    private static let collectionEnabledDefaultsKey = "improvement.collection-enabled.v1"
    private let fileURL: URL?
    private let defaults: UserDefaults
    private let lock = NSLock()
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder
    private var state: PersistedState
    private let storageAvailable: Bool

    typealias DataReader = (URL) throws -> Data

    /// `readData` is injectable for tests. If the existing file cannot be read (for example data protection before
    /// first unlock, or an I/O error), init throws without deleting or rewriting it; `shared` then falls back to the
    /// in-memory disabled outbox, which records, uploads and deletes nothing.
    init(
        fileURL: URL? = nil,
        defaults: UserDefaults = .standard,
        readData: DataReader = { try Data(contentsOf: $0) }
    ) throws {
        self.defaults = defaults
        if let fileURL {
            self.fileURL = fileURL
        } else {
            self.fileURL = try Self.defaultFileURL()
        }
        self.storageAvailable = true
        self.encoder = Self.wireEncoder()
        self.decoder = Self.wireDecoder()
        let loaded = try Self.loadState(from: self.fileURL!, decoder: decoder, readData: readData)
        state = loaded.state
        state.recoveredCorruptionCount += loaded.didRecoverCorruption ? 1 : 0
        let didPrune = pruneExpiredEvents(now: Date())
        let didEnforceBounds = enforceBoundsLocked()
        if didPrune || didEnforceBounds || loaded.didRecoverCorruption {
            try persistLocked()
        }
    }

    private init(inMemoryDisabled _: Void) {
        fileURL = nil
        defaults = .standard
        storageAvailable = false
        encoder = Self.wireEncoder()
        decoder = Self.wireDecoder()
        state = PersistedState()
    }

    @discardableResult
    func record(_ event: ImprovementEventEnvelopeV1) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        guard storageAvailable, collectionEnabledLocked(), !state.events.contains(where: { $0.eventId == event.eventId }) else {
            return false
        }
        _ = pruneExpiredEvents(now: Date())
        state.events.append(event)
        _ = enforceBoundsLocked()
        do {
            try persistLocked()
            return true
        } catch {
            state.events.removeAll { $0.eventId == event.eventId }
            return false
        }
    }

    func dequeueBatch(limit: Int = 100) throws -> ImprovementEventBatchReservationV1? {
        lock.lock()
        defer { lock.unlock() }
        guard storageAvailable, collectionEnabledLocked() else { return nil }
        let didPrune = pruneExpiredEvents(now: Date())
        if let activeReservation = state.activeReservation {
            if didPrune { try persistLocked() }
            return activeReservation
        }
        let events = Array(state.events.prefix(max(1, min(limit, 100))))
        guard !events.isEmpty else {
            if didPrune { try persistLocked() }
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
            state.activeReservation = nil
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

    /// Turning collection on only sets the flag; queued state is not read, changed or rewritten.
    ///
    /// Turning collection off deletes unsent events (privacy contract: opting out removes unsent events), so it
    /// requires `confirmedDeletionOfQueuedEventCount` to equal the current queued count. When the queue is empty
    /// no confirmation is needed. A missing or stale confirmation throws
    /// `ImprovementOutboxError.queuedEventDeletionNotConfirmed` and changes nothing: collection stays on and
    /// every queued event and reservation is kept. The flag is flipped only after the purge is persisted, so a
    /// failed write can never leave collection off with the events still on disk.
    func setCollectionEnabled(_ enabled: Bool, confirmedDeletionOfQueuedEventCount confirmedCount: Int? = nil) throws {
        lock.lock()
        defer { lock.unlock() }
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
        state.events.removeAll()
        state.activeReservation = nil
        state.acknowledgedReservationIDs.removeAll()
        if storageAvailable {
            do {
                try persistLocked()
            } catch {
                state = previousState
                throw error
            }
        }
        defaults.set(false, forKey: Self.collectionEnabledDefaultsKey)
    }

    func status() -> ImprovementOutboxStatus {
        lock.lock()
        defer { lock.unlock() }
        return ImprovementOutboxStatus(
            collectionEnabled: storageAvailable && collectionEnabledLocked(),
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
            rollbackStatus: "No local configuration deployment"
        )
    }

    private func collectionEnabledLocked() -> Bool {
        guard defaults.object(forKey: Self.collectionEnabledDefaultsKey) != nil else { return true }
        return defaults.bool(forKey: Self.collectionEnabledDefaultsKey)
    }

    @discardableResult
    private func pruneExpiredEvents(now: Date) -> Bool {
        let expiredIDs = Set(state.events.filter { Self.isExpired($0.occurredAt, now: now) }.map(\.eventId))
        guard !expiredIDs.isEmpty else { return false }
        state.events.removeAll { expiredIDs.contains($0.eventId) }
        replaceActiveReservation(afterRemoving: expiredIDs)
        return true
    }

    static func isExpired(_ occurredAt: Date, now: Date) -> Bool {
        occurredAt <= now.addingTimeInterval(-retention)
    }

    @discardableResult
    private func enforceBoundsLocked() -> Bool {
        var didDrop = false
        while state.events.count > Self.maximumEventCount || encodedByteCountLocked() > Self.maximumByteCount {
            guard let removed = state.events.first else { break }
            state.events.removeFirst()
            state.droppedEventCount += 1
            didDrop = true
            replaceActiveReservation(afterRemoving: [removed.eventId])
        }
        return didDrop
    }

    private func replaceActiveReservation(afterRemoving removedIDs: Set<UUID>) {
        guard let reservation = state.activeReservation else { return }
        let remaining = reservation.batch.events.filter { !removedIDs.contains($0.eventId) }
        guard !remaining.isEmpty, let batch = try? ImprovementEventBatchV1(events: remaining) else {
            state.activeReservation = nil
            return
        }
        state.activeReservation = ImprovementEventBatchReservationV1(reservationId: reservation.reservationId, batch: batch)
    }

    private func encodedByteCountLocked() -> Int {
        (try? encoder.encode(state).count) ?? 0
    }

    private func persistLocked() throws {
        guard let fileURL else { return }
        let directoryURL = fileURL.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        try FileManager.default.setAttributes(
            [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
            ofItemAtPath: directoryURL.path
        )
        let data = try encoder.encode(state)
        let temporaryURL = directoryURL.appendingPathComponent(".\(fileURL.lastPathComponent).\(UUID().uuidString).tmp")
        try data.write(to: temporaryURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        if FileManager.default.fileExists(atPath: fileURL.path) {
            _ = try FileManager.default.replaceItemAt(fileURL, withItemAt: temporaryURL)
        } else {
            try FileManager.default.moveItem(at: temporaryURL, to: fileURL)
        }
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
    ) throws -> (state: PersistedState, didRecoverCorruption: Bool) {
        // Read directly instead of asking `fileExists(atPath:)`, which also answers false when existence cannot be
        // determined (for example an inaccessible parent directory). Only a definite "no such file" starts an empty
        // queue; any other read failure is not corruption: propagate it and leave the file exactly as it is.
        let data: Data
        do {
            data = try readData(fileURL)
        } catch where isDefiniteFileNotFound(error) {
            return (PersistedState(), false)
        }
        do {
            return (try decoder.decode(PersistedState.self, from: data), false)
        } catch {
            // Only bytes that were read successfully but do not decode take the existing recovery path.
            try? FileManager.default.removeItem(at: fileURL)
            return (PersistedState(), true)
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

    private struct PersistedState: Codable {
        var events: [ImprovementEventEnvelopeV1] = []
        var activeReservation: ImprovementEventBatchReservationV1?
        var acknowledgedReservationIDs: [UUID] = []
        var droppedEventCount = 0
        var recoveredCorruptionCount = 0
    }
}
