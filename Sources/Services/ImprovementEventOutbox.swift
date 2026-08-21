import Foundation

enum ImprovementOutboxError: Error, Equatable {
    case invalidAcknowledgement
    case invalidBatch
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

    init(fileURL: URL? = nil, defaults: UserDefaults = .standard) throws {
        self.defaults = defaults
        if let fileURL {
            self.fileURL = fileURL
        } else {
            self.fileURL = try Self.defaultFileURL()
        }
        self.storageAvailable = true
        self.encoder = Self.wireEncoder()
        self.decoder = Self.wireDecoder()
        let loaded = try Self.loadState(from: self.fileURL!, decoder: decoder)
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

    func setCollectionEnabled(_ enabled: Bool) throws {
        lock.lock()
        defer { lock.unlock() }
        defaults.set(enabled, forKey: Self.collectionEnabledDefaultsKey)
        if !enabled {
            state.events.removeAll()
            state.activeReservation = nil
            state.acknowledgedReservationIDs.removeAll()
        }
        guard storageAvailable else { return }
        try persistLocked()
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

    private static func loadState(from fileURL: URL, decoder: JSONDecoder) throws -> (state: PersistedState, didRecoverCorruption: Bool) {
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return (PersistedState(), false) }
        do {
            return (try decoder.decode(PersistedState.self, from: Data(contentsOf: fileURL)), false)
        } catch {
            try? FileManager.default.removeItem(at: fileURL)
            return (PersistedState(), true)
        }
    }

    private struct PersistedState: Codable {
        var events: [ImprovementEventEnvelopeV1] = []
        var activeReservation: ImprovementEventBatchReservationV1?
        var acknowledgedReservationIDs: [UUID] = []
        var droppedEventCount = 0
        var recoveredCorruptionCount = 0
    }
}
