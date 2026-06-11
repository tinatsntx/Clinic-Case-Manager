import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncOIDCDeviceCodeAuthTests: XCTestCase {
    func testDeviceCodeRequestUsesPublicClientScopeWithoutSecret() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (200, """
            {
              "user_code": "ABCD-EFGH",
              "device_code": "device-code-value",
              "verification_uri": "https://microsoft.com/devicelogin",
              "expires_in": 900,
              "interval": 5,
              "message": "Use code ABCD-EFGH"
            }
            """)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(
            httpClient: httpClient,
            now: { Date(timeIntervalSince1970: 100) }
        )

        let challenge = try await auth.requestDeviceCode()

        XCTAssertEqual(challenge.userCode, "ABCD-EFGH")
        XCTAssertEqual(challenge.deviceCode, "device-code-value")
        XCTAssertEqual(challenge.verificationURL.absoluteString, "https://microsoft.com/devicelogin")
        XCTAssertEqual(challenge.expiresAt, Date(timeIntervalSince1970: 100 + 900))

        let request = try XCTUnwrap(httpClient.requests.first)
        XCTAssertEqual(request.url?.absoluteString, "https://login.microsoftonline.com/457a7aa8-c607-4038-b524-feb766f50efe/oauth2/v2.0/devicecode")
        XCTAssertEqual(request.httpMethod, "POST")
        let body = String(data: try XCTUnwrap(request.httpBody), encoding: .utf8) ?? ""
        XCTAssertTrue(body.contains("client_id=bbbe8a8e-e6d9-48ad-ab51-4af8ea006b76"))
        XCTAssertTrue(body.contains("offline_access"))
        XCTAssertTrue(body.contains("ClinicCaseManager.Access"))
        XCTAssertFalse(body.contains("client_secret"))
    }

    func testDeviceCodeUsesCompleteVerificationURLWhenProviderReturnsIt() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (200, """
            {
              "user_code": "ABCD-EFGH",
              "device_code": "device-code-value",
              "verification_uri": "https://microsoft.com/devicelogin",
              "verification_uri_complete": "https://microsoft.com/devicelogin?otc=ABCD-EFGH",
              "expires_in": 900,
              "interval": 5
            }
            """)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(httpClient: httpClient)

        let challenge = try await auth.requestDeviceCode()

        XCTAssertEqual(challenge.verificationURL.absoluteString, "https://microsoft.com/devicelogin?otc=ABCD-EFGH")
    }

    func testDeviceCodeAllowsCurrentMicrosoftVerificationHost() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (200, """
            {
              "user_code": "ABCD-EFGH",
              "device_code": "device-code-value",
              "verification_uri": "https://login.microsoft.com/device",
              "expires_in": 900,
              "interval": 5
            }
            """)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(httpClient: httpClient)

        let challenge = try await auth.requestDeviceCode()

        XCTAssertEqual(challenge.verificationURL.absoluteString, "https://login.microsoft.com/device")
    }

    func testPollHandlesPendingThenTokenSuccess() async throws {
        var slept: [UInt64] = []
        let httpClient = FakeOIDCHTTPClient(responses: [
            (400, #"{"error":"authorization_pending"}"#),
            (200, """
            {
              "access_token": "access-token-value",
              "refresh_token": "refresh-token-value",
              "expires_in": 3600,
              "token_type": "Bearer",
              "scope": "ClinicCaseManager.Access"
            }
            """)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(
            httpClient: httpClient,
            now: { Date(timeIntervalSince1970: 200) },
            sleeper: { nanoseconds in slept.append(nanoseconds) },
            maximumPollAttempts: 3
        )

        let session = try await auth.pollForToken(challenge: WebCDLSyncOIDCDeviceCodeChallenge(
            userCode: "ABCD-EFGH",
            deviceCode: "device-code-value",
            verificationURL: URL(string: "https://microsoft.com/devicelogin")!,
            expiresAt: Date(timeIntervalSince1970: 1_000),
            interval: 2,
            message: nil
        ))

        XCTAssertEqual(session.accessToken, "access-token-value")
        XCTAssertEqual(session.refreshToken, "refresh-token-value")
        XCTAssertEqual(session.expiresAt, Date(timeIntervalSince1970: 200 + 3600))
        XCTAssertEqual(slept, [2_000_000_000])

        let tokenBody = String(data: try XCTUnwrap(httpClient.requests.last?.httpBody), encoding: .utf8) ?? ""
        XCTAssertTrue(tokenBody.contains("grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code"))
        XCTAssertTrue(tokenBody.contains("device_code=device-code-value"))
        XCTAssertFalse(tokenBody.contains("client_secret"))
    }

    func testRefreshUsesRefreshGrantWithoutClientSecret() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (200, """
            {
              "access_token": "new-access-token",
              "expires_in": 1800,
              "token_type": "Bearer",
              "scope": "ClinicCaseManager.Access"
            }
            """)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(
            httpClient: httpClient,
            now: { Date(timeIntervalSince1970: 300) }
        )

        let session = try await auth.refreshAccessToken(refreshToken: "refresh-token-value")

        XCTAssertEqual(session.accessToken, "new-access-token")
        XCTAssertEqual(session.refreshToken, "refresh-token-value")
        XCTAssertEqual(session.expiresAt, Date(timeIntervalSince1970: 300 + 1800))
        let body = String(data: try XCTUnwrap(httpClient.requests.first?.httpBody), encoding: .utf8) ?? ""
        XCTAssertTrue(body.contains("grant_type=refresh_token"))
        XCTAssertTrue(body.contains("refresh_token=refresh-token-value"))
        XCTAssertTrue(body.contains("offline_access"))
        XCTAssertFalse(body.contains("client_secret"))
    }

    func testProviderErrorCodesAreSanitized() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (400, #"{"error":"bad error eyJ token"}"#)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(httpClient: httpClient)

        do {
            _ = try await auth.refreshAccessToken(refreshToken: "refresh-token-value")
            XCTFail("Expected provider rejection")
        } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
            XCTAssertEqual(error, .serverRejected("baderroreyJtoken"))
            XCTAssertFalse(error.userMessage.contains("refresh-token-value"))
            XCTAssertFalse(error.userMessage.contains("eyJ"))
        }
    }

    func testRefreshRotationPersistsRotatedRefreshToken() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (200, """
            {
              "access_token": "synthetic-access-token-2",
              "refresh_token": "synthetic-refresh-token-2",
              "expires_in": 3600,
              "token_type": "Bearer",
              "scope": "ClinicCaseManager.Access"
            }
            """)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(
            httpClient: httpClient,
            now: { Date(timeIntervalSince1970: 500) }
        )

        let session = try await auth.refreshAccessToken(refreshToken: "synthetic-refresh-token-1")

        XCTAssertEqual(session.accessToken, "synthetic-access-token-2")
        XCTAssertEqual(session.refreshToken, "synthetic-refresh-token-2",
                       "Rotated refresh token from response must be persisted, not the old one")
        XCTAssertEqual(session.expiresAt, Date(timeIntervalSince1970: 500 + 3600))
    }

    func testRefreshWithMissingRotatedRefreshTokenFallsBackToOldToken() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (200, """
            {
              "access_token": "synthetic-access-token-2",
              "expires_in": 3600,
              "token_type": "Bearer"
            }
            """)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(httpClient: httpClient)

        let session = try await auth.refreshAccessToken(refreshToken: "synthetic-refresh-token-1")

        XCTAssertEqual(session.refreshToken, "synthetic-refresh-token-1",
                       "When provider omits refresh_token in response the existing token must be kept as fallback")
    }

    func testInvalidGrantRefreshYieldsSessionExpiredError() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (400, #"{"error":"invalid_grant","error_description":"Refresh token has expired."}"#)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(httpClient: httpClient)

        do {
            _ = try await auth.refreshAccessToken(refreshToken: "synthetic-refresh-token-1")
            XCTFail("Expected sessionExpiredRequiresSignIn")
        } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
            XCTAssertEqual(error, .sessionExpiredRequiresSignIn)
        }
    }

    func testNetworkFailureDuringRefreshDoesNotYieldSessionExpiredError() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (503, #"{"error":"temporarily_unavailable"}"#)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(httpClient: httpClient)

        do {
            _ = try await auth.refreshAccessToken(refreshToken: "synthetic-refresh-token-1")
            XCTFail("Expected serverRejected, not sessionExpiredRequiresSignIn")
        } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
            XCTAssertNotEqual(error, .sessionExpiredRequiresSignIn,
                              "Transient 5xx must not clear the session")
            if case .serverRejected = error { } else {
                XCTFail("Expected serverRejected for 5xx, got \(error)")
            }
        }
    }

    func testAADSTSErrorCodeIsSafeToShowWithoutDescription() async throws {
        let httpClient = FakeOIDCHTTPClient(responses: [
            (400, """
            {
              "error": "invalid_client",
              "error_description": "AADSTS7000218: The request body must contain client_assertion or client_secret. Trace ID: trace-value"
            }
            """)
        ])
        let auth = WebCDLSyncOIDCDeviceCodeAuthenticator(httpClient: httpClient)

        do {
            _ = try await auth.refreshAccessToken(refreshToken: "refresh-token-value")
            XCTFail("Expected provider rejection")
        } catch let error as WebCDLSyncOIDCDeviceCodeAuthError {
            XCTAssertEqual(error, .serverRejected("AADSTS7000218"))
            XCTAssertTrue(error.userMessage.contains("AADSTS7000218"))
            XCTAssertFalse(error.userMessage.contains("client_secret"))
            XCTAssertFalse(error.userMessage.contains("trace-value"))
            XCTAssertFalse(error.userMessage.contains("refresh-token-value"))
        }
    }
}

private final class FakeOIDCHTTPClient: WebCDLSyncHTTPClient {
    private(set) var requests: [URLRequest] = []
    private var responses: [(Int, String)]

    init(responses: [(Int, String)]) {
        self.responses = responses
    }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        requests.append(request)
        let responsePair = responses.isEmpty ? (500, "{}") : responses.removeFirst()
        let response = HTTPURLResponse(
            url: request.url ?? URL(string: "https://login.microsoftonline.com")!,
            statusCode: responsePair.0,
            httpVersion: nil,
            headerFields: nil
        )!
        return (Data(responsePair.1.utf8), response)
    }
}
