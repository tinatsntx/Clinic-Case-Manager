import XCTest
@testable import ClinicCaseManagerAgent

final class StaffVisibilityTests: XCTestCase {
    func testDecisionTable() {
        let cases: [(name: String, requiresSignIn: Bool, role: String?, expected: StaffVisibility)] = [
            ("local-only", false, nil, .engineering),
            ("connected admin", true, "admin", .engineering),
            ("connected operator", true, "operator", .staff),
            ("connected viewer", true, "viewer", .staff),
            ("connected with an unrecognized role", true, "unknown", .staff),
            ("connected before verification", true, nil, .staff)
        ]
        for entry in cases {
            XCTAssertEqual(
                StaffVisibility(requiresSignIn: entry.requiresSignIn, verifiedRole: entry.role),
                entry.expected,
                entry.name
            )
        }
    }
}
