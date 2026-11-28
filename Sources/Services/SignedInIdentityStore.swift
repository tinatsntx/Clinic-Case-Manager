import Foundation

struct CaseLabAuditActor: Equatable {
    let id: String?
    let name: String
}

/// Attribution comes from the verified staff record returned by /v1/me.
struct SignedInIdentityStore {
    static let editingDeniedMessage = "Sign in under Settings > Web Sync to change cases or lab work on this iPhone."

    let actor: CaseLabAuditActor

    init?(_ backendActor: WebCDLSyncAuthenticatedActor) {
        let id = backendActor.id.trimmingCharacters(in: .whitespacesAndNewlines)
        let names = [backendActor.displayName, backendActor.email]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
        guard !id.isEmpty, ["operator", "admin"].contains(backendActor.role) else { return nil }
        let fallback = "\(backendActor.role) · \(id.suffix(6))"
        actor = CaseLabAuditActor(id: id, name: names.first(where: { !$0.isEmpty }) ?? fallback)
    }
}
