import Foundation

struct WebCDLSyncState: Codable, Equatable {
    var lastPullCursor: String?
    var lastSuccessfulSyncAt: Date?
    var lastSyncSummary: WebCDLSyncSummary?
    var perCaseServerSyncVersion: [String: Int]
    var perCaseLastSyncedAt: [String: Date]

    static let empty = WebCDLSyncState(
        lastPullCursor: nil,
        lastSuccessfulSyncAt: nil,
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [:],
        perCaseLastSyncedAt: [:]
    )

    init(
        lastPullCursor: String?,
        lastSuccessfulSyncAt: Date?,
        lastSyncSummary: WebCDLSyncSummary?,
        perCaseServerSyncVersion: [String: Int],
        perCaseLastSyncedAt: [String: Date] = [:]
    ) {
        self.lastPullCursor = lastPullCursor
        self.lastSuccessfulSyncAt = lastSuccessfulSyncAt
        self.lastSyncSummary = lastSyncSummary
        self.perCaseServerSyncVersion = perCaseServerSyncVersion
        self.perCaseLastSyncedAt = perCaseLastSyncedAt
    }

    enum CodingKeys: String, CodingKey {
        case lastPullCursor
        case lastSuccessfulSyncAt
        case lastSyncSummary
        case perCaseServerSyncVersion
        case perCaseLastSyncedAt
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
        "WebCDLSyncState.\(keyComponent(backendIdentifier)).\(keyComponent(accountIdentifier))"
    }

    private static func keyComponent(_ value: String) -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_."))
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let parts = trimmed.unicodeScalars.map { scalar in
            allowed.contains(scalar) ? String(scalar) : "-"
        }
        let component = parts.joined().trimmingCharacters(in: CharacterSet(charactersIn: "-_."))
        return component.isEmpty ? "unknown" : component
    }
}
