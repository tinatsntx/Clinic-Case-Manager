import Foundation

struct CaseLabAuditActor: Equatable {
    let id: String?
    let name: String
}

/// The verified person is scoped to the same connection and verification
/// lifetime as the existing /v1/me lookup. No patient data informs attribution.
struct SignedInIdentityStore {
    static let editingDeniedMessage = "Sign in under Settings > Web Sync to change cases or lab work on this iPhone."

    let actor: CaseLabAuditActor
    let usesOIDC: Bool

    init?(_ backendActor: WebCDLSyncAuthenticatedActor) {
        let id = backendActor.id.trimmingCharacters(in: .whitespacesAndNewlines)
        let names = [backendActor.displayName, backendActor.email]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
        guard !id.isEmpty, let name = names.first(where: { !$0.isEmpty }) else { return nil }
        actor = CaseLabAuditActor(id: id, name: name)
        usesOIDC = backendActor.authMode == "oidc"
    }
}
