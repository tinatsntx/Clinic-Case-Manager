import Foundation

struct WebCDLSyncState: Codable, Equatable {
    var lastPullCursor: String?
    var lastSuccessfulSyncAt: Date?
    var lastSyncSummary: WebCDLSyncSummary?
    var perCaseServerSyncVersion: [String: Int]

    static let empty = WebCDLSyncState(
        lastPullCursor: nil,
        lastSuccessfulSyncAt: nil,
        lastSyncSummary: nil,
        perCaseServerSyncVersion: [:]
    )
}

final class WebCDLSyncStateStore {
    private let defaults: UserDefaults
    private let key: String

    init(
        defaults: UserDefaults = .standard,
        key: String = "WebCDLSyncState"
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
}
