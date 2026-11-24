import Foundation

/// The web sync connection an improvement upload run was verified against.
///
/// Holds no token. `sessionFingerprint` is an in-process hash of the saved access token (`Hasher` is seeded per
/// process and is never persisted or sent), so a different sign-in can be detected without keeping the token.
/// `captureIdentity` is the persistent local capture identity (SHA-256 of backend and Entra tenant/subject; see
/// `ImprovementCaptureIdentity`) used to select which queued events this run may upload. It is never sent.
/// `accountIdentifier` (the editable local label) is kept only for in-run change detection: editing it during a run
/// stops that run with `.connectionChanged`, but it never feeds `captureIdentity`, so queued events stay eligible.
struct ImprovementUploadConnectionIdentity: Equatable, Sendable {
    let backendURL: String
    let accountIdentifier: String
    let sessionFingerprint: Int?
    /// Nil when the token's subject cannot be read (or backend is empty): the run uploads nothing.
    let captureIdentity: String?

    init(backendURL: String, accountIdentifier: String, accessToken: String?) {
        self.backendURL = backendURL
        self.accountIdentifier = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        self.sessionFingerprint = Self.fingerprint(ofAccessToken: accessToken)
        self.captureIdentity = ImprovementCaptureIdentity.hash(
            backendURL: backendURL,
            accessToken: accessToken
        )
    }

    static func fingerprint(ofAccessToken accessToken: String?) -> Int? {
        guard let token = accessToken?.trimmingCharacters(in: .whitespacesAndNewlines), !token.isEmpty else {
            return nil
        }
        var hasher = Hasher()
        hasher.combine("ccm.improvement-upload-session")
        hasher.combine(token)
        return hasher.finalize()
    }
}

/// Thrown by a bound token provider instead of returning a token for a different connection or sign-in.
struct ImprovementUploadConnectionChangedError: Error, Equatable {}

/// Binds one upload run to the connection that passed preflight.
///
/// - `isStillBound()` is checked by the run before reserving and before every POST.
/// - `boundAccessToken(fetch:)` wraps every request's token lookup, so even a change that lands between that
///   check and the request cannot send another account's token: it refuses before fetching if the connection
///   changed, and after fetching accepts the token only if (a) the saved session now holds exactly that token on the
///   same backend and account and (b) the token's own subject yields the run's bound capture identity. (b) catches a
///   re-sign-in as another Entra user under the same saved backend and account label, which (a) alone would accept
///   as a refresh. A genuine refresh keeps `oid`/`tid`, so it passes and the binding moves to the refreshed token.
final class ImprovementUploadConnectionBinding: @unchecked Sendable {
    /// Async so the live provider can read the SwiftUI-editable settings on the main actor
    /// (`await MainActor.run { ... }`) while the upload loop, batch encoding and outbox I/O stay off it.
    typealias IdentityProvider = () async -> ImprovementUploadConnectionIdentity?

    enum CaptureResult {
        case bound(ImprovementUploadConnectionBinding, captureIdentity: String)
        /// No usable saved connection or session.
        case noConnection
        /// A session is saved but its account subject cannot be verified locally; upload nothing.
        case subjectUnavailable
    }

    private let lock = NSLock()
    private let currentIdentity: IdentityProvider
    private var bound: ImprovementUploadConnectionIdentity

    private init(currentIdentity: @escaping IdentityProvider, bound: ImprovementUploadConnectionIdentity) {
        self.currentIdentity = currentIdentity
        self.bound = bound
    }

    static func capture(currentIdentity: @escaping IdentityProvider) async -> CaptureResult {
        guard let identity = await currentIdentity(), identity.sessionFingerprint != nil else { return .noConnection }
        guard let captureIdentity = identity.captureIdentity else { return .subjectUnavailable }
        return .bound(
            ImprovementUploadConnectionBinding(currentIdentity: currentIdentity, bound: identity),
            captureIdentity: captureIdentity
        )
    }

    var boundIdentity: ImprovementUploadConnectionIdentity {
        lock.lock()
        defer { lock.unlock() }
        return bound
    }

    func isStillBound() async -> Bool {
        guard let current = await currentIdentity() else { return false }
        return current == boundIdentity
    }

    /// Main-actor isolated so the "still bound" check and the start of `fetch` (which reads the saved session on
    /// the main actor) run without an actor hop in between when the live provider is main-actor bound.
    /// `fetch` itself must not save or clear credentials for a connection other than the one it started with
    /// (see `WebCDLSyncConnectionSettings.validOIDCAccessTokenForImprovementUpload`).
    @MainActor
    func boundAccessToken(fetch: @MainActor () async throws -> String?) async throws -> String? {
        guard await isStillBound() else { throw ImprovementUploadConnectionChangedError() }
        guard let token = try await fetch() else { return nil }
        let expected = boundIdentity
        // Per-send rebind check on the fetched token itself: its subject must give the bound capture identity.
        guard let boundCaptureIdentity = expected.captureIdentity,
              ImprovementCaptureIdentity.hash(
                  backendURL: expected.backendURL,
                  accessToken: token
              ) == boundCaptureIdentity else {
            throw ImprovementUploadConnectionChangedError()
        }
        guard let current = await currentIdentity(),
              current.backendURL == expected.backendURL,
              current.accountIdentifier == expected.accountIdentifier,
              let fingerprint = ImprovementUploadConnectionIdentity.fingerprint(ofAccessToken: token),
              current.sessionFingerprint == fingerprint else {
            throw ImprovementUploadConnectionChangedError()
        }
        lock.lock()
        bound = current
        lock.unlock()
        return token
    }
}
