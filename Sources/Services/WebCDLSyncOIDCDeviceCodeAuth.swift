import Foundation
import Security

enum WebCDLSyncOIDCDeviceCodeAuthError: Error, Equatable {
    case invalidProviderConfiguration
    case invalidResponse
    case authorizationPending
    case authorizationDeclined
    case authorizationExpired
    case missingRefreshToken
    case networkUnavailable
    case serverRejected(String)
    case tokenStorageFailed
    case sessionExpiredRequiresSignIn

    var userMessage: String {
        switch self {
        case .invalidProviderConfiguration:
            return "Microsoft Entra sign-in is not configured for this build."
        case .invalidResponse:
            return "Microsoft Entra returned an unexpected sign-in response."
        case .authorizationPending:
            return "Finish Microsoft sign-in, then try completing setup again."
        case .authorizationDeclined:
            return "Microsoft sign-in was declined or canceled."
        case .authorizationExpired:
            return "Microsoft sign-in expired. Start a new sign-in."
        case .missingRefreshToken:
            return "Microsoft sign-in needs to be renewed before sync can continue."
        case .networkUnavailable:
            return "Microsoft sign-in could not reach the identity provider."
        case .serverRejected(let code):
            if Self.canDisplayProviderCode(code) {
                return "Microsoft sign-in was rejected by the identity provider (\(code))."
            }
            return "Microsoft sign-in was rejected by the identity provider."
        case .tokenStorageFailed:
            return "Secure sign-in storage failed. Sign in again before syncing."
        case .sessionExpiredRequiresSignIn:
            return "Microsoft sign-in has expired. Sign in again before syncing."
        }
    }

    private static func canDisplayProviderCode(_ code: String) -> Bool {
        code.hasPrefix("AADSTS") || code.hasPrefix("http_")
    }
}

struct WebCDLSyncOIDCConfiguration: Equatable {
    var tenantId: String
    var clientId: String
    var scopes: [String]

    static let clinicCaseManagerProdRehearsal = WebCDLSyncOIDCConfiguration(
        tenantId: "457a7aa8-c607-4038-b524-feb766f50efe",
        clientId: "bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76",
        scopes: [
            "openid",
            "profile",
            "email",
            "offline_access",
            "api://bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76/ClinicCaseManager.Access"
        ]
    )

    var scopeString: String {
        scopes.joined(separator: " ")
    }

    var deviceCodeURL: URL? {
        URL(string: "https://login.microsoftonline.com/\(tenantId)/oauth2/v2.0/devicecode")
    }

    var tokenURL: URL? {
        URL(string: "https://login.microsoftonline.com/\(tenantId)/oauth2/v2.0/token")
    }
}

struct WebCDLSyncOIDCDeviceCodeChallenge: Equatable {
    var userCode: String
    var deviceCode: String
    var verificationURL: URL
    var expiresAt: Date
    var interval: TimeInterval
    var message: String?
}

struct WebCDLSyncOIDCTokenSession: Codable, Equatable {
    static let defaultRefreshLeeway: TimeInterval = 300

    var accessToken: String
    var refreshToken: String?
    var expiresAt: Date
    var tokenType: String
    var scope: String?

    func usableAccessToken(
        now: Date = Date(),
        refreshLeeway: TimeInterval = WebCDLSyncOIDCTokenSession.defaultRefreshLeeway
    ) -> String? {
        let token = accessToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !token.isEmpty else { return nil }
        guard expiresAt.timeIntervalSince(now) > refreshLeeway else { return nil }
        return token
    }
}

protocol WebCDLSyncOIDCAuthenticating {
    func requestDeviceCode() async throws -> WebCDLSyncOIDCDeviceCodeChallenge
    func pollForToken(challenge: WebCDLSyncOIDCDeviceCodeChallenge) async throws -> WebCDLSyncOIDCTokenSession
    func refreshAccessToken(refreshToken: String) async throws -> WebCDLSyncOIDCTokenSession
}

protocol WebCDLSyncOIDCSessionStoring {
    func loadSession() throws -> WebCDLSyncOIDCTokenSession?
    func saveSession(_ session: WebCDLSyncOIDCTokenSession) throws
    func deleteSession() throws
}

struct WebCDLSyncOIDCKeychainSessionStore: WebCDLSyncOIDCSessionStoring {
    private static let service = "com.tinatsntx.cliniccasemanageragent"
    private static let account = "web-cdl-sync-oidc-token-session"
    private static let cacheLock = NSLock()
    private static var hasCachedSession = false
    private static var cachedSession: WebCDLSyncOIDCTokenSession?

    static func invalidateCache() {
        cacheLock.lock()
        hasCachedSession = false
        cachedSession = nil
        cacheLock.unlock()
    }

    private static var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }

    func loadSession() throws -> WebCDLSyncOIDCTokenSession? {
        Self.cacheLock.lock()
        if Self.hasCachedSession {
            let value = Self.cachedSession
            Self.cacheLock.unlock()
            return value
        }
        Self.cacheLock.unlock()

        var query = Self.baseQuery
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecReturnData as String] = true

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        let loaded: WebCDLSyncOIDCTokenSession?
        switch status {
        case errSecSuccess:
            if let data = item as? Data {
                do {
                    loaded = try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncOIDCTokenSession.self, from: data)
                } catch {
                    throw WebCDLSyncOIDCDeviceCodeAuthError.tokenStorageFailed
                }
            } else {
                loaded = nil
            }
        case errSecItemNotFound:
            loaded = nil
        default:
            throw WebCDLSyncOIDCDeviceCodeAuthError.tokenStorageFailed
        }

        Self.cacheLock.lock()
        Self.cachedSession = loaded
        Self.hasCachedSession = true
        Self.cacheLock.unlock()
        return loaded
    }

    func saveSession(_ session: WebCDLSyncOIDCTokenSession) throws {
        let data: Data
        do {
            data = try WebCDLSyncCoding.makeEncoder().encode(session)
        } catch {
            throw WebCDLSyncOIDCDeviceCodeAuthError.tokenStorageFailed
        }

        try deleteSession()
        var item = Self.baseQuery
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly

        let status = SecItemAdd(item as CFDictionary, nil)
        guard status == errSecSuccess else {
            Self.invalidateCache()
            throw WebCDLSyncOIDCDeviceCodeAuthError.tokenStorageFailed
        }

        Self.cacheLock.lock()
        Self.cachedSession = session
        Self.hasCachedSession = true
        Self.cacheLock.unlock()
    }

    func deleteSession() throws {
        let status = SecItemDelete(Self.baseQuery as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            Self.invalidateCache()
            throw WebCDLSyncOIDCDeviceCodeAuthError.tokenStorageFailed
        }

        Self.cacheLock.lock()
        Self.cachedSession = nil
        Self.hasCachedSession = true
        Self.cacheLock.unlock()
    }
}

struct WebCDLSyncOIDCDeviceCodeAuthenticator: WebCDLSyncOIDCAuthenticating {
    typealias Sleeper = (UInt64) async throws -> Void

    private let configuration: WebCDLSyncOIDCConfiguration
    private let httpClient: WebCDLSyncHTTPClient
    private let now: () -> Date
    private let sleeper: Sleeper
    private let maximumPollAttempts: Int

    init(
        configuration: WebCDLSyncOIDCConfiguration = .clinicCaseManagerProdRehearsal,
        httpClient: WebCDLSyncHTTPClient = URLSessionWebCDLSyncHTTPClient.shared,
        now: @escaping () -> Date = Date.init,
        sleeper: @escaping Sleeper = { nanoseconds in try await Task.sleep(nanoseconds: nanoseconds) },
        maximumPollAttempts: Int = 90
    ) {
        self.configuration = configuration
        self.httpClient = httpClient
        self.now = now
        self.sleeper = sleeper
        self.maximumPollAttempts = maximumPollAttempts
    }

    func requestDeviceCode() async throws -> WebCDLSyncOIDCDeviceCodeChallenge {
        guard let url = configuration.deviceCodeURL,
              isApprovedMicrosoftURL(url),
              !configuration.clientId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              !configuration.scopeString.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidProviderConfiguration
        }

        let data = try await sendForm(
            url: url,
            parameters: [
                "client_id": configuration.clientId,
                "scope": configuration.scopeString
            ]
        )

        let response = try decode(DeviceCodeResponse.self, from: data)
        let verificationURL = preferredVerificationURL(from: response)
        guard let verificationURL,
              response.expiresIn > 0 else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidResponse
        }

        return WebCDLSyncOIDCDeviceCodeChallenge(
            userCode: response.userCode,
            deviceCode: response.deviceCode,
            verificationURL: verificationURL,
            expiresAt: now().addingTimeInterval(TimeInterval(response.expiresIn)),
            interval: TimeInterval(max(response.interval ?? 5, 1)),
            message: response.message
        )
    }

    func pollForToken(challenge: WebCDLSyncOIDCDeviceCodeChallenge) async throws -> WebCDLSyncOIDCTokenSession {
        var interval = max(challenge.interval, 1)

        for _ in 0..<maximumPollAttempts {
            guard now() < challenge.expiresAt else {
                throw WebCDLSyncOIDCDeviceCodeAuthError.authorizationExpired
            }

            do {
                return try await exchangeDeviceCodeOnce(challenge: challenge)
            } catch WebCDLSyncOIDCDeviceCodeAuthError.authorizationPending {
                try await sleep(seconds: interval)
            } catch WebCDLSyncOIDCDeviceCodeAuthError.serverRejected(let code) where code == "slow_down" {
                interval += 5
                try await sleep(seconds: interval)
            }
        }

        throw WebCDLSyncOIDCDeviceCodeAuthError.authorizationExpired
    }

    func refreshAccessToken(refreshToken: String) async throws -> WebCDLSyncOIDCTokenSession {
        let normalizedRefreshToken = refreshToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedRefreshToken.isEmpty else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.missingRefreshToken
        }
        guard let url = configuration.tokenURL, isApprovedMicrosoftURL(url) else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidProviderConfiguration
        }

        let data = try await sendForm(
            url: url,
            parameters: [
                "client_id": configuration.clientId,
                "grant_type": "refresh_token",
                "refresh_token": normalizedRefreshToken,
                "scope": configuration.scopeString
            ]
        )
        return try tokenSession(from: data, fallbackRefreshToken: normalizedRefreshToken)
    }

    private func exchangeDeviceCodeOnce(challenge: WebCDLSyncOIDCDeviceCodeChallenge) async throws -> WebCDLSyncOIDCTokenSession {
        guard let url = configuration.tokenURL, isApprovedMicrosoftURL(url) else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidProviderConfiguration
        }

        let data = try await sendForm(
            url: url,
            parameters: [
                "client_id": configuration.clientId,
                "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
                "device_code": challenge.deviceCode
            ]
        )
        return try tokenSession(from: data, fallbackRefreshToken: nil)
    }

    private func sendForm(url: URL, parameters: [String: String]) async throws -> Data {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = formBody(parameters)

        do {
            let (data, response) = try await httpClient.data(for: request)
            if (200..<300).contains(response.statusCode) {
                return data
            }
            if let providerError = try? WebCDLSyncCoding.makeDecoder().decode(ProviderErrorResponse.self, from: data) {
                throw mappedProviderError(providerError)
            }
            throw WebCDLSyncOIDCDeviceCodeAuthError.serverRejected("http_\(response.statusCode)")
        } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
            throw error
        } catch {
            throw WebCDLSyncOIDCDeviceCodeAuthError.networkUnavailable
        }
    }

    private func tokenSession(from data: Data, fallbackRefreshToken: String?) throws -> WebCDLSyncOIDCTokenSession {
        let response = try decode(TokenResponse.self, from: data)
        let accessToken = response.accessToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !accessToken.isEmpty, response.expiresIn > 0 else {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidResponse
        }
        let refreshToken = response.refreshToken?.trimmingCharacters(in: .whitespacesAndNewlines)
        return WebCDLSyncOIDCTokenSession(
            accessToken: accessToken,
            refreshToken: refreshToken?.isEmpty == false ? refreshToken : fallbackRefreshToken,
            expiresAt: now().addingTimeInterval(TimeInterval(response.expiresIn)),
            tokenType: response.tokenType,
            scope: response.scope
        )
    }

    private func mappedProviderError(_ response: ProviderErrorResponse) -> WebCDLSyncOIDCDeviceCodeAuthError {
        let code = safeProviderCode(aadstsCode(in: response.errorDescription) ?? response.error)
        switch code {
        case "authorization_pending":
            return .authorizationPending
        case "authorization_declined", "access_denied":
            return .authorizationDeclined
        case "expired_token":
            return .authorizationExpired
        case "invalid_grant":
            return .sessionExpiredRequiresSignIn
        default:
            return .serverRejected(code)
        }
    }

    private func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(type, from: data)
        } catch {
            throw WebCDLSyncOIDCDeviceCodeAuthError.invalidResponse
        }
    }

    private func formBody(_ parameters: [String: String]) -> Data {
        let allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
        let pairs = parameters
            .sorted { $0.key < $1.key }
            .map { key, value in
                let encodedKey = key.addingPercentEncoding(withAllowedCharacters: allowed) ?? key
                let encodedValue = value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
                return "\(encodedKey)=\(encodedValue.replacingOccurrences(of: "%20", with: "+"))"
            }
        return Data(pairs.joined(separator: "&").utf8)
    }

    private func sleep(seconds: TimeInterval) async throws {
        let nanoseconds = UInt64(max(seconds, 0) * 1_000_000_000)
        try await sleeper(nanoseconds)
    }

    private func isApprovedMicrosoftURL(_ url: URL) -> Bool {
        url.scheme?.lowercased() == "https" && url.host?.lowercased() == "login.microsoftonline.com"
    }

    private func isApprovedVerificationURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "https",
              let host = url.host?.lowercased() else {
            return false
        }
        return host == "microsoft.com" ||
            host == "www.microsoft.com" ||
            host == "login.microsoft.com" ||
            host == "login.microsoftonline.com"
    }

    private func preferredVerificationURL(from response: DeviceCodeResponse) -> URL? {
        for candidate in [response.verificationURIComplete, response.verificationURI] {
            guard let candidate,
                  let url = URL(string: candidate),
                  isApprovedVerificationURL(url) else {
                continue
            }
            return url
        }
        return nil
    }

    private func safeProviderCode(_ value: String) -> String {
        let allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")
        var scalarView = String.UnicodeScalarView()
        for scalar in value.unicodeScalars where allowed.contains(scalar) {
            scalarView.append(scalar)
        }
        let sanitized = String(scalarView)
        return sanitized.isEmpty ? "provider_rejected" : sanitized
    }

    private func aadstsCode(in value: String?) -> String? {
        guard let value else { return nil }
        let pattern = #"AADSTS\d+"#
        guard let range = value.range(of: pattern, options: .regularExpression) else {
            return nil
        }
        return String(value[range])
    }

}

private struct DeviceCodeResponse: Decodable {
    var userCode: String
    var deviceCode: String
    var verificationURI: String
    var verificationURIComplete: String?
    var expiresIn: Int
    var interval: Int?
    var message: String?

    enum CodingKeys: String, CodingKey {
        case userCode = "user_code"
        case deviceCode = "device_code"
        case verificationURI = "verification_uri"
        case verificationURIComplete = "verification_uri_complete"
        case expiresIn = "expires_in"
        case interval
        case message
    }
}

private struct TokenResponse: Decodable {
    var accessToken: String
    var refreshToken: String?
    var expiresIn: Int
    var tokenType: String
    var scope: String?

    enum CodingKeys: String, CodingKey {
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case expiresIn = "expires_in"
        case tokenType = "token_type"
        case scope
    }
}

private struct ProviderErrorResponse: Decodable {
    var error: String
    var errorDescription: String?

    enum CodingKeys: String, CodingKey {
        case error
        case errorDescription = "error_description"
    }
}
