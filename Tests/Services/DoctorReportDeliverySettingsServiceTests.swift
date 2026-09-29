import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorReportDeliverySettingsServiceTests: XCTestCase {
    var userDefaults: UserDefaults!
    var suiteName: String!

    override func setUp() {
        super.setUp()
        suiteName = UUID().uuidString
        userDefaults = UserDefaults(suiteName: suiteName)
    }

    override func tearDown() {
        userDefaults.removePersistentDomain(forName: suiteName)
        userDefaults = nil
        suiteName = nil
        super.tearDown()
    }

    func testInit_WithEmptyStoredValue_UsesDefaultAddress() {
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        XCTAssertEqual(service.fromAddress, DoctorReportDeliverySettingsService.defaultFromAddress)
    }

    func testInit_WithExistingStoredValue_LoadsCorrectly() {
        userDefaults.set("custom@example.com", forKey: "DoctorDailyReportFromAddress")

        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        XCTAssertEqual(service.fromAddress, "custom@example.com")
    }

    func testSaveSettings_WithValidAddress_SavesTrimmedAddress() {
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        service.fromAddress = "  valid@example.com  "
        service.saveSettings()

        XCTAssertEqual(service.fromAddress, "valid@example.com")
        XCTAssertEqual(userDefaults.string(forKey: "DoctorDailyReportFromAddress"), "valid@example.com")
    }

    func testSaveSettings_WithEmptyAddress_SavesDefaultAddress() {
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        service.fromAddress = "   "
        service.saveSettings()

        XCTAssertEqual(service.fromAddress, DoctorReportDeliverySettingsService.defaultFromAddress)
        XCTAssertEqual(userDefaults.string(forKey: "DoctorDailyReportFromAddress"), DoctorReportDeliverySettingsService.defaultFromAddress)
    }

    func testResolvedFromAddress_WithValidAddress_ReturnsTrimmedAddress() {
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        service.fromAddress = "  my.email@example.com  "

        XCTAssertEqual(service.resolvedFromAddress(), "my.email@example.com")
    }

    func testResolvedFromAddress_WithEmptyAddress_ReturnsDefaultAddress() {
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        service.fromAddress = "    "

        XCTAssertEqual(service.resolvedFromAddress(), DoctorReportDeliverySettingsService.defaultFromAddress)
    }

    func testResolvedSelfRecipientAddress_WithValidEmailNotDefault_ReturnsTrimmedEmail() {
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        service.fromAddress = "  doctor@example.com  "

        XCTAssertEqual(service.resolvedSelfRecipientAddress(), "doctor@example.com")
    }

    func testResolvedSelfRecipientAddress_WithDefaultAddress_ReturnsNil() {
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        service.fromAddress = DoctorReportDeliverySettingsService.defaultFromAddress

        XCTAssertNil(service.resolvedSelfRecipientAddress())
    }

    func testIncludeCasePhotos_DefaultsOffWithNoEnabledDate() {
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)

        XCTAssertFalse(service.includeCasePhotos)
        XCTAssertNil(service.casePhotosFirstEnabledAt)
    }

    func testIncludeCasePhotos_KeepsFirstEnabledDateAcrossToggles() {
        let firstEnabled = Date(timeIntervalSince1970: 1_790_000_000)
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)

        service.setIncludeCasePhotos(true, now: firstEnabled)
        service.setIncludeCasePhotos(false, now: firstEnabled.addingTimeInterval(3_600))
        service.setIncludeCasePhotos(true, now: firstEnabled.addingTimeInterval(86_400))

        let reloaded = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        XCTAssertTrue(reloaded.includeCasePhotos)
        XCTAssertEqual(reloaded.casePhotosFirstEnabledAt, firstEnabled)
    }

    func testResolvedSelfRecipientAddress_WithInvalidEmail_ReturnsNil() {
        let service = DoctorReportDeliverySettingsService(userDefaults: userDefaults)
        service.fromAddress = "not-an-email"

        XCTAssertNil(service.resolvedSelfRecipientAddress())
    }
}
