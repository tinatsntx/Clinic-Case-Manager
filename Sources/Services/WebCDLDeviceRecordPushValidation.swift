import Foundation
import Network

// Mirrors the variable fields in the three strict phone push schemas. The batch
// builders supply matching UUIDs, the contract/type/source literals, and null
// for deletedAt, lastSyncedAt, updatedByUserId and conflict.
enum WebCDLDeviceRecordPushValidation {
    static let maxInt = Int(Int32.max)

    // ECMAScript String.trim() and Zod's UTF-16 string length.
    private static let trimCharacters = CharacterSet(charactersIn:
        "\u{0009}\u{000A}\u{000B}\u{000C}\u{000D}\u{0020}\u{00A0}\u{1680}" +
        "\u{2000}\u{2001}\u{2002}\u{2003}\u{2004}\u{2005}\u{2006}\u{2007}\u{2008}\u{2009}\u{200A}" +
        "\u{2028}\u{2029}\u{202F}\u{205F}\u{3000}\u{FEFF}"
    )
    private static let urlPadding = CharacterSet(charactersIn:
        (0...32).compactMap { Unicode.Scalar($0).map { String($0) } }.joined()
    )

    static func trimmed(_ value: String) -> String {
        value.trimmingCharacters(in: trimCharacters)
    }

    static func textLength(_ value: String) -> Int { trimmed(value).utf16.count }

    static func invalidDates(_ fields: [(String, String?)]) -> [String] {
        fields.compactMap { field, value in
            guard let value else { return nil }
            // The builders use the ISO formatter, which can also emit a year
            // wider than four digits. The server requires YYYY-MM-DDT.
            return value.range(of: #"^[0-9]{4}-[0-9]{2}-[0-9]{2}T"#, options: .regularExpression) == nil
                ? field : nil
        }
    }

    static func isHTTPSURL(_ value: String) -> Bool {
        let url = trimmed(value)
        guard url.utf16.count <= 500 else { return false }
        // HTTPS is a special scheme in the clinic's URL parser. Normalize its
        // legacy slash forms for comparison, without rewriting the payload.
        let cleaned = url.trimmingCharacters(in: urlPadding)
            .filter { $0 != "\t" && $0 != "\r" && $0 != "\n" && $0 != "\r\n" }
        guard cleaned.lowercased().hasPrefix("https:") else { return false }
        let address = cleaned.dropFirst(6).drop(while: { $0 == "/" || $0 == "\\" })
        let boundary = address.firstIndex(where: { $0 == "/" || $0 == "\\" || $0 == "?" || $0 == "#" }) ?? address.endIndex
        guard let components = URLComponents(string: "https://" + String(address[..<boundary])),
              components.url != nil, let host = components.host, !host.isEmpty,
              !host.unicodeScalars.contains(where: {
                  $0.value <= 0x20 || $0.value == 0x7F || "#%/<>?@\\^`|".unicodeScalars.contains($0)
              }) else { return false }
        if host.hasPrefix("[") && host.hasSuffix("]") {
            guard IPv6Address(String(host.dropFirst().dropLast())) != nil else { return false }
        } else if host.contains(":") {
            guard IPv6Address(host) != nil else { return false }
        } else {
            guard validNumericHost(host) else { return false }
        }
        return components.port.map { (0...65535).contains($0) } ?? (components.rangeOfPort?.isEmpty ?? true)
    }

    private static func validNumericHost(_ host: String) -> Bool {
        let domain = host.hasSuffix(".") ? host.dropLast() : host[...]
        let parts = domain.split(separator: ".", omittingEmptySubsequences: false)
        guard let last = parts.last, !last.isEmpty else { return true }
        let hex = last.lowercased().hasPrefix("0x")
        let digits = hex ? last.dropFirst(2) : last
        let alphabet = hex ? "0123456789abcdefABCDEF" : "0123456789"
        guard digits.utf8.allSatisfy({ alphabet.utf8.contains($0) }) else { return true }

        // A numeric end label makes the entire host an IPv4 address in the
        // clinic parser. Check its one-to-four decimal, octal or hex pieces.
        guard (1...4).contains(parts.count) else { return false }
        for (index, part) in parts.enumerated() {
            guard !part.isEmpty, part.utf8.allSatisfy({ alphabetByte in
                "0123456789abcdefABCDEFxX".utf8.contains(alphabetByte)
            }) else { return false }
            let isHex = part.lowercased().hasPrefix("0x")
            let isOctal = !isHex && part.count > 1 && part.hasPrefix("0")
            let number = part.dropFirst(isHex ? 2 : isOctal ? 1 : 0)
            let limit: UInt64 = index == parts.count - 1 ? 1 << (8 * (5 - parts.count)) : 256
            guard let value = UInt64(number.isEmpty ? "0" : String(number), radix: isHex ? 16 : isOctal ? 8 : 10),
                  value < limit else { return false }
        }
        return true
    }

    static func fieldLabel(_ field: String) -> String? {
        switch field {
        case "last4": return "Patient ID suffix"
        case "displayKey": return "Patient display label"
        case "riskLevel": return "Risk level"
        case "dueDate": return "Due date"
        case "status", "statusKey": return "Status"
        case "templateKey": return "Equipment template"
        case "name": return "Name"
        case "categoryKey": return "Category"
        case "manufacturer": return "Manufacturer"
        case "modelName": return "Model"
        case "serialNumber": return "Serial number"
        case "assetTag": return "Asset tag"
        case "location": return "Location"
        case "systemURL": return "System URL"
        case "vendorName": return "Vendor"
        case "installedAt": return "Install date"
        case "calibrationDueAt": return "Calibration due date"
        case "preventiveMaintenanceDueAt": return "Preventive maintenance due date"
        case "serviceFollowUpAt": return "Service follow-up date"
        case "warrantyExpiresAt": return "Warranty expiry date"
        case "licenseRenewsAt": return "License renewal date"
        case "recordReviewDueAt": return "Record review date"
        case "serviceTicketReference": return "Service ticket reference"
        case "repeatedIssueCount": return "Repeated issue count"
        case "createdAt": return "Creation date"
        case "updatedAt": return "Last edit date"
        case "sourceDeviceId": return "Phone identifier"
        case "baseSyncVersion": return "Sync version"
        default: return nil
        }
    }
}

extension WebCDLPatientRecord {
    var invalidPushFields: [String] {
        typealias Rules = WebCDLDeviceRecordPushValidation
        var fields: [String] = []
        // D7: the server's phone route still accepts a legacy 10-character string for older
        // phones, but this build sends only an exact four-digit suffix and holds anything else.
        if !Patient.isValidLast4(Rules.trimmed(last4)) { fields.append("last4") }
        let label = Rules.trimmed(displayKey)
        if !(1...120).contains(label.utf16.count) ||
            label.utf16.contains(where: { $0 <= 0x1F || $0 == 0x7F }) {
            fields.append("displayKey")
        }
        if RiskLevel(rawValue: riskLevel) == nil { fields.append("riskLevel") }
        return fields + Rules.invalidDates([("createdAt", createdAt), ("updatedAt", updatedAt)])
    }
}

extension WebCDLTaskItemRecord {
    var invalidPushFields: [String] {
        var fields = WebCDLDeviceRecordPushValidation.invalidDates([
            ("dueDate", dueDate), ("createdAt", createdAt), ("updatedAt", updatedAt)
        ])
        if TaskStatus(rawValue: status) == nil { fields.append("status") }
        return fields
    }
}

extension WebCDLOperationalAssetRecord {
    // Share the editable field rules with the form, including the displayed limits.
    func editablePushValidationIssues(requireExplicitHTTPS: Bool = false) -> [(field: String, message: String)] {
        typealias Rules = WebCDLDeviceRecordPushValidation
        let limits: [(String, String?, Int)] = [
            ("name", name, 200), ("manufacturer", manufacturer, 200), ("modelName", modelName, 200),
            ("serialNumber", serialNumber, 120), ("assetTag", assetTag, 120), ("location", location, 200),
            ("vendorName", vendorName, 200), ("serviceTicketReference", serviceTicketReference, 120)
        ]
        var issues: [(field: String, message: String)] = []
        if Rules.trimmed(name).isEmpty { issues.append(("name", "Name is required.")) }
        for (field, value, limit) in limits {
            if let value, Rules.textLength(value) > limit, let label = Rules.fieldLabel(field) {
                issues.append((field, "\(label) must be \(limit) characters or fewer."))
            }
        }
        if let systemURL, !Rules.isHTTPSURL(systemURL) ||
            (requireExplicitHTTPS && !Rules.trimmed(systemURL).lowercased().hasPrefix("https://")) {
            issues.append(("systemURL", "Enter a valid System URL starting with https:// and up to 500 characters, or leave it blank."))
        }
        if !(0...Rules.maxInt).contains(repeatedIssueCount) {
            issues.append(("repeatedIssueCount", "Repeated issue count is out of range."))
        }
        return issues
    }

    var invalidPushFields: [String] {
        typealias Rules = WebCDLDeviceRecordPushValidation
        var fields = editablePushValidationIssues().map { $0.field }
        if let templateKey, Rules.textLength(templateKey) > 120 { fields.append("templateKey") }
        if OperationalAssetCategory(rawValue: categoryKey) == nil { fields.append("categoryKey") }
        if OperationalAssetStatus(rawValue: statusKey) == nil { fields.append("statusKey") }
        return fields + invalidPushDateFields
    }

    var invalidPushDateFields: [String] {
        WebCDLDeviceRecordPushValidation.invalidDates([
            ("installedAt", installedAt), ("calibrationDueAt", calibrationDueAt),
            ("preventiveMaintenanceDueAt", preventiveMaintenanceDueAt), ("serviceFollowUpAt", serviceFollowUpAt),
            ("warrantyExpiresAt", warrantyExpiresAt), ("licenseRenewsAt", licenseRenewsAt),
            ("recordReviewDueAt", recordReviewDueAt), ("createdAt", createdAt), ("updatedAt", updatedAt)
        ])
    }
}
