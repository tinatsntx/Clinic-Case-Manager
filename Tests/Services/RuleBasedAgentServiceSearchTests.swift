import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class RuleBasedAgentServiceSearchTests: XCTestCase {
    func testSearchCaseReturnsMatchingCDLRows() async throws {
        let container = try ModelContainer(
            for: Patient.self,
            TaskItem.self,
            CaseNote.self,
            Appointment.self,
            CDLCaseLog.self,
            DoctorContact.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let context = ModelContext(container)
        let service = RuleBasedAgentService()

        context.insert(
            CDLCaseLog(
                direction: "Outgoing",
                status: "at-CDL",
                provider: "Dr BV",
                patientId: "REDACTED",
                caseType: "Crown",
                docCaseId: "CN123456-1"
            )
        )
        try context.save()

        let reply = await service.respond(to: "search case CN123456-1", patients: [], in: context)
        XCTAssertTrue(reply.contains("CDL cases"))
        XCTAssertTrue(reply.contains("CN123456-1"))
    }

    func testSearchDoctorReturnsDoctorContacts() async throws {
        let container = try ModelContainer(
            for: Patient.self,
            TaskItem.self,
            CaseNote.self,
            Appointment.self,
            CDLCaseLog.self,
            DoctorContact.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let context = ModelContext(container)
        let service = RuleBasedAgentService()

        context.insert(DoctorContact(name: "Phu Tran", emailTo: "phu@example.com"))
        try context.save()

        let reply = await service.respond(to: "find doctor phu", patients: [], in: context)
        XCTAssertTrue(reply.contains("Doctors"))
        XCTAssertTrue(reply.contains("Phu Tran"))
    }
}
