import Combine
import Foundation
import Security
import UIKit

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
    case missingBearerToken
    case authenticationFailed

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
        case .missingBearerToken:
            return "Saved AI proxy token is unavailable on this device."
        case .authenticationFailed:
            return "AI proxy authentication failed."
        }
    }
}

private enum AIProxyTokenStoreError: LocalizedError {
    case unexpectedStatus(OSStatus)

    var errorDescription: String? {
        switch self {
        case let .unexpectedStatus(status):
            return "Secure token storage failed (OSStatus \(status))."
        }
    }
}

enum AIProxyStoredTokenPolicy {
    static func resolvedToken(
        currentToken: String,
        loadStoredToken: () throws -> String
    ) rethrows -> String {
        let current = currentToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard current.isEmpty else { return current }
        return try loadStoredToken().trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

private enum AIProxyTokenStore {
    private static let service = "com.tinatsntx.cliniccasemanageragent"
    private static let account = "ai-import-proxy-bearer-token"

    private static var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }

    static func load() throws -> String {
        var query = baseQuery
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecReturnData as String] = true

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        switch status {
        case errSecSuccess:
            guard let data = item as? Data else { return "" }
            return String(data: data, encoding: .utf8) ?? ""
        case errSecItemNotFound:
            return ""
        default:
            throw AIProxyTokenStoreError.unexpectedStatus(status)
        }
    }

    static func save(_ token: String) throws {
        let normalized = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalized.isEmpty else {
            let deleteStatus = SecItemDelete(baseQuery as CFDictionary)
            guard deleteStatus == errSecSuccess || deleteStatus == errSecItemNotFound else {
                throw AIProxyTokenStoreError.unexpectedStatus(deleteStatus)
            }
            return
        }

        let valueAttributes: [String: Any] = [
            kSecValueData as String: Data(normalized.utf8)
        ]
        let updateStatus = SecItemUpdate(baseQuery as CFDictionary, valueAttributes as CFDictionary)
        if updateStatus == errSecSuccess {
            return
        }
        guard updateStatus == errSecItemNotFound else {
            throw AIProxyTokenStoreError.unexpectedStatus(updateStatus)
        }

        var item = baseQuery
        valueAttributes.forEach { item[$0.key] = $0.value }
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let addStatus = SecItemAdd(item as CFDictionary, nil)
        guard addStatus == errSecSuccess else {
            throw AIProxyTokenStoreError.unexpectedStatus(addStatus)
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
    var patientName: String?
    var patientLast4: String?
    var doctor: String?
    var product: String?
    var caseType: String?
    var tooth: String?
    var shade: String?
    var confidenceByField: [String: Double]?
    var sourceByField: [String: String]?

    enum CodingKeys: String, CodingKey {
        case patientID = "patient_id"
        case patientName = "patient_name"
        case patientLast4 = "patient_last4"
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

enum AIProxyRequestPolicy {
    /// The server has its own shorter provider deadline. This is the absolute
    /// iPhone-side ceiling so a scan can never sit through stacked retries.
    static let timeoutSeconds: TimeInterval = 20
    static let maxAttempts = 1

    static func recommendsManualRetry(for error: Error) -> Bool {
        guard let proxyError = error as? AIProxyClientError else { return false }
        switch proxyError {
        case .requestTimedOut, .networkUnavailable, .secureConnectionFailed:
            return true
        case let .badStatus(status), let .badStatusWithMessage(status, _):
            return [408, 429, 500, 502, 503, 504].contains(status)
        case .disabled,
             .missingEndpoint,
             .invalidEndpoint,
             .invalidImage,
             .insecureTransportBlocked,
             .invalidResponse,
             .missingBearerToken,
             .authenticationFailed:
            return false
        }
    }
}

final class AIProxyClient: NSObject, ObservableObject, AIExtractionService, URLSessionTaskDelegate {
    static let shared = AIProxyClient()

    private static let endpointURLKey = "AIImportProxyEndpointURL"
    private static let fallbackEnabledKey = "AIImportFallbackEnabled"
    private static let extractionEndpointPath = "/v1/cdl/extract-fields"
    @Published var endpointURL: String
    @Published var fallbackEnabled: Bool
    @Published var bearerToken: String
    @Published private(set) var tokenStorageMessage: String?

    private var session: URLSession!

    private override init() {
        endpointURL = UserDefaults.standard.string(forKey: Self.endpointURLKey) ?? ""
        fallbackEnabled = UserDefaults.standard.object(forKey: Self.fallbackEnabledKey) as? Bool ?? true
        do {
            bearerToken = try AIProxyTokenStore.load()
            tokenStorageMessage = nil
        } catch {
            bearerToken = ""
            tokenStorageMessage = "Saved AI proxy token could not be read. Re-enter it and save again."
        }
        super.init()

        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = AIProxyRequestPolicy.timeoutSeconds
        configuration.timeoutIntervalForResource = AIProxyRequestPolicy.timeoutSeconds
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.waitsForConnectivity = false
        session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
    }

    func saveSettings() throws {
        endpointURL = normalizedEndpointString(from: endpointURL)
        bearerToken = bearerToken.trimmingCharacters(in: .whitespacesAndNewlines)
        try AIProxyTokenStore.save(bearerToken)
        UserDefaults.standard.set(endpointURL, forKey: Self.endpointURLKey)
        UserDefaults.standard.set(fallbackEnabled, forKey: Self.fallbackEnabledKey)
        tokenStorageMessage = nil
    }

    func endpointValidationMessage() -> String? {
        let trimmed = normalizedEndpointString(from: endpointURL)
        guard !trimmed.isEmpty else { return nil }
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              ["http", "https"].contains(scheme),
              let host = url.host,
              !host.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return "Enter a valid proxy URL using http or https."
        }
        if scheme == "http", !OutboundURLValidator.isLocalDevelopmentHost(host) {
            return "Use https for AI proxy URLs on device builds. Non-local http is blocked by iOS."
        }
        guard OutboundURLValidator.validatedURL(from: trimmed, policy: .aiProxy) != nil else {
            return "AI proxy URL cannot target local, private, reserved, or credential-bearing hosts."
        }
        return nil
    }

    func testConnectivity() async throws -> Int {
        let trimmedEndpoint = endpointURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedEndpoint.isEmpty else { throw AIProxyClientError.missingEndpoint }
        recoverSavedBearerTokenIfNeeded()
        guard !bearerToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw AIProxyClientError.missingBearerToken
        }
        guard let url = validatedEndpointURL() else { throw AIProxyClientError.invalidEndpoint }

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = min(AIProxyRequestPolicy.timeoutSeconds, 10)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        applyAuthorizationHeader(to: &request)
        request.httpBody = Data("{}".utf8)

        do {
            let (_, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw AIProxyClientError.invalidResponse
            }
            if http.statusCode == 401 || http.statusCode == 403 {
                throw AIProxyClientError.authenticationFailed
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
        recoverSavedBearerTokenIfNeeded()
        guard !bearerToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw AIProxyClientError.missingBearerToken
        }
        guard let url = validatedEndpointURL() else { throw AIProxyClientError.invalidEndpoint }
        guard let imageData = ImageStorageService.shared.aiPayloadJPEGData(for: image) else {
            throw AIProxyClientError.invalidImage
        }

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
        request.timeoutInterval = AIProxyRequestPolicy.timeoutSeconds
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.setValue("none", forHTTPHeaderField: "X-Data-Retention")
        applyAuthorizationHeader(to: &request)
        request.httpBody = try JSONEncoder().encode(payload)

        let response = try await execute(request: request, attemptsRemaining: AIProxyRequestPolicy.maxAttempts)
        return mappedResult(from: response, ocrText: ocrText)
    }

    private func validatedEndpointURL() -> URL? {
        let trimmed = normalizedEndpointString(from: endpointURL)
        guard !trimmed.isEmpty else { return nil }
        return OutboundURLValidator.validatedURL(from: trimmed, policy: .aiProxy)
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

    private func applyAuthorizationHeader(to request: inout URLRequest) {
        let token = bearerToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !token.isEmpty else { return }
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    }

    /// A background launch can initialize the singleton while the WhenUnlocked
    /// Keychain item is unavailable. Retry the read when the user actually asks
    /// for AI instead of keeping the in-memory token empty for the whole session.
    private func recoverSavedBearerTokenIfNeeded() {
        do {
            let resolved = try AIProxyStoredTokenPolicy.resolvedToken(
                currentToken: bearerToken,
                loadStoredToken: AIProxyTokenStore.load
            )
            guard !resolved.isEmpty else { return }
            bearerToken = resolved
            tokenStorageMessage = nil
        } catch {
            tokenStorageMessage = "Saved AI proxy token is temporarily unavailable. Unlock this device and try again."
        }
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        guard let url = request.url,
              OutboundURLValidator.isAllowedRedirect(url, policy: .aiProxy) else {
            completionHandler(nil)
            return
        }
        completionHandler(request)
    }

    private func execute(request: URLRequest, attemptsRemaining: Int) async throws -> AIProxyResponsePayload {
        do {
            let (data, response) = try await session.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 200
            guard status < 300 else {
                if status == 401 || status == 403 {
                    throw AIProxyClientError.authenticationFailed
                }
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

    private func mappedResult(from payload: AIProxyResponsePayload, ocrText: String) -> AIExtractionResult {
        var values: [AIExtractionField: String] = [:]
        var metadata: [AIExtractionField: AIExtractionFieldMetadata] = [:]
        let patientIdentityHint = PatientIdentityFormatter.hint(
            fromPatientName: payload.patientName,
            last4: payload.patientLast4
        )

        func metadataSource(for key: String) -> AIExtractionFieldSource {
            let source = AIExtractionFieldSource(serverValue: payload.sourceByField?[key])
            return source == .unknown ? .ai : source
        }

        func apply(_ field: AIExtractionField, _ value: String?) {
            let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { return }
            if field == .patientID {
                if let canonical = PatientIdentityEvidenceService.evidenceBackedCanonicalPatientID(
                    from: trimmed,
                    evidenceText: ocrText,
                    requireInitialEvidence: true
                ) {
                    values[field] = canonical
                } else if let canonical = PatientIdentityEvidenceService.aiConfirmedCanonicalPatientID(
                    from: trimmed,
                    patientIdentityHint: patientIdentityHint,
                    metadata: AIExtractionFieldMetadata(
                        source: metadataSource(for: field.rawValue),
                        confidence: payload.confidenceByField?[field.rawValue]
                    )
                ) {
                    values[field] = canonical
                } else {
                    return
                }
            } else {
                values[field] = trimmed
            }
            let confidence = payload.confidenceByField?[field.rawValue]
            let source = metadataSource(for: field.rawValue)
            metadata[field] = AIExtractionFieldMetadata(source: source, confidence: confidence)
        }

        apply(.patientID, payload.patientID)
        apply(.doctor, payload.doctor)
        apply(.product, payload.product)
        apply(.caseType, payload.caseType)
        apply(.tooth, payload.tooth)
        apply(.shade, payload.shade)

        let patientIdentityMetadata: AIExtractionFieldMetadata?
        if patientIdentityHint != nil {
            patientIdentityMetadata = AIExtractionFieldMetadata(
                source: metadataSource(for: "patient_name"),
                confidence: payload.confidenceByField?["patient_name"]
            )
        } else {
            patientIdentityMetadata = nil
        }

        return AIExtractionResult(
            values: values,
            metadata: metadata,
            patientIdentityHint: patientIdentityHint,
            patientIdentityMetadata: patientIdentityMetadata,
            patientLast4Hint: normalizedPatientLast4(payload.patientLast4)
        )
    }

    private func normalizedPatientLast4(_ value: String?) -> String? {
        let digits = String((value ?? "").filter(\.isNumber).suffix(4))
        return digits.count == 4 ? digits : nil
    }
}
