#if DEBUG && targetEnvironment(simulator)
import Foundation

enum FirstRunSetupUITestBackend {
    static func makeConnectionSettings() -> WebCDLSyncConnectionSettings {
        WebCDLSyncConnectionSettings(
            defaults: AppUITestConfiguration.firstRunDefaults,
            oidcAuthenticator: DeviceCodeStub(),
            syncHTTPClient: HTTPStub(
                failsCasePull: ProcessInfo.processInfo.arguments.contains("--first-run-setup-case-failure")
            ),
            syncFeatureEnabled: true
        )
    }

    private struct DeviceCodeStub: WebCDLSyncOIDCAuthenticating {
        func requestDeviceCode() async throws -> WebCDLSyncOIDCDeviceCodeChallenge {
            guard let url = URL(string: "https://signin.invalid") else {
                throw WebCDLSyncOIDCDeviceCodeAuthError.invalidResponse
            }
            return .init(
                userCode: "TEST-CODE",
                deviceCode: "synthetic-device-code",
                verificationURL: url,
                expiresAt: Date().addingTimeInterval(600),
                interval: 1,
                message: nil
            )
        }

        func pollForToken(challenge: WebCDLSyncOIDCDeviceCodeChallenge) async throws -> WebCDLSyncOIDCTokenSession {
            guard challenge.deviceCode == "synthetic-device-code" else {
                throw WebCDLSyncOIDCDeviceCodeAuthError.authorizationDeclined
            }
            return .init(
                accessToken: "synthetic-setup-access-token",
                refreshToken: "synthetic-setup-refresh-token",
                expiresAt: Date().addingTimeInterval(3600),
                tokenType: "Bearer",
                scope: nil
            )
        }

        func refreshAccessToken(refreshToken: String) async throws -> WebCDLSyncOIDCTokenSession {
            throw WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn
        }
    }

    private struct HTTPStub: WebCDLSyncHTTPClient {
        let failsCasePull: Bool

        func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
            guard let method = request.httpMethod, let url = request.url, url.host == "clinic.invalid",
                  request.value(forHTTPHeaderField: "Authorization") == "Bearer synthetic-setup-access-token" else {
                throw WebCDLSyncError.unauthorized
            }

            let body: Data
            let status: Int
            switch (method, url.path) {
            case ("GET", "/v1/me"):
                status = 200
                body = Data(#"{"id":"synthetic-setup-staff","role":"operator","authMode":"oidc","displayName":"Synthetic Staff"}"#.utf8)
            case ("GET", "/v1/settings/clinic"):
                status = 200
                body = Data(#"{"sections":[{"section":"turnaround_rules","value":{"defaultWorkdays":11,"caseTypeOverrides":{}}},{"section":"labs","value":[]},{"section":"pan_colors","value":{}}]}"#.utf8)
            case ("GET", "/v1/doctor-contacts"):
                status = 404
                body = Data()
            case ("POST", "/v1/sync/cdl-cases/pull"):
                guard !failsCasePull else { throw WebCDLSyncError.networkUnavailable }
                status = 200
                guard let id = UUID(uuidString: "00000000-0000-4000-8000-000000000011") else {
                    throw WebCDLSyncError.invalidResponse
                }
                let row = CDLCaseLog(
                    id: id, direction: "Outgoing", status: "intake", provider: "Synthetic Provider",
                    patientId: "SYNTHETIC, S0001", caseType: "Crown", labName: "CDL"
                )
                body = try WebCDLSyncCoding.makeEncoder().encode(WebCDLSyncPullResponse(
                    serverTime: Date(),
                    nextCursor: "synthetic-first-pull",
                    hasMore: false,
                    cases: [WebCDLCaseSyncEnvelope(row: row, sourceDeviceId: "synthetic-web", syncVersion: 1, baseSyncVersion: 0)],
                    tombstones: []
                ))
            default:
                throw WebCDLSyncError.invalidResponse
            }
            guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil) else {
                throw WebCDLSyncError.invalidResponse
            }
            return (body, response)
        }
    }
}
#endif
