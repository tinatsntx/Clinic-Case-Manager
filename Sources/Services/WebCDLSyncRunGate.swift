import Foundation

enum WebCDLSyncRunGateError: Error, Equatable {
    case syncAlreadyRunning

    var userMessage: String {
        "Web sync is already running. Wait for the current sync to finish."
    }
}

final class WebCDLSyncRunGate {
    static let shared = WebCDLSyncRunGate()

    private var isRunning = false

    @MainActor
    func run<Value>(
        _ operation: () async throws -> Value
    ) async throws -> Value {
        guard !isRunning else {
            throw WebCDLSyncRunGateError.syncAlreadyRunning
        }
        isRunning = true
        defer { isRunning = false }
        return try await operation()
    }
}
