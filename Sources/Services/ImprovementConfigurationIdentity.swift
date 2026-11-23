import Foundation
#if canImport(CryptoKit)
import CryptoKit
#endif

/// The account scope an applied improvement configuration belongs to.
///
/// Only a one-way SHA-256 digest is kept. The raw backend URL, account identifier, tenant and
/// subject are never persisted by the configuration store and never added to events.
struct ImprovementConfigurationIdentity: Equatable, Sendable {
    /// Lowercase hexadecimal SHA-256 digest.
    let hash: String
}

/// The current identity as seen by the configuration store.
enum ImprovementConfigurationIdentityReading: Equatable, Sendable {
    /// Connected with an OIDC session and a saved backend URL.
    case identity(ImprovementConfigurationIdentity)
    /// No OIDC session or no saved backend URL (for example, after disconnect). No account can
    /// own a server-derived configuration, so an account-scoped store resets any it holds,
    /// including one written before account scoping (no stored digest), and refuses to apply.
    case signedOut
    /// Identity storage could not be read (for example, the keychain before first unlock).
    /// The store neither resets nor applies while the identity is unknown.
    case unavailable
    /// The store is not account-scoped (unit tests and the in-memory fallback): it never resets
    /// for identity reasons and applies without a digest. Never returned by the live provider.
    case unscoped

    /// Used by stores that are not account-scoped (tests and the in-memory fallback).
    static let unscopedProvider: @Sendable () -> ImprovementConfigurationIdentityReading = { .unscoped }
}

/// The OIDC subject claims read, without verification, from an access-token JWT payload.
/// Verification is the backend's job; this is used only to scope local configuration.
struct ImprovementConfigurationOIDCSubject: Equatable, Sendable {
    enum Kind: String, Sendable {
        case objectId = "oid"
        case subject = "sub"
    }

    let kind: Kind
    let value: String
    /// The `tid` claim when present.
    let tenant: String?
}

enum ImprovementConfigurationIdentityBuilder {
    typealias DigestFunction = (Data) -> String

    static let domain = "ccm.improvementConfigurationIdentity.v1"
    /// Bounds local decoding of a token payload; the token itself is never stored here.
    static let maximumTokenPayloadCharacters = 16_384

    /// SHA-256 as lowercase hex. CryptoKit where available, otherwise the portable implementation
    /// (Linux test harness). Both produce identical digests.
    static let sha256Hex: DigestFunction = { data in
        #if canImport(CryptoKit)
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        #else
        return PortableSHA256.hexDigest(of: data)
        #endif
    }

    /// Builds the identity from SAVED settings values (never the editable text fields).
    ///
    /// - Returns: `.signedOut` when there is no saved backend URL or no OIDC access token.
    static func reading(
        savedBackendURL: String?,
        savedAccountIdentifier: String?,
        accessToken: String?,
        hasher: DigestFunction = sha256Hex
    ) -> ImprovementConfigurationIdentityReading {
        guard let backend = normalizedBackendURL(savedBackendURL) else { return .signedOut }
        guard let token = accessToken?.trimmingCharacters(in: .whitespacesAndNewlines), !token.isEmpty else {
            return .signedOut
        }
        let account = savedAccountIdentifier?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let subject = decodeOIDCSubject(fromAccessToken: token)

        // Each component is presence-marked and length-prefixed, so different inputs cannot
        // concatenate to the same material.
        let components: [String?] = [
            domain,
            backend,
            account,
            subject.map { $0.kind.rawValue },
            subject?.value,
            subject?.tenant
        ]
        let material = components.map { component -> String in
            guard let component else { return "-" }
            return "+\(component.utf8.count):\(component)"
        }.joined(separator: "|")
        return .identity(ImprovementConfigurationIdentity(hash: hasher(Data(material.utf8))))
    }

    /// Trims, lowercases scheme and host, drops query/fragment and trailing slashes.
    static func normalizedBackendURL(_ rawValue: String?) -> String? {
        guard let trimmed = rawValue?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
            return nil
        }
        guard var components = URLComponents(string: trimmed) else {
            return trimmed.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        }
        components.scheme = components.scheme?.lowercased()
        components.host = components.host?.lowercased()
        components.query = nil
        components.fragment = nil
        if components.path == "/" {
            components.path = ""
        }
        let normalized = components.string ?? trimmed
        return normalized.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }

    /// Decodes the JWT payload locally (no signature verification): `oid`, else `sub`, plus `tid`
    /// when present. Returns `nil` for anything that is not a decodable JWS compact token.
    static func decodeOIDCSubject(fromAccessToken token: String) -> ImprovementConfigurationOIDCSubject? {
        let parts = token.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3 else { return nil }
        var base64 = String(parts[1])
        guard !base64.isEmpty, base64.count <= maximumTokenPayloadCharacters else { return nil }
        base64 = base64
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        switch base64.count % 4 {
        case 0:
            break
        case 1:
            return nil
        default:
            base64 += String(repeating: "=", count: 4 - base64.count % 4)
        }
        guard let data = Data(base64Encoded: base64),
              let object = try? JSONSerialization.jsonObject(with: data),
              let claims = object as? [String: Any] else {
            return nil
        }
        let tenant = nonEmptyString(claims["tid"])
        if let oid = nonEmptyString(claims["oid"]) {
            return ImprovementConfigurationOIDCSubject(kind: .objectId, value: oid, tenant: tenant)
        }
        if let sub = nonEmptyString(claims["sub"]) {
            return ImprovementConfigurationOIDCSubject(kind: .subject, value: sub, tenant: tenant)
        }
        return nil
    }

    private static func nonEmptyString(_ value: Any?) -> String? {
        guard let string = value as? String else { return nil }
        let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }
}

#if canImport(Security)
extension ImprovementConfigurationIdentityBuilder {
    /// Reads only persisted values: the saved backend URL and account from `UserDefaults` and
    /// the OIDC session from the keychain. Never touches `WebCDLSyncConnectionSettings`'
    /// `@Published` state, so it is safe to call off the main actor.
    static func liveReading(
        defaults: UserDefaults = .standard,
        sessionStore: WebCDLSyncOIDCSessionStoring = WebCDLSyncOIDCKeychainSessionStore()
    ) -> ImprovementConfigurationIdentityReading {
        let session: WebCDLSyncOIDCTokenSession?
        do {
            session = try sessionStore.loadSession()
        } catch {
            // Keychain locked or unreadable: unknown, not signed out.
            return .unavailable
        }
        return reading(
            savedBackendURL: defaults.string(forKey: WebCDLSyncConnectionSettings.backendURLDefaultsKey),
            savedAccountIdentifier: defaults.string(forKey: WebCDLSyncConnectionSettings.accountIdentifierDefaultsKey),
            accessToken: session?.accessToken
        )
    }
}
#endif

/// Dependency-free SHA-256 (FIPS 180-4). Used where CryptoKit is unavailable (Linux test
/// harness); compiled everywhere so its output can be checked against CryptoKit on macOS.
enum PortableSHA256 {
    private static let roundConstants: [UInt32] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ]

    static func hexDigest(of data: Data) -> String {
        digest(of: data).map { String(format: "%02x", $0) }.joined()
    }

    static func digest(of data: Data) -> [UInt8] {
        var hash: [UInt32] = [
            0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
            0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
        ]
        var message = [UInt8](data)
        let bitLength = UInt64(message.count) &* 8
        message.append(0x80)
        while message.count % 64 != 56 {
            message.append(0)
        }
        for shift in stride(from: 56, through: 0, by: -8) {
            message.append(UInt8(truncatingIfNeeded: bitLength >> UInt64(shift)))
        }

        var schedule = [UInt32](repeating: 0, count: 64)
        for chunkStart in stride(from: 0, to: message.count, by: 64) {
            for index in 0..<16 {
                let byte = chunkStart + index * 4
                schedule[index] = UInt32(message[byte]) << 24 |
                    UInt32(message[byte + 1]) << 16 |
                    UInt32(message[byte + 2]) << 8 |
                    UInt32(message[byte + 3])
            }
            for index in 16..<64 {
                let s0 = rotateRight(schedule[index - 15], 7) ^ rotateRight(schedule[index - 15], 18) ^ (schedule[index - 15] >> 3)
                let s1 = rotateRight(schedule[index - 2], 17) ^ rotateRight(schedule[index - 2], 19) ^ (schedule[index - 2] >> 10)
                schedule[index] = schedule[index - 16] &+ s0 &+ schedule[index - 7] &+ s1
            }

            var a = hash[0], b = hash[1], c = hash[2], d = hash[3]
            var e = hash[4], f = hash[5], g = hash[6], h = hash[7]
            for index in 0..<64 {
                let sigma1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
                let choice = (e & f) ^ (~e & g)
                let temp1 = h &+ sigma1 &+ choice &+ roundConstants[index] &+ schedule[index]
                let sigma0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)
                let majority = (a & b) ^ (a & c) ^ (b & c)
                let temp2 = sigma0 &+ majority
                h = g
                g = f
                f = e
                e = d &+ temp1
                d = c
                c = b
                b = a
                a = temp1 &+ temp2
            }
            hash[0] = hash[0] &+ a
            hash[1] = hash[1] &+ b
            hash[2] = hash[2] &+ c
            hash[3] = hash[3] &+ d
            hash[4] = hash[4] &+ e
            hash[5] = hash[5] &+ f
            hash[6] = hash[6] &+ g
            hash[7] = hash[7] &+ h
        }

        var output: [UInt8] = []
        output.reserveCapacity(32)
        for word in hash {
            output.append(UInt8(truncatingIfNeeded: word >> 24))
            output.append(UInt8(truncatingIfNeeded: word >> 16))
            output.append(UInt8(truncatingIfNeeded: word >> 8))
            output.append(UInt8(truncatingIfNeeded: word))
        }
        return output
    }

    private static func rotateRight(_ value: UInt32, _ count: UInt32) -> UInt32 {
        (value >> count) | (value << (32 - count))
    }
}
