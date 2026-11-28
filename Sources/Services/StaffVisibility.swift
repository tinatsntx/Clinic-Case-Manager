enum StaffVisibility: Equatable {
    case staff
    case editingStaff
    case engineering

    init(requiresSignIn: Bool, verifiedRole: String?) {
        // D14 preserves the full development UI on local-only phones.
        if !requiresSignIn || verifiedRole == "admin" {
            self = .engineering
        } else if verifiedRole == "operator" {
            self = .editingStaff
        } else {
            self = .staff
        }
    }

    var showsEngineering: Bool { self == .engineering }
    var canResolveSyncConflicts: Bool { self != .staff }
}
