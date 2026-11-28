import Foundation

enum AuditHistoryFile {
    static func hasQuarantinedHistory(for url: URL) -> Bool {
        let names = try? FileManager.default.contentsOfDirectory(atPath: url.deletingLastPathComponent().path)
        let prefix = quarantinePrefix(for: url)
        return names?.contains { $0.hasPrefix(prefix) && $0.hasSuffix(".json") } ?? false
    }

    private static func quarantinePrefix(for url: URL) -> String {
        "\(url.deletingPathExtension().lastPathComponent).quarantine-"
    }

    static func read<Event: Decodable>(
        _: Event.Type,
        at url: URL,
        quarantineUnreadable: Bool = false
    ) throws -> [Event] {
        do {
            return try JSONDecoder().decode([Event].self, from: Data(contentsOf: url))
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            return []
        } catch {
            guard quarantineUnreadable else { throw error }
            let timestamp = ISO8601DateFormatter().string(from: .now).replacingOccurrences(of: ":", with: "-")
            let quarantineURL = url.deletingLastPathComponent().appendingPathComponent(
                "\(quarantinePrefix(for: url))\(timestamp)-\(UUID().uuidString).json"
            )
            try FileManager.default.moveItem(at: url, to: quarantineURL)
            return []
        }
    }
}

@propertyWrapper
struct BackupAuditTimestamp: Codable {
    static let formatterKey = CodingUserInfoKey(rawValue: "backupAuditTimestamp.formatter")!

    var wrappedValue: Date

    static func makeFormatter() -> ISO8601DateFormatter {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }

    init(wrappedValue: Date) {
        self.wrappedValue = wrappedValue
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let formatter = decoder.userInfo[Self.formatterKey] as? ISO8601DateFormatter {
            let timestamp = try container.decode(String.self)
            if let date = formatter.date(from: timestamp) {
                wrappedValue = date
                return
            }
        }
        // Earlier v6 backups use the outer decoder's whole-second ISO 8601 strategy.
        wrappedValue = try container.decode(Date.self)
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        if let formatter = encoder.userInfo[Self.formatterKey] as? ISO8601DateFormatter {
            try container.encode(formatter.string(from: wrappedValue))
        } else {
            // The live audit log uses the surrounding encoder's existing Date strategy.
            try container.encode(wrappedValue)
        }
    }
}
