import XCTest
@testable import ClinicCaseManagerAgent

final class LabSettingsServiceTests: XCTestCase {
    func testTaskUnitsAndDefaultQuantitySurviveRoundTrip() throws {
        var task = LabTaskCatalogItem.builtIn(.pourUpCase)
        task.defaultWorkUnitLabel = "arches"
        task.defaultWorkUnitCount = 2
        let restored = try JSONDecoder().decode(LabTaskCatalogItem.self, from: JSONEncoder().encode(task))
        XCTAssertEqual(restored.defaultWorkUnitLabel, "arch")
        XCTAssertEqual(restored.defaultWorkUnitCount, 2)
        XCTAssertEqual(restored.sanitized().defaultWorkUnitCount, 2)
    }

    func testOlderTaskSettingsKeepOneUnitUntilUserChangesDefault() throws {
        let json = #"{"key":"pourUpCase","displayName":"Stone models","defaultTurnaroundDays":2,"defaultWorkUnitLabel":"arch","isBuiltIn":true}"#
        let restored = try JSONDecoder().decode(LabTaskCatalogItem.self, from: Data(json.utf8))
        XCTAssertEqual(restored.defaultWorkUnitLabel, "arch")
        XCTAssertEqual(restored.defaultWorkUnitCount, 1)
    }

    func testInvalidDefaultQuantitiesAreClamped() {
        var task = LabTaskCatalogItem.builtIn(.basePlate)
        task.defaultWorkUnitCount = 0
        XCTAssertEqual(task.sanitized().defaultWorkUnitCount, 1)
        task.defaultWorkUnitCount = 99
        XCTAssertEqual(task.sanitized().defaultWorkUnitCount, 24)
    }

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


extension LabSettingsServiceTests {
    func testPanColorPickerOptionsMergeStandardPaletteWithAliases() {
        let mappings = [LabDoctorPanColorMapping(doctorName: "Sample Alpha", panColorName: "Silver"), LabDoctorPanColorMapping(doctorName: "Sample Beta", panColorName: "Aqua"), LabDoctorPanColorMapping(doctorName: "Sample Gamma", panColorName: "Blue"), LabDoctorPanColorMapping(doctorName: "Sample Delta", panColorName: "Custom pan")]
        XCTAssertEqual(LabSettingsService.panColorPickerOptions(from: []), LabCasePanColorFamily.allCases.map(\.rawValue))
        XCTAssertEqual(LabSettingsService.panColorPickerOptions(from: mappings), ["Silver", "Red", "Orange", "Yellow", "Green", "Aqua", "Blue", "Purple", "Pink", "Black", "White", "Custom pan"])
    }
}
