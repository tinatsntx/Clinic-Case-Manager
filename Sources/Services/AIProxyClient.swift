import Combine
import Foundation
import UIKit
import Network

enum AIProxyClientError: LocalizedError {
    case disabled
    case missingEndpoint
    case invalidEndpoint
    case invalidImage
    case badStatus(Int)
    case badStatusWithMessage(Int, String)
    case requestTimedOut
    case networkUnavailable
    case insecureTransportBlocked
    case secureConnectionFailed
    case invalidResponse

    var errorDescription: String? {
        switch self {
        case .disabled:
            return "AI fallback is disabled."
        case .missingEndpoint:
            return "AI proxy endpoint is not configured."
        case .invalidEndpoint:
            return "AI proxy endpoint URL is invalid."
        case .invalidImage:
            return "Unable to prepare image for AI extraction."
        case let .badStatus(status):
            return "AI proxy returned HTTP \(status)."
        case let .badStatusWithMessage(status, message):
            return "AI proxy returned HTTP \(status): \(message)"
        case .requestTimedOut:
            return "AI request timed out."
        case .networkUnavailable:
            return "Network unavailable for AI request."
        case .insecureTransportBlocked:
            return "iOS blocked insecure HTTP endpoint. Use HTTPS."
        case .secureConnectionFailed:
            return "Secure connection to AI proxy failed."
        case .invalidResponse:
            return "AI proxy returned an invalid response."
        }
    }
}

private struct AIProxyRequestPayload: Encodable {
    var ocrText: String
    var imageBase64: String
    var draftFields: AIExtractionDraftFields
    var requiredFields: [String]
    var redactionMode: String
    var retention: String
    var responseFormat: String

    enum CodingKeys: String, CodingKey {
        case ocrText = "ocr_text"
        case imageBase64 = "image_base64"
        case draftFields = "draft_fields"
        case requiredFields = "required_fields"
        case redactionMode = "redaction_mode"
        case retention
        case responseFormat = "response_format"
    }
}

private struct AIProxyResponsePayload: Decodable {
    var patientID: String?
    var doctor: String?
    var product: String?
    var caseType: String?
    var tooth: String?
    var shade: String?
    var confidenceByField: [String: Double]?
    var sourceByField: [String: String]?

    enum CodingKeys: String, CodingKey {
        case patientID = "patient_id"
        case doctor
        case product
        case caseType = "case_type"
        case tooth
        case shade
        case confidenceByField = "confidence_by_field"
        case sourceByField = "source_by_field"
    }
}

private struct AIProxyErrorPayload: Decodable {
    var error: String?
}

final class AIProxyClient: ObservableObject, AIExtractionService {
    static let shared = AIProxyClient()

    private static let endpointURLKey = "AIImportProxyEndpointURL"
    private static let fallbackEnabledKey = "AIImportFallbackEnabled"
    private static let extractionEndpointPath = "/v1/cdl/extract-fields"
    private static let timeoutSeconds: TimeInterval = 35
    private static let maxAttempts = 3

    @Published var endpointURL: String
    @Published var fallbackEnabled: Bool

    private let session: URLSession

    private init() {
        endpointURL = UserDefaults.standard.string(forKey: Self.endpointURLKey) ?? ""
        fallbackEnabled = UserDefaults.standard.object(forKey: Self.fallbackEnabledKey) as? Bool ?? true

        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = Self.timeoutSeconds
        configuration.timeoutIntervalForResource = Self.timeoutSeconds * 2
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.waitsForConnectivity = true
        session = URLSession(configuration: configuration)
    }

    func saveSettings() {
        endpointURL = normalizedEndpointString(from: endpointURL)
        UserDefaults.standard.set(endpointURL, forKey: Self.endpointURLKey)
        UserDefaults.standard.set(fallbackEnabled, forKey: Self.fallbackEnabledKey)
    }

    func endpointValidationMessage() -> String? {
        let trimmed = normalizedEndpointString(from: endpointURL)
        guard !trimmed.isEmpty else { return nil }

        guard let url = URL(string: trimmed, encodingInvalidCharacters: false),
              let scheme = url.scheme?.lowercased(),
              ["http", "https"].contains(scheme),
              let host = url.host,
              !host.isEmpty else {
            return "Enter a valid proxy URL using http or https."
        }

        if scheme == "http" {
            if !isLocalHost(host) {
                return "Use https for AI proxy URLs on device builds. Non-local http is blocked by iOS."
            }
        } else if scheme == "https" {
            if isLocalHost(host) || isPrivateIP(host) {
                return "Local or private IP addresses are not allowed for https proxy endpoints."
            }
        }
        return nil
    }

    func testConnectivity() async throws -> Int {
        let trimmedEndpoint = endpointURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedEndpoint.isEmpty else { throw AIProxyClientError.missingEndpoint }
        guard let url = validatedEndpointURL() else { throw AIProxyClientError.invalidEndpoint }

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = min(Self.timeoutSeconds, 15)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data("{}".utf8)

        do {
            let (_, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw AIProxyClientError.invalidResponse
            }
            return http.statusCode
        } catch {
            if let urlError = error as? URLError {
                throw mappedTransportError(from: urlError)
            }
            throw error
        }
    }

    func extractFields(
        ocrText: String,
        image: UIImage,
        draftFields: AIExtractionDraftFields,
        requiredFields: [AIExtractionField]
    ) async throws -> AIExtractionResult {
        guard fallbackEnabled else { throw AIProxyClientError.disabled }
        let trimmedEndpoint = endpointURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedEndpoint.isEmpty else { throw AIProxyClientError.missingEndpoint }
        guard let url = validatedEndpointURL() else { throw AIProxyClientError.invalidEndpoint }
        guard let imageData = image.jpegData(compressionQuality: 0.72) else { throw AIProxyClientError.invalidImage }

        let payload = AIProxyRequestPayload(
            ocrText: ocrText,
            imageBase64: imageData.base64EncodedString(),
            draftFields: draftFields,
            requiredFields: requiredFields.map(\.rawValue),
            redactionMode: "minimize",
            retention: "none",
            responseFormat: "strict_json"
        )

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = Self.timeoutSeconds
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.setValue("none", forHTTPHeaderField: "X-Data-Retention")
        request.httpBody = try JSONEncoder().encode(payload)

        let response = try await execute(request: request, attemptsRemaining: Self.maxAttempts)
        return mappedResult(from: response)
    }

    private func validatedEndpointURL() -> URL? {
        let trimmed = normalizedEndpointString(from: endpointURL)
        guard !trimmed.isEmpty else { return nil }
        guard let url = URL(string: trimmed, encodingInvalidCharacters: false),
              let scheme = url.scheme?.lowercased(),
              ["http", "https"].contains(scheme),
              let host = url.host,
              !host.isEmpty else { return nil }
        if scheme == "http" {
            if !isLocalHost(host) { return nil }
        } else if scheme == "https" {
            if isLocalHost(host) || isPrivateIP(host) { return nil }
        }
        return url
    }

    private func normalizedEndpointString(from rawValue: String) -> String {
        let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }

        guard var components = URLComponents(string: trimmed) else {
            return trimmed
        }

        let path = components.path.trimmingCharacters(in: .whitespacesAndNewlines)
        if path.isEmpty || path == "/" {
            components.path = Self.extractionEndpointPath
        }

        return components.string ?? trimmed
    }

    private func isLocalHost(_ host: String) -> Bool {
        let cleanHost = host.lowercased()
        return cleanHost == "localhost" || cleanHost == "127.0.0.1" || cleanHost == "::1" || cleanHost == "[::1]"
    }

    private func isPrivateIP(_ host: String) -> Bool {
        let cleanHost = host.replacingOccurrences(of: "[", with: "").replacingOccurrences(of: "]", with: "")

        if let ipv4 = IPv4Address(cleanHost) {
            let bytes = ipv4.rawValue
            let first = bytes[0]
            let second = bytes[1]
            if first == 10 { return true }
            if first == 172 && (16...31).contains(second) { return true }
            if first == 192 && second == 168 { return true }
            if first == 169 && second == 254 { return true }
            if first == 127 { return true }
            if first == 0 { return true }
        }

        if let ipv6 = IPv6Address(cleanHost) {
            if ipv6.isLoopback || ipv6.isLinkLocal || ipv6.isUniqueLocal {
                return true
            }
            if ipv6.rawValue[0] == 0 { return true } // unspecified or similar
        }

        return false
    }

    private func execute(request: URLRequest, attemptsRemaining: Int) async throws -> AIProxyResponsePayload {
        do {
            let (data, response) = try await session.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 200
            guard status < 300 else {
                if shouldRetry(statusCode: status), attemptsRemaining > 1 {
                    try await pauseBeforeRetry()
                    return try await execute(request: request, attemptsRemaining: attemptsRemaining - 1)
                }
                if let message = parsedProxyErrorMessage(from: data) {
                    throw AIProxyClientError.badStatusWithMessage(status, message)
                }
                throw AIProxyClientError.badStatus(status)
            }
            do {
                return try JSONDecoder().decode(AIProxyResponsePayload.self, from: data)
            } catch {
                throw AIProxyClientError.invalidResponse
            }
        } catch {
            if attemptsRemaining > 1, shouldRetry(error: error) {
                try await pauseBeforeRetry()
                return try await execute(request: request, attemptsRemaining: attemptsRemaining - 1)
            }
            if let urlError = error as? URLError {
                throw mappedTransportError(from: urlError)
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

    private func pauseBeforeRetry() async throws {
        try await Task.sleep(nanoseconds: 500_000_000)
    }

    private func mappedTransportError(from error: URLError) -> AIProxyClientError {
        switch error.code {
        case .timedOut:
            return .requestTimedOut
        case .appTransportSecurityRequiresSecureConnection:
            return .insecureTransportBlocked
        case .secureConnectionFailed, .serverCertificateHasBadDate, .serverCertificateUntrusted, .serverCertificateHasUnknownRoot, .serverCertificateNotYetValid, .clientCertificateRejected, .clientCertificateRequired:
            return .secureConnectionFailed
        case .notConnectedToInternet, .networkConnectionLost, .cannotConnectToHost, .cannotFindHost, .dnsLookupFailed:
            return .networkUnavailable
        default:
            return .networkUnavailable
        }
    }

    private func parsedProxyErrorMessage(from data: Data) -> String? {
        guard let payload = try? JSONDecoder().decode(AIProxyErrorPayload.self, from: data) else {
            return nil
        }
        let message = (payload.error ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return message.isEmpty ? nil : message
    }

    private func mappedResult(from payload: AIProxyResponsePayload) -> AIExtractionResult {
        var values: [AIExtractionField: String] = [:]
        var metadata: [AIExtractionField: AIExtractionFieldMetadata] = [:]

        func apply(_ field: AIExtractionField, _ value: String?) {
            let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { return }
            values[field] = trimmed
            let confidence = payload.confidenceByField?[field.rawValue]
            let source = AIExtractionFieldSource(serverValue: payload.sourceByField?[field.rawValue])
            metadata[field] = AIExtractionFieldMetadata(source: source, confidence: confidence)
        }

        apply(.patientID, payload.patientID)
        apply(.doctor, payload.doctor)
        apply(.product, payload.product)
        apply(.caseType, payload.caseType)
        apply(.tooth, payload.tooth)
        apply(.shade, payload.shade)

        return AIExtractionResult(values: values, metadata: metadata)
    }
}
