import Foundation

enum ImportTelemetryService {
    private static let prefix = "telemetry."

    static let parserMissingFields = "import_parser_missing_fields"
    static let aiFallbackInvoked = "import_ai_fallback_invoked"
    static let aiFieldsApplied = "import_ai_fields_applied"
    static let aiFailed = "import_ai_failed"

    static func increment(_ metric: String, by count: Int = 1, workflowRunId: UUID = UUID()) {
        guard count > 0 else { return }
        let key = prefix + metric
        let current = UserDefaults.standard.integer(forKey: key)
        UserDefaults.standard.set(current + count, forKey: key)

        if let event = ImprovementEventEnvelopeV1.importEvent(for: metric, count: count, workflowRunId: workflowRunId) {
            _ = ImprovementEventOutbox.shared.record(event)
        }
    }

    static func value(for metric: String) -> Int {
        UserDefaults.standard.integer(forKey: prefix + metric)
    }
}
