import Foundation
import SwiftData
import os

private enum SheetsPostError: LocalizedError {
    case httpStatus(Int)

    var errorDescription: String? {
        switch self {
        case let .httpStatus(code):
            return "Webhook returned HTTP \(code)."
        }
    }
}

final class SheetsService: NSObject, ObservableObject, URLSessionTaskDelegate {
    static let shared = SheetsService()

    private static let endpointURLKey = "SheetsEndpointURL"
    private static let autoPostKey = "SheetsAutoPost"
    private static let requestTimeout: TimeInterval = 15
    private static let maxPostAttempts = 3

    @Published var endpointURL: String
    @Published var autoPost: Bool

    private var session: URLSession!
    private let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "SheetsService")

    private override init() {
        endpointURL = UserDefaults.standard.string(forKey: SheetsService.endpointURLKey) ?? ""
        autoPost = UserDefaults.standard.bool(forKey: SheetsService.autoPostKey)
        super.init()

        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = Self.requestTimeout
        config.timeoutIntervalForResource = Self.requestTimeout * 2
        config.waitsForConnectivity = true
        session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }

    func saveSettings() {
        endpointURL = endpointURL.trimmingCharacters(in: .whitespacesAndNewlines)
        UserDefaults.standard.set(endpointURL, forKey: Self.endpointURLKey)
        UserDefaults.standard.set(autoPost, forKey: Self.autoPostKey)
    }

    func autoPostIfEnabled(row: CDLCaseLog) {
        guard autoPost else { return }
        guard !row.isQueuedForWalkover else { return }
        guard !row.needsReview else { return }
        guard CDLCaseQualityService.issues(for: row).isEmpty else { return }
        do {
            guard let request = try makeRequest(row: row) else { return }
            Task(priority: .utility) {
                do {
                    try await executePost(request: request, attemptsRemaining: Self.maxPostAttempts)
                } catch {
                    logger.error("Sheets auto-post failed: \(error.localizedDescription, privacy: .public)")
                }
            }
        } catch {
            logger.error("Sheets auto-post failed: \(error.localizedDescription, privacy: .public)")
        }
    }

    func autoPostLabIfEnabled(row: LabWorkLog, exportEnabled: Bool) {
        guard autoPost else { return }
        guard exportEnabled else { return }
        Task(priority: .utility) {
            do {
                try await postLab(row: row)
            } catch {
                logger.error("Lab webhook auto-post failed: \(error.localizedDescription, privacy: .public)")
            }
        }
    }

    @MainActor
    func post(row: CDLCaseLog) async throws {
        guard let request = try makeRequest(row: row) else { return }
        try await executePost(request: request, attemptsRemaining: Self.maxPostAttempts)
    }

    private func makeRequest(row: CDLCaseLog) throws -> URLRequest? {
        guard let url = validatedEndpointURL() else { return nil }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = Self.requestTimeout
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")

        req.httpBody = try Self.cdlPayload(row: row)
        return req
    }

    static func cdlPayload(row: CDLCaseLog) throws -> Data {
        let payload: [String: Any] = [
            "source": WorkSource.cdl.rawValue,
            "direction": row.direction.lowercased() == "outgoing" ? "outgoing" : "incoming",
            "doctor": row.provider,
            "doc_case_id": row.docCaseId ?? "",
            "patient_id": row.patientId,
            "case_type": row.caseType,
            "priority": row.priority,
            "due_date": row.requestedReturnDate.map { CDLCaseLog.isoDayFormatter.string(from: $0) } ?? "",
            "delivery_mode": row.deliveryMode ?? (row.digitalCase == true ? "digital" : "walk-over"),
            "handoff_batch_code": row.handoffBatchCode ?? "",
            "handoff_delivered_at": row.handoffDeliveredAt.map { ISO8601DateFormatter().string(from: $0) } ?? "",
            "handoff_delivered_to": row.handoffDeliveredTo ?? "",
            "handoff_box_count": row.handoffBoxCount ?? 0,
            "handoff_note": row.handoffNote ?? "",
            "notes": CDLDocumentIdentifierService.legacyNotes(row.notes, doctorNumber: row.doctorNumber) ?? "",
            "attachments": row.attachments ?? [],
            "handoff_proof_attachments": row.handoffProofAttachments ?? []
        ]

        return try JSONSerialization.data(withJSONObject: payload, options: [])
    }

    func postLab(row: LabWorkLog) async throws {
        guard let url = validatedEndpointURL() else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = Self.requestTimeout
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")

        let payload: [String: Any] = [
            "source": WorkSource.inHouseLab.rawValue,
            "doctor": row.doctorName,
            "patient_display_key": row.patientDisplayKey,
            "task_type_keys": row.taskTypeKeys,
            "task_labels": row.taskLabels,
            "primary_task_type_key": row.primaryTaskTypeKey ?? "",
            "work_unit_count": row.resolvedWorkUnitCount,
            "work_unit_label": row.resolvedWorkUnitLabel,
            "work_unit_summary": row.workUnitSummary,
            "batch_work_count": row.resolvedBatchWorkCount,
            "completed_task_steps": row.taskStepTimings.map(\.taskKey),
            "active_task_step": row.activeTaskStepKeyForTiming ?? "",
            "status": row.statusKey,
            "received_at": ISO8601DateFormatter().string(from: row.receivedAt),
            "due_at": row.dueAt.map { ISO8601DateFormatter().string(from: $0) } ?? "",
            "completed_at": row.completedAt.map { ISO8601DateFormatter().string(from: $0) } ?? "",
            "bench_duration_minutes": row.benchDurationMinutes ?? 0,
            "minutes_per_work_unit": row.minutesPerWorkUnit ?? 0,
            "linked_cdl_case_number": row.linkedCDLCaseNumber ?? "",
            "instruction_note": row.instructionNote ?? "",
            "created_by_tech": row.createdByTech ?? ""
        ]

        req.httpBody = try JSONSerialization.data(withJSONObject: payload, options: [])
        try await executePost(request: req, attemptsRemaining: Self.maxPostAttempts)
    }

    private func validatedEndpointURL() -> URL? {
        let trimmed = endpointURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        return OutboundURLValidator.validatedURL(from: trimmed, policy: .productionHTTPS)
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        guard let url = request.url,
              OutboundURLValidator.isAllowedRedirect(url, policy: .productionHTTPS) else {
            completionHandler(nil)
            return
        }
        completionHandler(request)
    }

    private func executePost(request: URLRequest, attemptsRemaining: Int) async throws {
        do {
            let (_, resp) = try await session.data(for: request)
            let statusCode = (resp as? HTTPURLResponse)?.statusCode ?? 200
            guard statusCode < 300 else {
                if shouldRetry(statusCode: statusCode), attemptsRemaining > 1 {
                    try await sleepBeforeRetry(attemptsRemaining: attemptsRemaining)
                    try await executePost(request: request, attemptsRemaining: attemptsRemaining - 1)
                    return
                }
                throw SheetsPostError.httpStatus(statusCode)
            }
        } catch {
            if attemptsRemaining > 1, shouldRetry(error: error) {
                try await sleepBeforeRetry(attemptsRemaining: attemptsRemaining)
                try await executePost(request: request, attemptsRemaining: attemptsRemaining - 1)
                return
            }
            throw error
        }
    }

    private func shouldRetry(statusCode: Int) -> Bool {
        [408, 429, 500, 502, 503, 504].contains(statusCode)
    }

    private func shouldRetry(error: Error) -> Bool {
        guard let urlError = error as? URLError else { return false }
        switch urlError.code {
        case .timedOut, .notConnectedToInternet, .networkConnectionLost, .cannotConnectToHost, .cannotFindHost, .dnsLookupFailed:
            return true
        default:
            return false
        }
    }

    private func sleepBeforeRetry(attemptsRemaining: Int) async throws {
        let attemptIndex = max(0, Self.maxPostAttempts - attemptsRemaining)
        let delaySeconds = min(2.0, 0.6 * pow(2.0, Double(attemptIndex)))
        let delayNanoseconds = UInt64(delaySeconds * 1_000_000_000)
        try await Task.sleep(nanoseconds: delayNanoseconds)
    }
}
