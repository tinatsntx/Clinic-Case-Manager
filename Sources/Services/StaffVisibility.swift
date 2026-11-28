enum StaffVisibility: Equatable {
    case staff
    case engineering

    init(requiresSignIn: Bool, verifiedRole: String?) {
        // D14 preserves the full development UI on local-only phones.
        self = !requiresSignIn || verifiedRole == "admin" ? .engineering : .staff
    }

    var showsEngineering: Bool { self == .engineering }
}
