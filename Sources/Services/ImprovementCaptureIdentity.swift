import Foundation
#if canImport(CryptoKit)
import CryptoKit
#endif

/// The account subject read from a Microsoft Entra access token, for local queue binding only.
struct ImprovementTokenSubject: Equatable, Sendable {
    /// "oid" (Entra object ID) or "sub".
    let kind: String
    let value: String
    /// Entra tenant ID (`tid`), when present.
    let tenant: String?
}

/// Reads the subject claims from a JWT access token payload without verifying it.
///
/// This is only used to bind locally queued improvement events to the account that recorded them. Authorization is
/// still enforced by the backend, which verifies every token's signature, issuer and audience. An encrypted token
/// (5-part JWE), an opaque token or a malformed payload returns nil, so the identity is unavailable and nothing is
/// uploaded (fail safe).
enum ImprovementJWTSubjectDecoder {
    static func subject(fromAccessToken accessToken: String?) -> ImprovementTokenSubject? {
        guard let object = payloadClaims(fromAccessToken: accessToken) else { return nil }
        func claim(_ name: String) -> String? { stringClaim(name, in: object) }
        let tenant = claim("tid")
        if let oid = claim("oid") {
            return ImprovementTokenSubject(kind: "oid", value: oid, tenant: tenant)
        }
        if let sub = claim("sub") {
            return ImprovementTokenSubject(kind: "sub", value: sub, tenant: tenant)
        }
        return nil
    }

    /// The sign-in name carried by the same access token (`preferred_username`, else `upn`, else `email`), shown on
    /// this device only in the earlier-events confirmation. Never stored or uploaded. Nil when none is present.
    ///
    /// Unlike the saved "Local account label", which the user can edit, this comes from the token whose subject the
    /// capture identity is bound to, so it names the account the backend will attribute the upload to.
    static func accountDisplay(fromAccessToken accessToken: String?) -> String? {
        guard let object = payloadClaims(fromAccessToken: accessToken) else { return nil }
        for name in ["preferred_username", "upn", "email"] {
            if let value = stringClaim(name, in: object) { return value }
        }
        return nil
    }

    private static func payloadClaims(fromAccessToken accessToken: String?) -> [String: Any]? {
        guard let token = accessToken?.trimmingCharacters(in: .whitespacesAndNewlines), !token.isEmpty else {
            return nil
        }
        let segments = token.split(separator: ".", omittingEmptySubsequences: false)
        guard segments.count == 3, !segments[1].isEmpty,
              let payload = base64URLDecoded(String(segments[1])) else {
            return nil
        }
        return (try? JSONSerialization.jsonObject(with: payload)) as? [String: Any]
    }

    private static func stringClaim(_ name: String, in object: [String: Any]) -> String? {
        guard let value = (object[name] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
              !value.isEmpty else { return nil }
        return value
    }

    static func base64URLDecoded(_ segment: String) -> Data? {
        var base64 = segment.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        switch base64.count % 4 {
        case 0: break
        case 2: base64 += "=="
        case 3: base64 += "="
        default: return nil
        }
        return Data(base64Encoded: base64)
    }
}

/// SHA-256 as lowercase hex. Uses CryptoKit where available; `portableHexDigest` is a plain-Swift implementation
/// that is always compiled (so it is tested against CryptoKit on Apple platforms) and used where CryptoKit is absent.
enum ImprovementSHA256 {
    static func hexDigest(_ data: Data) -> String {
        #if canImport(CryptoKit)
        return SHA256.hash(data: data).map { hexByte($0) }.joined()
        #else
        return portableHexDigest(data)
        #endif
    }

    static func portableHexDigest(_ data: Data) -> String {
        var hash: [UInt32] = [
            0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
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

        var words = [UInt32](repeating: 0, count: 64)
        for chunkStart in stride(from: 0, to: message.count, by: 64) {
            for index in 0..<16 {
                let base = chunkStart + index * 4
                var word = UInt32(message[base]) << 24
                word |= UInt32(message[base + 1]) << 16
                word |= UInt32(message[base + 2]) << 8
                word |= UInt32(message[base + 3])
                words[index] = word
            }
            for index in 16..<64 {
                let w15 = words[index - 15]
                let w2 = words[index - 2]
                let s0 = rotateRight(w15, 7) ^ rotateRight(w15, 18) ^ (w15 >> 3)
                let s1 = rotateRight(w2, 17) ^ rotateRight(w2, 19) ^ (w2 >> 10)
                words[index] = words[index - 16] &+ s0 &+ words[index - 7] &+ s1
            }

            var a = hash[0], b = hash[1], c = hash[2], d = hash[3]
            var e = hash[4], f = hash[5], g = hash[6], h = hash[7]
            for index in 0..<64 {
                let sigma1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)
                let choice = (e & f) ^ (~e & g)
                var temp1 = h &+ sigma1
                temp1 = temp1 &+ choice
                temp1 = temp1 &+ roundConstants[index]
                temp1 = temp1 &+ words[index]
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

        var hex = ""
        hex.reserveCapacity(64)
        for word in hash {
            for shift in stride(from: 24, through: 0, by: -8) {
                hex += hexByte(UInt8(truncatingIfNeeded: word >> UInt32(shift)))
            }
        }
        return hex
    }

    private static func rotateRight(_ value: UInt32, _ count: UInt32) -> UInt32 {
        (value >> count) | (value << (32 - count))
    }

    private static let hexDigits = Array("0123456789abcdef")

    private static func hexByte(_ byte: UInt8) -> String {
        String([hexDigits[Int(byte >> 4)], hexDigits[Int(byte & 0x0f)]])
    }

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
}

/// Local capture identity: which saved web sync connection (normalized backend + Entra tenant + subject) recorded
/// an improvement event.
///
/// - Stored only on this device, in the outbox's side map; never part of `ImprovementEventEnvelopeV1`, a batch,
///   or any request.
/// - Stable across access-token refreshes (the subject and tenant do not change), different for another backend or
///   another Entra user.
/// - Built only from stable values. The saved "Local account label" (`WebCDLSyncConnectionSettings.accountIdentifier`)
///   is user-editable, so it is deliberately NOT an input (#162 round 6, Riley P3): editing and re-saving it must
///   not move queued events into "held from another account". No stable, non-editable account ID exists today.
/// - Domain `v2` (round 6) replaced `v1`, which also hashed the editable label. A v1 stamp cannot be recomputed
///   without the label it was made with, so it never equals a v2 identity: events stamped by a pre-round-6 build of
///   this draft PR show as "held from another account". They are kept (never deleted) and leave only via upload by a
///   matching identity (none) or the confirmed opt-out. Stamping has not shipped outside #162 builds.
enum ImprovementCaptureIdentity {
    static let domain = "ccm.improvement-capture-identity.v2"

    /// Nil when the backend is empty or the token's subject cannot be read: the identity is then unavailable, so
    /// events are not stamped (they await confirmation) and nothing is uploaded.
    static func hash(
        backendURL: String,
        accessToken: String?,
        sha256: (Data) -> String = ImprovementSHA256.hexDigest
    ) -> String? {
        let backend = normalizedBackendURL(backendURL)
        guard !backend.isEmpty,
              let subject = ImprovementJWTSubjectDecoder.subject(fromAccessToken: accessToken) else {
            return nil
        }
        // Length-prefixed fields so no combination of values can collide with another.
        let fields = [domain, backend, subject.tenant ?? "", "\(subject.kind):\(subject.value)"]
        let input = fields.map { "\($0.utf8.count):\($0)" }.joined(separator: "\n")
        return sha256(Data(input.utf8))
    }

    /// Lowercases only the scheme and host (both case-insensitive), keeping the path exactly as written: the HTTP
    /// client preserves the path prefix, so `/ClinicA` and `/clinica` may be different deployments on one host.
    /// Surrounding whitespace and trailing slashes are dropped.
    static func normalizedBackendURL(_ backendURL: String) -> String {
        var value = backendURL.trimmingCharacters(in: .whitespacesAndNewlines)
        while value.hasSuffix("/") {
            value.removeLast()
        }
        guard let schemeSeparator = value.range(of: "://") else { return value }
        let scheme = String(value[..<schemeSeparator.lowerBound]).lowercased()
        let afterScheme = value[schemeSeparator.upperBound...]
        let authorityEnd = afterScheme.firstIndex(where: { "/?#".contains($0) }) ?? afterScheme.endIndex
        let authority = afterScheme[..<authorityEnd]
        // Keep any userinfo as written; lowercase host and port only.
        let hostStart = authority.lastIndex(of: "@").map { authority.index(after: $0) } ?? authority.startIndex
        let userInfo = String(authority[..<hostStart])
        let host = String(authority[hostStart...]).lowercased()
        let remainder = String(afterScheme[authorityEnd...])
        return scheme + "://" + userInfo + host + remainder
    }
}

/// The account a legacy-event confirmation names, derived from one saved session read: the capture identity and the
/// sign-in name from the same access token. The editable local account label is never used as the display.
struct ImprovementCaptureAccount: Equatable, Sendable {
    let identity: String
    let accountDisplay: String
}

extension ImprovementCaptureIdentity {
    static let genericAccountDisplay = "your signed-in Microsoft account"

    /// Nil when the capture identity is unavailable. `accountDisplay` comes from the token's sign-in name claims,
    /// else the generic text.
    static func account(
        backendURL: String,
        accessToken: String?,
        sha256: (Data) -> String = ImprovementSHA256.hexDigest
    ) -> ImprovementCaptureAccount? {
        guard let identity = hash(
            backendURL: backendURL,
            accessToken: accessToken,
            sha256: sha256
        ) else {
            return nil
        }
        return ImprovementCaptureAccount(
            identity: identity,
            accountDisplay: ImprovementJWTSubjectDecoder.accountDisplay(fromAccessToken: accessToken) ?? genericAccountDisplay
        )
    }

    /// Re-derived when the user taps confirm: stamping is allowed only if the account is still the one shown.
    static func confirmationStillValid(shown: ImprovementCaptureAccount, current: ImprovementCaptureAccount?) -> Bool {
        current?.identity == shown.identity
    }
}
