import XCTest
@testable import ClinicCaseManagerAgent

final class LabSettingsServiceTests: XCTestCase {
    func testDoctorPanColorMappingsTrimAndDedupeByDoctor() {
        let mappings = LabSettingsService.sanitizedDoctorPanColorMappings([
            LabDoctorPanColorMapping(doctorName: "  Dr Tran  ", panColorName: " Blue "),
            LabDoctorPanColorMapping(doctorName: "DR TRAN", panColorName: " Navy blue "),
            LabDoctorPanColorMapping(doctorName: "Dr Naik", panColorName: " "),
            LabDoctorPanColorMapping(doctorName: " ", panColorName: "Green")
        ])

        XCTAssertEqual(mappings.count, 1)
        XCTAssertEqual(mappings.first?.doctorName, "DR TRAN")
        XCTAssertEqual(mappings.first?.panColorName, "Navy blue")
    }

    func testPanColorOptionsAreUniqueAndSortedForQuickLogPicker() {
        let options = LabSettingsService.panColorOptions(from: [
            LabDoctorPanColorMapping(doctorName: "Dr Tran", panColorName: "Blue"),
            LabDoctorPanColorMapping(doctorName: "Dr Naik", panColorName: "green"),
            LabDoctorPanColorMapping(doctorName: "Dr Cao", panColorName: " blue ")
        ])

        XCTAssertEqual(options, ["Blue", "green"])
    }

    func testDoctorNamesForPanColorReturnsAllMappedDoctors() {
        let doctors = LabSettingsService.doctorNames(
            forPanColorName: "blue",
            in: [
                LabDoctorPanColorMapping(doctorName: "Dr Tran", panColorName: "Blue"),
                LabDoctorPanColorMapping(doctorName: "Dr Naik", panColorName: "Green"),
                LabDoctorPanColorMapping(doctorName: "Dr Cao", panColorName: " BLUE ")
            ]
        )

        XCTAssertEqual(doctors, ["Dr Cao", "Dr Tran"])
    }
}
