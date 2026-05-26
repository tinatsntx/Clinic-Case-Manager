import Foundation
import Network

struct OutboundURLValidationPolicy {
    let allowedSchemes: Set<String>
    let allowLocalDevelopmentHosts: Bool

    static let productionHTTPS = OutboundURLValidationPolicy(
        allowedSchemes: ["https"],
        allowLocalDevelopmentHosts: false
    )

    static let aiProxy = OutboundURLValidationPolicy(
        allowedSchemes: ["http", "https"],
        allowLocalDevelopmentHosts: true
    )
}

enum OutboundURLValidator {
    static func validatedURL(from rawValue: String, policy: OutboundURLValidationPolicy) -> URL? {
        let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let components = URLComponents(string: trimmed),
              let scheme = components.scheme?.lowercased(),
              policy.allowedSchemes.contains(scheme),
              let host = components.host,
              !host.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              components.user == nil,
              components.password == nil else {
            return nil
        }

        if scheme == "http", !isLocalDevelopmentHost(host) {
            return nil
        }

        guard isAllowedHost(host, allowLocalDevelopmentHosts: policy.allowLocalDevelopmentHosts) else {
            return nil
        }

        return components.url
    }

    static func isAllowedRedirect(_ url: URL, policy: OutboundURLValidationPolicy) -> Bool {
        validatedURL(from: url.absoluteString, policy: policy) != nil
    }

    static func isLocalDevelopmentHost(_ host: String) -> Bool {
        let normalized = normalizedHost(host)
        if normalized == "localhost" || normalized.hasSuffix(".localhost") {
            return true
        }
        if let ipv4 = parseIPv4Address(normalized) {
            return isLoopbackIPv4(ipv4)
        }
        if let ipv6 = parseIPv6Address(normalized) {
            return isLoopbackIPv6(ipv6) || ipv4MappedAddress(from: ipv6).map(isLoopbackIPv4) == true
        }
        return false
    }

    private static func isAllowedHost(_ host: String, allowLocalDevelopmentHosts: Bool) -> Bool {
        let normalized = normalizedHost(host)
        guard !normalized.isEmpty else { return false }

        if normalized == "localhost" || normalized.hasSuffix(".localhost") {
            return allowLocalDevelopmentHosts
        }

        if normalized.hasSuffix(".local") {
            return false
        }

        if let ipv4 = parseIPv4Address(normalized) {
            if allowLocalDevelopmentHosts, isLoopbackIPv4(ipv4) {
                return true
            }
            return !isBlockedIPv4(ipv4)
        }

        if let ipv6 = parseIPv6Address(normalized) {
            if let mapped = ipv4MappedAddress(from: ipv6) {
                if allowLocalDevelopmentHosts, isLoopbackIPv4(mapped) {
                    return true
                }
                return !isBlockedIPv4(mapped)
            }
            if allowLocalDevelopmentHosts, isLoopbackIPv6(ipv6) {
                return true
            }
            return !isBlockedIPv6(ipv6)
        }

        return true
    }

    private static func normalizedHost(_ host: String) -> String {
        let trimmed = host
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
            .lowercased()
        let withoutZone = trimmed.split(separator: "%", maxSplits: 1).first.map(String.init) ?? trimmed
        return withoutZone.hasSuffix(".") ? String(withoutZone.dropLast()) : withoutZone
    }

    private static func parseIPv4Address(_ host: String) -> [UInt8]? {
        let parts = host.split(separator: ".", omittingEmptySubsequences: false).map(String.init)
        guard (1...4).contains(parts.count), parts.allSatisfy({ !$0.isEmpty }) else { return nil }
        let values = parts.compactMap(parseIPv4Part)
        guard values.count == parts.count else { return nil }

        let address: UInt64
        switch values.count {
        case 1:
            guard values[0] <= 0xffff_ffff else { return nil }
            address = values[0]
        case 2:
            guard values[0] <= 0xff, values[1] <= 0x00ff_ffff else { return nil }
            address = (values[0] << 24) | values[1]
        case 3:
            guard values[0] <= 0xff, values[1] <= 0xff, values[2] <= 0xffff else { return nil }
            address = (values[0] << 24) | (values[1] << 16) | values[2]
        case 4:
            guard values.allSatisfy({ $0 <= 0xff }) else { return nil }
            address = (values[0] << 24) | (values[1] << 16) | (values[2] << 8) | values[3]
        default:
            return nil
        }

        return [
            UInt8((address >> 24) & 0xff),
            UInt8((address >> 16) & 0xff),
            UInt8((address >> 8) & 0xff),
            UInt8(address & 0xff)
        ]
    }

    private static func parseIPv4Part(_ value: String) -> UInt64? {
        let lower = value.lowercased()
        let radix: Int
        let digits: Substring

        if lower.hasPrefix("0x") {
            radix = 16
            digits = lower.dropFirst(2)
        } else if lower.count > 1, lower.hasPrefix("0") {
            radix = 8
            digits = lower.dropFirst()
        } else {
            radix = 10
            digits = Substring(lower)
        }

        guard !digits.isEmpty else { return nil }
        return UInt64(digits, radix: radix)
    }

    private static func parseIPv6Address(_ host: String) -> [UInt8]? {
        guard let address = IPv6Address(host) else { return nil }
        return Array(address.rawValue)
    }

    private static func ipv4MappedAddress(from ipv6: [UInt8]) -> [UInt8]? {
        guard ipv6.count == 16,
              ipv6[0..<10].allSatisfy({ $0 == 0 }),
              ipv6[10] == 0xff,
              ipv6[11] == 0xff else {
            return nil
        }
        return Array(ipv6[12..<16])
    }

    private static func isLoopbackIPv4(_ bytes: [UInt8]) -> Bool {
        bytes.count == 4 && bytes[0] == 127
    }

    private static func isLoopbackIPv6(_ bytes: [UInt8]) -> Bool {
        bytes.count == 16 && bytes[0..<15].allSatisfy { $0 == 0 } && bytes[15] == 1
    }

    private static func isBlockedIPv4(_ bytes: [UInt8]) -> Bool {
        guard bytes.count == 4 else { return true }
        switch (bytes[0], bytes[1]) {
        case (0, _), (10, _), (127, _), (169, 254):
            return true
        case (100, 64...127):
            return true
        case (172, 16...31):
            return true
        case (192, 0), (192, 168), (192, 88), (192, 0...2):
            return true
        case (198, 18...19), (198, 51):
            return true
        case (203, 0):
            return bytes[2] == 113
        case (224...255, _):
            return true
        default:
            return false
        }
    }

    private static func isBlockedIPv6(_ bytes: [UInt8]) -> Bool {
        guard bytes.count == 16 else { return true }
        if bytes.allSatisfy({ $0 == 0 }) { return true }
        if isLoopbackIPv6(bytes) { return true }
        if bytes[0] & 0xfe == 0xfc { return true }
        if bytes[0] == 0xfe && (bytes[1] & 0xc0) == 0x80 { return true }
        if bytes[0] == 0xff { return true }
        if bytes[0] == 0x20 && bytes[1] == 0x01 && bytes[2] == 0x0d && bytes[3] == 0xb8 { return true }
        if bytes[0] == 0x20 && bytes[1] == 0x02 { return true }
        return false
    }
}
