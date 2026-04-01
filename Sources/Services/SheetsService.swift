import Foundation
import os
import Network

private enum SheetsPostError: LocalizedError {
    case httpStatus(Int)

    var errorDescription: String? {
        switch self {
        case let .httpStatus(code):
            return "Webhook returned HTTP \(code)."
        }
    }
}

final class SheetsService: ObservableObject {
    static let shared = SheetsService()

    private static let endpointURLKey = "SheetsEndpointURL"
    private static let autoPostKey = "SheetsAutoPost"
    private static let requestTimeout: TimeInterval = 15
    private static let maxPostAttempts = 3

    @Published var endpointURL: String
    @Published var autoPost: Bool

    private let session: URLSession
    private let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "SheetsService")

    private init() {
        endpointURL = UserDefaults.standard.string(forKey: SheetsService.endpointURLKey) ?? ""
        autoPost = UserDefaults.standard.bool(forKey: SheetsService.autoPostKey)

        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = Self.requestTimeout
        config.timeoutIntervalForResource = Self.requestTimeout * 2
        config.waitsForConnectivity = true
        session = URLSession(configuration: config)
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
        Task(priority: .utility) {
            do {
                try await post(row: row)
            } catch {
                logger.error("Sheets auto-post failed: \(error.localizedDescription, privacy: .public)")
            }
        }
    }

    func post(row: CDLCaseLog) async throws {
        guard let url = validatedEndpointURL() else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = Self.requestTimeout
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")

        let payload: [String: Any] = [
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
            "notes": row.notes ?? "",
            "attachments": row.attachments ?? [],
            "handoff_proof_attachments": row.handoffProofAttachments ?? []
        ]

        req.httpBody = try JSONSerialization.data(withJSONObject: payload, options: [])
        try await executePost(request: req, attemptsRemaining: Self.maxPostAttempts)
    }

    private func validatedEndpointURL() -> URL? {
        let trimmed = endpointURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        guard let url = URL(string: trimmed) else { return nil }

        let allowedSchemes = Set(["https"])
        guard let scheme = url.scheme?.lowercased(), allowedSchemes.contains(scheme) else { return nil }
        guard let host = url.host, !host.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }

        if isInternalOrLocalHost(host) { return nil }

        return url
    }



    private func resolveHostToIPs(_ host: String) -> [String] {
        var hints = addrinfo()
        hints.ai_family = AF_UNSPEC
        hints.ai_socktype = SOCK_STREAM

        var info: UnsafeMutablePointer<addrinfo>?
        defer { if let info = info { freeaddrinfo(info) } }

        let status = getaddrinfo(host, nil, &hints, &info)
        guard status == 0 else { return [] }

        var ips: [String] = []
        var ptr = info
        while let current = ptr {
            var hostname = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            if getnameinfo(current.pointee.ai_addr, current.pointee.ai_addrlen, &hostname, socklen_t(hostname.count), nil, 0, NI_NUMERICHOST) == 0 {
                ips.append(String(cString: hostname))
            }
            ptr = current.pointee.ai_next
        }
        return ips
    }


    private func isInternalOrLocalHost(_ host: String) -> Bool {
        let normalized = host.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if normalized == "localhost" || normalized.hasSuffix(".local") || normalized.hasSuffix(".internal") {
            return true
        }

        let ips = resolveHostToIPs(normalized)
        if ips.isEmpty {
            return checkIPString(normalized)
        }

        for ip in ips {
            if checkIPString(ip) {
                return true
            }
        }
        return false
    }

    private func checkIPString(_ ipStr: String) -> Bool {
        if let ipv4 = IPv4Address(ipStr) {
            let octets = ipv4.rawValue
            if octets[0] == 127 ||
               octets[0] == 10 ||
               (octets[0] == 172 && octets[1] >= 16 && octets[1] <= 31) ||
               (octets[0] == 192 && octets[1] == 168) ||
               (octets[0] == 169 && octets[1] == 254) ||
               octets[0] == 0 {
                return true
            }
        }

        if let ipv6 = IPv6Address(ipStr) {
            if ipv6.isLoopback || ipv6.isLinkLocal || ipv6.isIPv4Mapped || ipv6 == IPv6Address.any {
                return true
            }

            let bytes = ipv6.rawValue
            if bytes[0] & 0xfe == 0xfc || bytes[0] == 0xfe && (bytes[1] & 0xc0) == 0x80 {
                return true
            }
        }
        return false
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
