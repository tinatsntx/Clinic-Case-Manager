import Foundation

/// The web sync connection an improvement upload run was verified against.
///
/// Holds no token. `sessionFingerprint` is an in-process hash of the saved access token (`Hasher` is seeded per
/// process and is never persisted or sent), so a different sign-in can be detected without keeping the token.
struct ImprovementUploadConnectionIdentity: Equatable, Sendable {
    let backendURL: String
    let accountIdentifier: String
    let sessionFingerprint: Int?

    init(backendURL: String, accountIdentifier: String, accessToken: String?) {
        self.backendURL = backendURL
        self.accountIdentifier = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        self.sessionFingerprint = Self.fingerprint(ofAccessToken: accessToken)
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
///   changed, and after fetching accepts the token only if the saved session now holds exactly that token on the
///   same backend and account. That allows a refresh performed by `fetch` for this session (and rebinds to the
///   refreshed token), while any other change, including a refresh by another feature, stops the run safely.
final class ImprovementUploadConnectionBinding: @unchecked Sendable {
    /// Async so the live provider can read the SwiftUI-editable settings on the main actor
    /// (`await MainActor.run { ... }`) while the upload loop, batch encoding and outbox I/O stay off it.
    typealias IdentityProvider = () async -> ImprovementUploadConnectionIdentity?

    private let lock = NSLock()
    private let currentIdentity: IdentityProvider
    private var bound: ImprovementUploadConnectionIdentity

    private init(currentIdentity: @escaping IdentityProvider, bound: ImprovementUploadConnectionIdentity) {
        self.currentIdentity = currentIdentity
        self.bound = bound
    }

    /// Returns nil when there is no usable saved connection to bind to.
    static func capture(currentIdentity: @escaping IdentityProvider) async -> ImprovementUploadConnectionBinding? {
        guard let identity = await currentIdentity(), identity.sessionFingerprint != nil else { return nil }
        return ImprovementUploadConnectionBinding(currentIdentity: currentIdentity, bound: identity)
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
