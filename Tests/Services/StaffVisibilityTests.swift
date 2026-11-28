import XCTest
@testable import ClinicCaseManagerAgent

final class StaffVisibilityTests: XCTestCase {
    func testDecisionTable() {
        let cases: [(name: String, requiresSignIn: Bool, role: String?, showsEngineering: Bool, canResolve: Bool)] = [
            ("local-only", false, nil, true, true),
            ("connected admin", true, "admin", true, true),
            ("connected operator", true, "operator", false, true),
            ("connected viewer", true, "viewer", false, false),
            ("connected with an unrecognized role", true, "unknown", false, false),
            ("connected before verification", true, nil, false, false)
        ]
        for entry in cases {
            let visibility = StaffVisibility(requiresSignIn: entry.requiresSignIn, verifiedRole: entry.role)
            XCTAssertEqual(visibility.showsEngineering, entry.showsEngineering, entry.name)
            XCTAssertEqual(visibility.canResolveSyncConflicts, entry.canResolve, entry.name)
        }
    }
}
