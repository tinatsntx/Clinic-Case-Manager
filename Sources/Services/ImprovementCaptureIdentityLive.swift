import Foundation

/// App-side reads of the saved web sync connection for capture-identity stamping. Kept apart from the pure logic in
/// `ImprovementCaptureIdentity.swift` because it touches the keychain-backed session store.
extension ImprovementCaptureIdentity {
    /// Hash of the saved backend URL, saved account identifier and saved Microsoft Entra session subject.
    ///
    /// Reads only `UserDefaults` and the keychain (no `@Published` state), so it is safe on any thread; the outbox
    /// calls it outside its lock when recording an event and when computing status. A keychain read failure, a
    /// missing session or an undecodable subject returns nil: the event is left unstamped (awaiting confirmation).
    static func savedConnectionHash(
        defaults: UserDefaults = .standard,
        sessionStore: WebCDLSyncOIDCSessionStoring = WebCDLSyncOIDCKeychainSessionStore()
    ) -> String? {
        savedConnectionAccount(defaults: defaults, sessionStore: sessionStore)?.identity
    }

    /// The capture identity and the sign-in name from the saved session's access token, read together from one
    /// keychain load so the confirmation can never pair one account's name with another account's identity.
    /// The editable "Local account label" is deliberately not used as the display (#162 round 3, P2).
    static func savedConnectionAccount(
        defaults: UserDefaults = .standard,
        sessionStore: WebCDLSyncOIDCSessionStoring = WebCDLSyncOIDCKeychainSessionStore()
    ) -> ImprovementCaptureAccount? {
        guard let backendURL = defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey),
              let accountIdentifier = defaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey),
              let session = try? sessionStore.loadSession() else {
            return nil
        }
        return account(backendURL: backendURL, accountIdentifier: accountIdentifier, accessToken: session.accessToken)
    }
}
