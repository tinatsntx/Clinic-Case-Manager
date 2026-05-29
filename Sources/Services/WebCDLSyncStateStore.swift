import Foundation

struct WebCDLSyncState: Codable, Equatable {
    var lastPullCursor: String?
    var lastSuccessfulSyncAt: Date?
    var lastSyncSummary: WebCDLSyncSummary?
    var perCaseServerSyncVersion: [String: Int]
    var perCaseLastSyncedAt: [String: Date]
    var perCaseProjectionFingerprint: [String: String]

    static let empty = WebCDLSyncState(
        lastPullCursor: nil,
        lastSuccessfulSyncAt: nil,
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [:],
        perCaseLastSyncedAt: [:],
        perCaseProjectionFingerprint: [:]
    )

    init(
        lastPullCursor: String?,
        lastSuccessfulSyncAt: Date?,
        lastSyncSummary: WebCDLSyncSummary?,
        perCaseServerSyncVersion: [String: Int],
        perCaseLastSyncedAt: [String: Date] = [:],
        perCaseProjectionFingerprint: [String: String] = [:]
    ) {
        self.lastPullCursor = lastPullCursor
        self.lastSuccessfulSyncAt = lastSuccessfulSyncAt
        self.lastSyncSummary = lastSyncSummary
        self.perCaseServerSyncVersion = perCaseServerSyncVersion
        self.perCaseLastSyncedAt = perCaseLastSyncedAt
        self.perCaseProjectionFingerprint = perCaseProjectionFingerprint
    }

    enum CodingKeys: String, CodingKey {
        case lastPullCursor
        case lastSuccessfulSyncAt
        case lastSyncSummary
        case perCaseServerSyncVersion
        case perCaseLastSyncedAt
        case perCaseProjectionFingerprint
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        lastPullCursor = try container.decodeIfPresent(String.self, forKey: .lastPullCursor)
        lastSuccessfulSyncAt = try container.decodeIfPresent(Date.self, forKey: .lastSuccessfulSyncAt)
        lastSyncSummary = try container.decodeIfPresent(WebCDLSyncSummary.self, forKey: .lastSyncSummary)
        perCaseServerSyncVersion = try container.decodeIfPresent(
            [String: Int].self,
            forKey: .perCaseServerSyncVersion
        ) ?? [:]
        perCaseLastSyncedAt = try container.decodeIfPresent(
            [String: Date].self,
            forKey: .perCaseLastSyncedAt
        ) ?? [:]
        perCaseProjectionFingerprint = try container.decodeIfPresent(
            [String: String].self,
            forKey: .perCaseProjectionFingerprint
        ) ?? [:]
    }
}

final class WebCDLSyncStateStore {
    private let defaults: UserDefaults
    private let key: String

    init(
        defaults: UserDefaults = .standard,
        backendIdentifier: String,
        accountIdentifier: String
    ) {
        self.defaults = defaults
        self.key = Self.storageKey(
            backendIdentifier: backendIdentifier,
            accountIdentifier: accountIdentifier
        )
    }

    init(
        defaults: UserDefaults = .standard,
        key: String
    ) {
        self.defaults = defaults
        self.key = key
    }

    func load() -> WebCDLSyncState {
        guard let data = defaults.data(forKey: key),
              let state = try? WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncState.self, from: data) else {
            return .empty
        }
        return state
    }

    func save(_ state: WebCDLSyncState) throws {
        let data = try WebCDLSyncCoding.makeEncoder().encode(state)
        defaults.set(data, forKey: key)
    }

    func clear() {
        defaults.removeObject(forKey: key)
    }

    static func storageKey(backendIdentifier: String, accountIdentifier: String) -> String {
        "WebCDLSyncState.v1.\(hexComponent(backendIdentifier)).\(hexComponent(accountIdentifier))"
    }

    private static func hexComponent(_ value: String) -> String {
        let bytes = Array(value.trimmingCharacters(in: .whitespacesAndNewlines).utf8)
        guard !bytes.isEmpty else { return "00" }
        return bytes.map { byte in
            String(format: "%02x", byte)
        }.joined()
    }
}

enum WebCDLSyncProjection {
    static func fingerprint(for record: WebCDLCaseSyncEnvelope.Record) -> String {
        let data = (try? WebCDLSyncCoding.makeEncoder().encode(record)) ?? Data()
        var hash: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in data {
            hash ^= UInt64(byte)
            hash &*= 0x0000_0100_0000_01b3
        }
        return String(format: "%016llx", hash)
    }
}
