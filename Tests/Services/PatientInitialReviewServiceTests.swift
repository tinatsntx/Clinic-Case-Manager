import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class PatientInitialReviewServiceTests: XCTestCase {
    func testListsDifferingCaseInitialsWithoutChangingStoredRecords() throws {
        let container = try ModelContainer(for: Patient.self, CDLCaseLog.self,
                                           configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let context = ModelContext(container)
        let patient = Patient(firstName: "S", lastName: "SYNTHETIC", last4: "9011")
        let cases = [makeCase("SYNTHETIC, S9011"), makeCase("SYNTHETIC, M9011"), makeCase("SYNTHETIC, S9011")]
        context.insert(patient)
        cases.forEach { context.insert($0) }
        try context.save()

        let findings = PatientInitialReviewService.findings(patients: [patient], cases: cases)

        XCTAssertEqual(findings.count, 1)
        XCTAssertEqual(findings.first?.id, patient.id)
        XCTAssertEqual(findings.first?.caseInitials, ["M", "S"])
        XCTAssertEqual(findings.first?.caseCount, 3)
        XCTAssertFalse(context.hasChanges)
        XCTAssertTrue(cases.allSatisfy { !$0.needsReview })
        XCTAssertEqual(patient.firstName, "S")
    }

    func testReportsSingleConflictingInitialButExcludesMatchingAndUnrelatedGroups() {
        let patient = Patient(firstName: "S", lastName: "SYNTHETIC", last4: "9011")
        let unrelated = [makeCase("SYNTHETIC, M9012"), makeCase("OTHER, M9011"), makeCase("SYNTHETIC 9011")]
        XCTAssertTrue(PatientInitialReviewService.findings(patients: [patient], cases: unrelated + [makeCase("SYNTHETIC, S9011")]).isEmpty)
        let findings = PatientInitialReviewService.findings(patients: [patient], cases: unrelated + [makeCase("SYNTHETIC, M9011")])
        XCTAssertEqual(findings.first?.caseInitials, ["M"])
        XCTAssertEqual(findings.first?.caseCount, 1)
    }

    private func makeCase(_ identity: String) -> CDLCaseLog {
        CDLCaseLog(direction: "Outgoing", status: "intake", provider: "Synthetic Provider",
                   patientId: identity, caseType: "Crown")
    }
}
