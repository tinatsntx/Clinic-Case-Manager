import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

/// Builds unsigned, synthetic JWT-shaped tokens for tests. Synthetic claim values only.
enum SyntheticJWT {
    static func make(_ claims: [String: String]) -> String {
        let header = base64URL(Data(#"{"alg":"none","typ":"JWT"}"#.utf8))
        // Sorted keys so equal claims always give the same token string.
        let payloadData = (try? JSONSerialization.data(withJSONObject: claims, options: [.sortedKeys])) ?? Data()
        return "\(header).\(base64URL(payloadData)).synthetic-signature"
    }

    /// Entra-shaped access token. Tokens with the same `oid`/`tid` and a different `nonce` model a refresh.
    static func entra(oid: String, tid: String = "synthetic-tenant", nonce: String = "1") -> String {
        make(["oid": oid, "tid": tid, "sub": "synthetic-pairwise-\(oid)", "uti": nonce])
    }

    static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

final class ImprovementCaptureIdentityTests: XCTestCase {
    func testJWTSubjectPrefersOidFallsBackToSubIncludesTidAndRejectsMalformed() {
        XCTAssertEqual(
            ImprovementJWTSubjectDecoder.subject(fromAccessToken: SyntheticJWT.make(["oid": "synthetic-oid", "sub": "synthetic-sub", "tid": "synthetic-tid"])),
            ImprovementTokenSubject(kind: "oid", value: "synthetic-oid", tenant: "synthetic-tid")
        )
        XCTAssertEqual(
            ImprovementJWTSubjectDecoder.subject(fromAccessToken: SyntheticJWT.make(["sub": "synthetic-sub"])),
            ImprovementTokenSubject(kind: "sub", value: "synthetic-sub", tenant: nil)
        )
        // Empty oid falls back to sub; surrounding whitespace on the token is ignored.
        XCTAssertEqual(
            ImprovementJWTSubjectDecoder.subject(fromAccessToken: "  " + SyntheticJWT.make(["oid": " ", "sub": "synthetic-sub", "tid": "t"]) + "\n"),
            ImprovementTokenSubject(kind: "sub", value: "synthetic-sub", tenant: "t")
        )
        // Payload needing base64url characters and padding decodes.
        let padded = SyntheticJWT.make(["oid": "synthetic-oid-~~~?>>", "tid": "x"])
        XCTAssertEqual(ImprovementJWTSubjectDecoder.subject(fromAccessToken: padded)?.value, "synthetic-oid-~~~?>>")

        let malformed: [String?] = [
            nil,
            "",
            "synthetic-opaque-token",
            "only.two",
            "a.b.c.d.e", // encrypted JWE (5 parts)
            "e30..sig", // empty payload
            "e30.!!!.sig", // not base64url
            "e30.\(SyntheticJWT.base64URL(Data("not json".utf8))).sig",
            "e30.\(SyntheticJWT.base64URL(Data("[1,2]".utf8))).sig", // not an object
            "e30.\(SyntheticJWT.base64URL(Data(#"{"oid":42,"sub":true}"#.utf8))).sig", // non-string claims
            SyntheticJWT.make(["name": "synthetic-no-subject", "tid": "t"])
        ]
        for token in malformed {
            XCTAssertNil(ImprovementJWTSubjectDecoder.subject(fromAccessToken: token), String(describing: token))
        }
    }

    func testSHA256KnownVectorsAndPortableImplementationMatchesPlatform() {
        let vectors: [(String, String)] = [
            ("", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"),
            ("abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"),
            // 56 bytes: the padding spills into a second block.
            ("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1")
        ]
        for (input, expected) in vectors {
            XCTAssertEqual(ImprovementSHA256.portableHexDigest(Data(input.utf8)), expected, input)
            XCTAssertEqual(ImprovementSHA256.hexDigest(Data(input.utf8)), expected, input)
        }
        // Cross-check every length around the block boundaries (on Apple platforms this compares against CryptoKit).
        for length in 0...130 {
            let data = Data((0..<length).map { UInt8(truncatingIfNeeded: $0 &* 31 &+ 7) })
            XCTAssertEqual(ImprovementSHA256.portableHexDigest(data), ImprovementSHA256.hexDigest(data), "length \(length)")
            XCTAssertEqual(ImprovementSHA256.portableHexDigest(data).count, 64)
        }
    }

    func testCaptureIdentityIsStableAcrossRefreshButDiffersBySubjectTenantAndBackend() throws {
        let backend = "https://improvement-a.example.test"
        let base = try XCTUnwrap(ImprovementCaptureIdentity.hash(
            backendURL: backend, accessToken: SyntheticJWT.entra(oid: "synthetic-oid-a")
        ))
        XCTAssertEqual(base.count, 64)
        XCTAssertFalse(base.contains("synthetic"), "only the digest is stored")

        // Refreshed token (same oid/tid), backend spelled with case/trailing slash: same identity.
        XCTAssertEqual(ImprovementCaptureIdentity.hash(
            backendURL: " https://IMPROVEMENT-A.example.test/ ",
            accessToken: SyntheticJWT.entra(oid: "synthetic-oid-a", nonce: "refreshed")
        ), base)

        let different: [String?] = [
            ImprovementCaptureIdentity.hash(backendURL: backend, accessToken: SyntheticJWT.entra(oid: "synthetic-oid-b")),
            ImprovementCaptureIdentity.hash(backendURL: backend, accessToken: SyntheticJWT.entra(oid: "synthetic-oid-a", tid: "synthetic-tenant-2")),
            ImprovementCaptureIdentity.hash(backendURL: "https://improvement-b.example.test", accessToken: SyntheticJWT.entra(oid: "synthetic-oid-a")),
            // Same value as a `sub` instead of an `oid` is a different subject kind.
            ImprovementCaptureIdentity.hash(backendURL: backend, accessToken: SyntheticJWT.make(["sub": "synthetic-oid-a", "tid": "synthetic-tenant"]))
        ]
        for value in different {
            XCTAssertNotNil(value)
            XCTAssertNotEqual(value, base)
        }

        // No verifiable identity: empty backend or undecodable subject.
        XCTAssertNil(ImprovementCaptureIdentity.hash(backendURL: "", accessToken: SyntheticJWT.entra(oid: "o")))
        XCTAssertNil(ImprovementCaptureIdentity.hash(backendURL: "  ", accessToken: SyntheticJWT.entra(oid: "o")))
        XCTAssertNil(ImprovementCaptureIdentity.hash(backendURL: backend, accessToken: "synthetic-opaque-token"))
        XCTAssertNil(ImprovementCaptureIdentity.hash(backendURL: backend, accessToken: nil))

        // The hasher is injectable (Linux harness / tests).
        XCTAssertEqual(ImprovementCaptureIdentity.hash(
            backendURL: backend,
            accessToken: SyntheticJWT.entra(oid: "synthetic-oid-a"), sha256: { _ in "injected" }
        ), "injected")

        // Domain-separated, length-prefixed input over backend, tenant and subject only (v2; no account label).
        var hashedInput = ""
        _ = ImprovementCaptureIdentity.hash(
            backendURL: backend, accessToken: SyntheticJWT.entra(oid: "synthetic-oid-a", tid: "synthetic-tenant"),
            sha256: { hashedInput = String(decoding: $0, as: UTF8.self); return "x" }
        )
        XCTAssertEqual(
            hashedInput,
            "35:ccm.improvement-capture-identity.v2\n34:https://improvement-a.example.test\n16:synthetic-tenant\n19:oid:synthetic-oid-a"
        )
    }

    /// Round 6 Riley P3: the editable "Local account label" never feeds the capture identity. Editing and re-saving it
    /// (same backend, same signed-in subject) keeps the identity, so queued events stay eligible.
    func testEditingAndResavingLocalAccountLabelDoesNotChangeCaptureIdentity() throws {
        let backend = "https://improvement-a.example.test"
        let token = SyntheticJWT.entra(oid: "synthetic-oid-a")
        let before = ImprovementUploadConnectionIdentity(backendURL: backend, accountIdentifier: "synthetic-label-a", accessToken: token)
        let edited = ImprovementUploadConnectionIdentity(backendURL: backend, accountIdentifier: "synthetic-label-renamed", accessToken: token)
        let cleared = ImprovementUploadConnectionIdentity(backendURL: backend, accountIdentifier: "", accessToken: token)
        XCTAssertNotNil(before.captureIdentity)
        XCTAssertEqual(edited.captureIdentity, before.captureIdentity)
        XCTAssertEqual(cleared.captureIdentity, before.captureIdentity)
        XCTAssertEqual(before.captureIdentity, ImprovementCaptureIdentity.hash(backendURL: backend, accessToken: token))
        // In-run change detection still sees the edit (the run stops; events stay eligible for the next run).
        XCTAssertNotEqual(edited, before)

        // Live path: re-saving the label in UserDefaults leaves `savedConnectionHash()` unchanged.
        let suite = "ImprovementCaptureIdentityTests.label.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let sessionStore = LabelTestSessionStore(session: WebCDLSyncOIDCTokenSession(
            accessToken: token, refreshToken: "synthetic-refresh-a",
            expiresAt: Date(timeIntervalSince1970: 2_000_000_000), tokenType: "Bearer", scope: nil
        ))
        defaults.set(backend, forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey)
        defaults.set("synthetic-label-a", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        let savedBefore = try XCTUnwrap(ImprovementCaptureIdentity.savedConnectionHash(defaults: defaults, sessionStore: sessionStore))
        defaults.set("synthetic-label-renamed", forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey)
        XCTAssertEqual(ImprovementCaptureIdentity.savedConnectionHash(defaults: defaults, sessionStore: sessionStore), savedBefore)
        XCTAssertEqual(savedBefore, before.captureIdentity)
    }

    /// Round 3 P2: scheme and host are case-insensitive; the path prefix is case-sensitive (the HTTP client keeps it).
    func testBackendNormalizationLowercasesSchemeAndHostButPreservesPathCase() throws {
        XCTAssertEqual(
            ImprovementCaptureIdentity.normalizedBackendURL(" HTTPS://Improvement-A.Example.Test:8443/ClinicA/ "),
            "https://improvement-a.example.test:8443/ClinicA"
        )
        XCTAssertEqual(ImprovementCaptureIdentity.normalizedBackendURL("https://improvement-a.example.test"), "https://improvement-a.example.test")
        XCTAssertEqual(ImprovementCaptureIdentity.normalizedBackendURL("not a url /Path"), "not a url /Path")

        let token = SyntheticJWT.entra(oid: "synthetic-oid-a")
        let base = try XCTUnwrap(ImprovementCaptureIdentity.hash(
            backendURL: "https://improvement-a.example.test/ClinicA", accessToken: token
        ))
        XCTAssertEqual(ImprovementCaptureIdentity.hash(
            backendURL: "HTTPS://IMPROVEMENT-A.EXAMPLE.TEST/ClinicA/", accessToken: token
        ), base, "a host/scheme case change keeps the identity")
        let pathCaseChanged = try XCTUnwrap(ImprovementCaptureIdentity.hash(
            backendURL: "https://improvement-a.example.test/clinica", accessToken: token
        ))
        XCTAssertNotEqual(pathCaseChanged, base, "a path case change is another deployment")
    }

    func testAccountDisplayPrefersPreferredUsernameThenUpnThenEmail() {
        XCTAssertEqual(ImprovementJWTSubjectDecoder.accountDisplay(fromAccessToken: SyntheticJWT.make([
            "oid": "o", "preferred_username": "synthetic-user@example.test", "upn": "synthetic-upn@example.test", "email": "synthetic-email@example.test"
        ])), "synthetic-user@example.test")
        XCTAssertEqual(ImprovementJWTSubjectDecoder.accountDisplay(fromAccessToken: SyntheticJWT.make([
            "oid": "o", "preferred_username": " ", "upn": "synthetic-upn@example.test", "email": "synthetic-email@example.test"
        ])), "synthetic-upn@example.test")
        XCTAssertEqual(ImprovementJWTSubjectDecoder.accountDisplay(fromAccessToken: SyntheticJWT.make([
            "oid": "o", "email": "synthetic-email@example.test"
        ])), "synthetic-email@example.test")
        XCTAssertNil(ImprovementJWTSubjectDecoder.accountDisplay(fromAccessToken: SyntheticJWT.entra(oid: "o")))
        XCTAssertNil(ImprovementJWTSubjectDecoder.accountDisplay(fromAccessToken: "synthetic-opaque-token"))
    }

    /// Round 3 P2: a saved (editable) local label A with a valid session for subject B names B, never A, and a
    /// confirmation shown for B is refused once the session belongs to someone else.
    func testLegacyConfirmationNamesTokenAccountNeverTheEditableLocalLabel() throws {
        let backend = "https://improvement-a.example.test"
        let savedLabelA = "synthetic-label-a"
        let tokenB = SyntheticJWT.make([
            "oid": "synthetic-oid-b", "tid": "synthetic-tenant", "preferred_username": "synthetic-user-b@example.test"
        ])
        let shown = try XCTUnwrap(ImprovementCaptureIdentity.account(backendURL: backend, accessToken: tokenB))
        XCTAssertEqual(shown.accountDisplay, "synthetic-user-b@example.test")
        XCTAssertEqual(shown.identity, ImprovementCaptureIdentity.hash(backendURL: backend, accessToken: tokenB))
        let title = ImprovementQueueCopy.legacyConfirmTitle(count: 4_425, accountLabel: shown.accountDisplay)
        XCTAssertEqual(title, "Upload 4425 earlier events as synthetic-user-b@example.test?")
        XCTAssertFalse(title.contains(savedLabelA))

        // No sign-in name claim: the generic text, still never the local label.
        let unnamed = try XCTUnwrap(ImprovementCaptureIdentity.account(
            backendURL: backend, accessToken: SyntheticJWT.entra(oid: "synthetic-oid-b")
        ))
        XCTAssertEqual(unnamed.accountDisplay, "your signed-in Microsoft account")
        XCTAssertFalse(ImprovementQueueCopy.legacyConfirmTitle(count: 1, accountLabel: unnamed.accountDisplay).contains(savedLabelA))

        // Re-derived at confirmation: same subject (refreshed token) is still valid; another subject or no session is refused.
        let refreshedB = SyntheticJWT.make([
            "oid": "synthetic-oid-b", "tid": "synthetic-tenant", "preferred_username": "synthetic-user-b@example.test", "uti": "refreshed"
        ])
        let tokenC = SyntheticJWT.make(["oid": "synthetic-oid-c", "tid": "synthetic-tenant", "preferred_username": "synthetic-user-b@example.test"])
        XCTAssertTrue(ImprovementCaptureIdentity.confirmationStillValid(
            shown: shown, current: ImprovementCaptureIdentity.account(backendURL: backend, accessToken: refreshedB)
        ))
        XCTAssertFalse(ImprovementCaptureIdentity.confirmationStillValid(
            shown: shown, current: ImprovementCaptureIdentity.account(backendURL: backend, accessToken: tokenC)
        ), "a different subject with the same display name is refused")
        XCTAssertFalse(ImprovementCaptureIdentity.confirmationStillValid(shown: shown, current: nil))
        XCTAssertNil(ImprovementCaptureIdentity.account(backendURL: backend, accessToken: "synthetic-opaque-token"))
    }

    func testConnectionIdentityCarriesCaptureIdentity() {
        let token = SyntheticJWT.entra(oid: "synthetic-oid-a")
        let identity = ImprovementUploadConnectionIdentity(
            backendURL: "https://improvement-a.example.test",
            accountIdentifier: " synthetic-account-a ",
            accessToken: token
        )
        XCTAssertEqual(identity.accountIdentifier, "synthetic-account-a")
        XCTAssertEqual(
            identity.captureIdentity,
            ImprovementCaptureIdentity.hash(backendURL: "https://improvement-a.example.test", accessToken: token)
        )
        XCTAssertNil(ImprovementUploadConnectionIdentity(
            backendURL: "https://improvement-a.example.test", accountIdentifier: "synthetic-account-a", accessToken: "synthetic-opaque"
        ).captureIdentity)
    }

    /// Direct unit check of the per-send rebind check: a fetch that saves and returns another subject's token on the
    /// same backend and account is refused; a refresh for the same subject is accepted and rebinds.
    @MainActor
    func testBoundAccessTokenRefusesAnotherSubjectAndAcceptsSameSubjectRefresh() async throws {
        let backend = "https://improvement-a.example.test"
        var savedToken: String? = SyntheticJWT.entra(oid: "synthetic-oid-a")
        let provider: ImprovementUploadConnectionBinding.IdentityProvider = {
            guard let savedToken else { return nil }
            return ImprovementUploadConnectionIdentity(backendURL: backend, accountIdentifier: "synthetic-account-a", accessToken: savedToken)
        }
        guard case let .bound(binding, boundHash) = await ImprovementUploadConnectionBinding.capture(currentIdentity: provider) else {
            return XCTFail("expected a bound connection")
        }

        let refreshed = SyntheticJWT.entra(oid: "synthetic-oid-a", nonce: "refreshed")
        let accepted = try await binding.boundAccessToken {
            savedToken = refreshed
            return refreshed
        }
        XCTAssertEqual(accepted, refreshed)
        XCTAssertEqual(binding.boundIdentity.captureIdentity, boundHash)

        let otherSubject = SyntheticJWT.entra(oid: "synthetic-oid-b")
        do {
            _ = try await binding.boundAccessToken {
                savedToken = otherSubject
                return otherSubject
            }
            XCTFail("another subject's token must be refused")
        } catch {
            XCTAssertTrue(error is ImprovementUploadConnectionChangedError)
        }

        // Capture results for no session and an unreadable subject.
        savedToken = nil
        guard case .noConnection = await ImprovementUploadConnectionBinding.capture(currentIdentity: provider) else {
            return XCTFail("expected noConnection")
        }
        savedToken = "synthetic-opaque-token"
        guard case .subjectUnavailable = await ImprovementUploadConnectionBinding.capture(currentIdentity: provider) else {
            return XCTFail("expected subjectUnavailable")
        }
    }
}

private final class LabelTestSessionStore: WebCDLSyncOIDCSessionStoring {
    private var session: WebCDLSyncOIDCTokenSession?
    init(session: WebCDLSyncOIDCTokenSession?) { self.session = session }
    func loadSession() throws -> WebCDLSyncOIDCTokenSession? { session }
    func saveSession(_ session: WebCDLSyncOIDCTokenSession) throws { self.session = session }
    func deleteSession() throws { session = nil }
}
