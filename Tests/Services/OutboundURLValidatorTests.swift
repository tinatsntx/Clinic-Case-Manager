import XCTest
@testable import ClinicCaseManagerAgent

final class OutboundURLValidatorTests: XCTestCase {
    func testProductionHTTPSPolicyAllowsPublicHTTPSOnly() {
        XCTAssertNotNil(OutboundURLValidator.validatedURL(
            from: "https://sync.example.com/webhook",
            policy: .productionHTTPS
        ))
        XCTAssertNil(OutboundURLValidator.validatedURL(
            from: "http://sync.example.com/webhook",
            policy: .productionHTTPS
        ))
        XCTAssertNil(OutboundURLValidator.validatedURL(
            from: "https://token@example.com/webhook",
            policy: .productionHTTPS
        ))
    }

    func testProductionHTTPSPolicyBlocksLocalAndPrivateIPv4Forms() {
        let blockedHosts = [
            "localhost",
            "127.0.0.1",
            "0177.0.0.1",
            "0x7f.0.0.1",
            "2130706433",
            "10.0.0.8",
            "172.16.0.8",
            "192.168.1.8",
            "169.254.169.254",
            "100.64.0.1",
            "198.18.0.1",
            "203.0.113.10"
        ]

        for host in blockedHosts {
            XCTAssertNil(
                OutboundURLValidator.validatedURL(from: "https://\(host)/hook", policy: .productionHTTPS),
                "Expected \(host) to be blocked"
            )
        }
    }

    func testProductionHTTPSPolicyBlocksLocalAndReservedIPv6Forms() {
        let blockedURLs = [
            "https://[::1]/hook",
            "https://[::ffff:127.0.0.1]/hook",
            "https://[fc00::1]/hook",
            "https://[fd00:ec2::254]/hook",
            "https://[fe80::1]/hook",
            "https://[ff02::1]/hook",
            "https://[2001:db8::1]/hook"
        ]

        for value in blockedURLs {
            XCTAssertNil(
                OutboundURLValidator.validatedURL(from: value, policy: .productionHTTPS),
                "Expected \(value) to be blocked"
            )
        }
    }

    func testProductionHTTPSPolicyBlocksLocalDomains() {
        XCTAssertNil(OutboundURLValidator.validatedURL(
            from: "https://printer.local/hook",
            policy: .productionHTTPS
        ))
        XCTAssertNil(OutboundURLValidator.validatedURL(
            from: "https://dev.localhost/hook",
            policy: .productionHTTPS
        ))
    }

    func testAIProxyPolicyAllowsOnlyLocalHTTPForDevelopment() {
        XCTAssertNotNil(OutboundURLValidator.validatedURL(
            from: "http://localhost:8787/v1/cdl/extract-fields",
            policy: .aiProxy
        ))
        XCTAssertNotNil(OutboundURLValidator.validatedURL(
            from: "http://127.0.0.1:8787/v1/cdl/extract-fields",
            policy: .aiProxy
        ))
        XCTAssertNotNil(OutboundURLValidator.validatedURL(
            from: "http://[::1]:8787/v1/cdl/extract-fields",
            policy: .aiProxy
        ))
        XCTAssertNil(OutboundURLValidator.validatedURL(
            from: "http://192.168.1.50:8787/v1/cdl/extract-fields",
            policy: .aiProxy
        ))
        XCTAssertNil(OutboundURLValidator.validatedURL(
            from: "http://sync.example.com/v1/cdl/extract-fields",
            policy: .aiProxy
        ))
    }

    func testRedirectValidationUsesSamePolicy() {
        XCTAssertTrue(OutboundURLValidator.isAllowedRedirect(
            URL(string: "https://sync.example.com/next")!,
            policy: .productionHTTPS
        ))
        XCTAssertFalse(OutboundURLValidator.isAllowedRedirect(
            URL(string: "https://127.0.0.1/next")!,
            policy: .productionHTTPS
        ))
    }
}
