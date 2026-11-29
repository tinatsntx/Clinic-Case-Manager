import CommonCrypto
import CryptoKit
import Foundation
import Security

struct BackupEncryption {
    static let version = 7
    static let fileExtension = "ccmbackup7"
    static let typeIdentifier = "com.tinatsntx.cliniccasemanageragent.encrypted-backup"
    static let headerFilename = "header.json"
    static let metadataEntry = "metadata.sealed"

    // OWASP's PBKDF2-HMAC-SHA256 work factor. One derivation per package.
    static let productionIterations: UInt32 = 600_000
    private static let maximumIterations: UInt32 = 5_000_000
    private static let saltLength = 16
    private static let keyLength = 32

    enum WorkFactor {
        case production
        #if DEBUG
        case testing
        #endif

        var iterations: UInt32 {
            switch self {
            case .production: return BackupEncryption.productionIterations
            #if DEBUG
            case .testing: return 1_000
            #endif
            }
        }
    }

    struct Header: Codable {
        let version: Int
        let kdf: String
        let iterations: UInt32
        let salt: Data
    }

    let headerData: Data
    private let key: SymmetricKey

    private init(headerData: Data, key: SymmetricKey) {
        self.headerData = headerData
        self.key = key
    }

    static func forExport(passphrase: String, workFactor: WorkFactor) throws -> Self {
        var salt = Data(count: saltLength)
        let status = salt.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) in
            SecRandomCopyBytes(kSecRandomDefault, saltLength, bytes.baseAddress!)
        }
        guard status == errSecSuccess else { throw AppBackupError.encryptionFailed }
        let header = Header(version: version, kdf: "PBKDF2-HMAC-SHA256", iterations: workFactor.iterations, salt: salt)
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let data = try encoder.encode(header)
        return try Self(headerData: data, key: deriveKey(passphrase: passphrase, header: header))
    }

    static func forRestore(headerData: Data, passphrase: String, workFactor: WorkFactor) throws -> Self {
        guard headerData.count <= 1_024 else { throw AppBackupError.encryptedBackupUnreadable }
        let header = try JSONDecoder().decode(Header.self, from: headerData)
        guard header.version == version else { throw AppBackupError.unsupportedSchema(header.version) }
        guard header.kdf == "PBKDF2-HMAC-SHA256",
              header.salt.count == saltLength,
              (workFactor.iterations...maximumIterations).contains(header.iterations) else {
            throw AppBackupError.encryptedBackupUnreadable
        }
        return try Self(headerData: headerData, key: deriveKey(passphrase: passphrase, header: header))
    }

    static func attachmentEntry(_ index: Int) -> String {
        "attachment-\(index).sealed"
    }

    func seal(_ data: Data, entry: String, path: String) throws -> Data {
        // CryptoKit generates a fresh random 96-bit nonce when none is supplied.
        let box = try AES.GCM.seal(data, using: key, authenticating: authenticatedData(entry: entry, path: path))
        guard let combined = box.combined else { throw AppBackupError.encryptionFailed }
        return combined
    }

    func open(_ data: Data, entry: String, path: String) throws -> Data {
        do {
            let box = try AES.GCM.SealedBox(combined: data)
            return try AES.GCM.open(box, using: key, authenticating: authenticatedData(entry: entry, path: path))
        } catch {
            throw AppBackupError.encryptedBackupUnreadable
        }
    }

    private func authenticatedData(entry: String, path: String) -> Data {
        // The fixed entry name and exact JSON header contain no literal NUL.
        // The header authenticates the version, KDF parameters and salt.
        var data = Data("ClinicCaseManager backup\0".utf8)
        data.append(headerData)
        data.append(contentsOf: "\0\(entry)\0\(path)".utf8)
        return data
    }

    private static func deriveKey(passphrase: String, header: Header) throws -> SymmetricKey {
        // PBKDF2 uses the UTF-8 bytes of the NFC form, so a passphrase that looks the same
        // derives the same key whether a keyboard, paste or password manager supplied it
        // precomposed or decomposed. Wipe these local buffers. Swift strings and
        // framework-owned copies do not offer guaranteed erasure.
        var password = Array(passphrase.precomposedStringWithCanonicalMapping.utf8CString)
        var derivedKey = Data(count: keyLength)
        defer {
            _ = password.withUnsafeMutableBytes { $0.initializeMemory(as: UInt8.self, repeating: 0) }
            derivedKey.resetBytes(in: 0..<keyLength)
        }
        let passwordLength = password.count - 1
        let status = password.withUnsafeBufferPointer { passwordBytes in
            header.salt.withUnsafeBytes { (saltBytes: UnsafeRawBufferPointer) in
                derivedKey.withUnsafeMutableBytes { (keyBytes: UnsafeMutableRawBufferPointer) in
                    CCKeyDerivationPBKDF(
                        CCPBKDFAlgorithm(kCCPBKDF2),
                        passwordBytes.baseAddress, passwordLength,
                        saltBytes.bindMemory(to: UInt8.self).baseAddress, saltBytes.count,
                        CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), header.iterations,
                        keyBytes.bindMemory(to: UInt8.self).baseAddress, keyLength
                    )
                }
            }
        }
        guard status == kCCSuccess else { throw AppBackupError.encryptionFailed }
        return SymmetricKey(data: derivedKey)
    }
}
