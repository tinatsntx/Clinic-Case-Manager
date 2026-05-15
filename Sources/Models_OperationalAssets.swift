import Foundation
import SwiftData

enum OperationalAssetCategory: String, Codable, CaseIterable, Identifiable {
    case scanner
    case labEquipment
    case millingPrinting
    case imaging
    case softwareLicense
    case operationalSystem
    case other

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .scanner:
            return "Scanner"
        case .labEquipment:
            return "Lab equipment"
        case .millingPrinting:
            return "Milling / printing"
        case .imaging:
            return "Imaging"
        case .softwareLicense:
            return "Software / license"
        case .operationalSystem:
            return "Operational system"
        case .other:
            return "Other"
        }
    }

    var systemImage: String {
        switch self {
        case .scanner:
            return "barcode.viewfinder"
        case .labEquipment:
            return "wrench.and.screwdriver.fill"
        case .millingPrinting:
            return "printer.fill"
        case .imaging:
            return "camera.viewfinder"
        case .softwareLicense:
            return "key.fill"
        case .operationalSystem:
            return "network"
        case .other:
            return "shippingbox.fill"
        }
    }

    var isPhysicalEquipment: Bool {
        switch self {
        case .scanner, .labEquipment, .millingPrinting, .imaging:
            return true
        case .softwareLicense, .operationalSystem, .other:
            return false
        }
    }
}

enum OperationalAssetStatus: String, Codable, CaseIterable, Identifiable {
    case active
    case monitorOnly
    case inactive

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .active:
            return "Active"
        case .monitorOnly:
            return "Monitor only"
        case .inactive:
            return "Inactive"
        }
    }
}

enum OperationalAssetReminderKind: String, Codable, CaseIterable, Identifiable {
    case calibration
    case preventiveMaintenance
    case serviceFollowUp
    case warrantyExpiration
    case licenseRenewal
    case recordReview

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .calibration:
            return "Calibration"
        case .preventiveMaintenance:
            return "Preventive maintenance"
        case .serviceFollowUp:
            return "Service follow-up"
        case .warrantyExpiration:
            return "Warranty expiration"
        case .licenseRenewal:
            return "License renewal"
        case .recordReview:
            return "Record review"
        }
    }
}

enum OperationalAssetAttentionState: String {
    case dueNow
    case dueSoon
    case missingData
    case current

    var displayName: String {
        switch self {
        case .dueNow:
            return "Due now"
        case .dueSoon:
            return "Due soon"
        case .missingData:
            return "Missing data"
        case .current:
            return "Current"
        }
    }
}

struct OperationalAssetReminder: Identifiable, Equatable {
    let kind: OperationalAssetReminderKind
    let dueAt: Date
    let state: OperationalAssetAttentionState

    var id: String {
        "\(kind.rawValue)-\(dueAt.timeIntervalSince1970)"
    }
}

@Model
final class OperationalAsset: Identifiable {
    @Attribute(.unique) var id: UUID
    var createdAt: Date
    var updatedAt: Date
    var templateKey: String?
    var name: String
    var categoryKey: String
    var statusKey: String
    var manufacturer: String?
    var modelName: String?
    var serialNumber: String?
    var assetTag: String?
    var location: String?
    var systemURL: String?
    var vendorName: String?
    var serviceContact: String?
    var internalOwner: String?
    var billingOwner: String?
    var backupOwner: String?
    var installedAt: Date?
    var calibrationDueAt: Date?
    var preventiveMaintenanceDueAt: Date?
    var serviceFollowUpAt: Date?
    var warrantyExpiresAt: Date?
    var licenseRenewsAt: Date?
    var recordReviewDueAt: Date?
    var serviceTicketReference: String?
    var repeatedIssueSummary: String?
    var repeatedIssueCount: Int
    var notes: String?

    init(
        id: UUID = UUID(),
        createdAt: Date = .now,
        updatedAt: Date = .now,
        templateKey: String? = nil,
        name: String,
        category: OperationalAssetCategory,
        status: OperationalAssetStatus = .active,
        manufacturer: String? = nil,
        modelName: String? = nil,
        serialNumber: String? = nil,
        assetTag: String? = nil,
        location: String? = nil,
        systemURL: String? = nil,
        vendorName: String? = nil,
        serviceContact: String? = nil,
        internalOwner: String? = nil,
        billingOwner: String? = nil,
        backupOwner: String? = nil,
        installedAt: Date? = nil,
        calibrationDueAt: Date? = nil,
        preventiveMaintenanceDueAt: Date? = nil,
        serviceFollowUpAt: Date? = nil,
        warrantyExpiresAt: Date? = nil,
        licenseRenewsAt: Date? = nil,
        recordReviewDueAt: Date? = nil,
        serviceTicketReference: String? = nil,
        repeatedIssueSummary: String? = nil,
        repeatedIssueCount: Int = 0,
        notes: String? = nil
    ) {
        self.id = id
        self.createdAt = createdAt
        self.updatedAt = updatedAt
        self.templateKey = Self.trimmedValue(templateKey)
        self.name = Self.trimmedValue(name) ?? "Unnamed item"
        self.categoryKey = category.rawValue
        self.statusKey = status.rawValue
        self.manufacturer = Self.trimmedValue(manufacturer)
        self.modelName = Self.trimmedValue(modelName)
        self.serialNumber = Self.trimmedValue(serialNumber)
        self.assetTag = Self.trimmedValue(assetTag)
        self.location = Self.trimmedValue(location)
        self.systemURL = Self.trimmedValue(systemURL)
        self.vendorName = Self.trimmedValue(vendorName)
        self.serviceContact = Self.trimmedValue(serviceContact)
        self.internalOwner = Self.trimmedValue(internalOwner)
        self.billingOwner = Self.trimmedValue(billingOwner)
        self.backupOwner = Self.trimmedValue(backupOwner)
        self.installedAt = installedAt
        self.calibrationDueAt = calibrationDueAt
        self.preventiveMaintenanceDueAt = preventiveMaintenanceDueAt
        self.serviceFollowUpAt = serviceFollowUpAt
        self.warrantyExpiresAt = warrantyExpiresAt
        self.licenseRenewsAt = licenseRenewsAt
        self.recordReviewDueAt = recordReviewDueAt
        self.serviceTicketReference = Self.trimmedValue(serviceTicketReference)
        self.repeatedIssueSummary = Self.trimmedValue(repeatedIssueSummary)
        self.repeatedIssueCount = max(0, repeatedIssueCount)
        self.notes = Self.trimmedValue(notes)
    }

    var category: OperationalAssetCategory {
        get { OperationalAssetCategory(rawValue: categoryKey) ?? .other }
        set { categoryKey = newValue.rawValue }
    }

    var status: OperationalAssetStatus {
        get { OperationalAssetStatus(rawValue: statusKey) ?? .active }
        set { statusKey = newValue.rawValue }
    }

    var isReminderEligible: Bool {
        status != .inactive
    }

    var missingMetadataFields: [String] {
        var missing: [String] = []

        if isBlank(name) { missing.append("name") }

        switch category {
        case .scanner, .labEquipment, .millingPrinting, .imaging:
            appendMissing("manufacturer", manufacturer, to: &missing)
            appendMissing("model", modelName, to: &missing)
            if isBlank(serialNumber) && isBlank(assetTag) {
                missing.append("serial or asset tag")
            }
            appendMissing("location", location, to: &missing)
            if isBlank(vendorName) && isBlank(serviceContact) {
                missing.append("vendor or service contact")
            }
            appendMissing("internal owner", internalOwner, to: &missing)
            if installedAt == nil { missing.append("install date") }
            if warrantyExpiresAt == nil { missing.append("warranty expiration") }
            if calibrationDueAt == nil && preventiveMaintenanceDueAt == nil {
                missing.append("calibration or PM due date")
            }
        case .softwareLicense:
            if isBlank(vendorName) && isBlank(serviceContact) {
                missing.append("vendor or support contact")
            }
            appendMissing("system URL or domain", systemURL, to: &missing)
            appendMissing("internal owner", internalOwner, to: &missing)
            appendMissing("billing owner", billingOwner, to: &missing)
            if licenseRenewsAt == nil { missing.append("license renewal date") }
        case .operationalSystem:
            appendMissing("system URL or domain", systemURL, to: &missing)
            appendMissing("internal owner", internalOwner, to: &missing)
            appendMissing("backup/export owner", backupOwner, to: &missing)
            if isBlank(vendorName) && isBlank(serviceContact) {
                missing.append("vendor or support contact")
            }
            if recordReviewDueAt == nil { missing.append("review due date") }
        case .other:
            appendMissing("internal owner", internalOwner, to: &missing)
            if isBlank(vendorName) && isBlank(serviceContact) {
                missing.append("vendor or support contact")
            }
            if recordReviewDueAt == nil { missing.append("review due date") }
        }

        return missing
    }

    func dueReminders(referenceDate: Date = .now, dueSoonDays: Int = 45, calendar: Calendar = .current) -> [OperationalAssetReminder] {
        guard isReminderEligible else { return [] }
        return OperationalAssetReminderKind.allCases.compactMap { reminder(for: $0, referenceDate: referenceDate, dueSoonDays: dueSoonDays, calendar: calendar) }
    }

    func attentionState(referenceDate: Date = .now, dueSoonDays: Int = 45, calendar: Calendar = .current) -> OperationalAssetAttentionState {
        let reminders = dueReminders(referenceDate: referenceDate, dueSoonDays: dueSoonDays, calendar: calendar)
        if reminders.contains(where: { $0.state == .dueNow }) { return .dueNow }
        if reminders.contains(where: { $0.state == .dueSoon }) { return .dueSoon }
        if !missingMetadataFields.isEmpty { return .missingData }
        return .current
    }

    func date(for kind: OperationalAssetReminderKind) -> Date? {
        switch kind {
        case .calibration:
            return calibrationDueAt
        case .preventiveMaintenance:
            return preventiveMaintenanceDueAt
        case .serviceFollowUp:
            return serviceFollowUpAt
        case .warrantyExpiration:
            return warrantyExpiresAt
        case .licenseRenewal:
            return licenseRenewsAt
        case .recordReview:
            return recordReviewDueAt
        }
    }

    func update(
        name: String,
        category: OperationalAssetCategory,
        status: OperationalAssetStatus,
        manufacturer: String?,
        modelName: String?,
        serialNumber: String?,
        assetTag: String?,
        location: String?,
        systemURL: String?,
        vendorName: String?,
        serviceContact: String?,
        internalOwner: String?,
        billingOwner: String?,
        backupOwner: String?,
        installedAt: Date?,
        calibrationDueAt: Date?,
        preventiveMaintenanceDueAt: Date?,
        serviceFollowUpAt: Date?,
        warrantyExpiresAt: Date?,
        licenseRenewsAt: Date?,
        recordReviewDueAt: Date?,
        serviceTicketReference: String?,
        repeatedIssueSummary: String?,
        repeatedIssueCount: Int,
        notes: String?
    ) {
        self.name = Self.trimmedValue(name) ?? self.name
        self.category = category
        self.status = status
        self.manufacturer = Self.trimmedValue(manufacturer)
        self.modelName = Self.trimmedValue(modelName)
        self.serialNumber = Self.trimmedValue(serialNumber)
        self.assetTag = Self.trimmedValue(assetTag)
        self.location = Self.trimmedValue(location)
        self.systemURL = Self.trimmedValue(systemURL)
        self.vendorName = Self.trimmedValue(vendorName)
        self.serviceContact = Self.trimmedValue(serviceContact)
        self.internalOwner = Self.trimmedValue(internalOwner)
        self.billingOwner = Self.trimmedValue(billingOwner)
        self.backupOwner = Self.trimmedValue(backupOwner)
        self.installedAt = installedAt
        self.calibrationDueAt = calibrationDueAt
        self.preventiveMaintenanceDueAt = preventiveMaintenanceDueAt
        self.serviceFollowUpAt = serviceFollowUpAt
        self.warrantyExpiresAt = warrantyExpiresAt
        self.licenseRenewsAt = licenseRenewsAt
        self.recordReviewDueAt = recordReviewDueAt
        self.serviceTicketReference = Self.trimmedValue(serviceTicketReference)
        self.repeatedIssueSummary = Self.trimmedValue(repeatedIssueSummary)
        self.repeatedIssueCount = max(0, repeatedIssueCount)
        self.notes = Self.trimmedValue(notes)
        updatedAt = .now
    }

    static func trimmedValue(_ value: String?) -> String? {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private func reminder(
        for kind: OperationalAssetReminderKind,
        referenceDate: Date,
        dueSoonDays: Int,
        calendar: Calendar
    ) -> OperationalAssetReminder? {
        guard let dueAt = date(for: kind) else { return nil }

        let referenceDay = calendar.startOfDay(for: referenceDate)
        let dueDay = calendar.startOfDay(for: dueAt)
        let soonLimit = calendar.date(byAdding: .day, value: dueSoonDays, to: referenceDay) ?? referenceDay

        let state: OperationalAssetAttentionState
        if dueDay <= referenceDay {
            state = .dueNow
        } else if dueDay <= soonLimit {
            state = .dueSoon
        } else {
            state = .current
        }

        guard state == .dueNow || state == .dueSoon else { return nil }
        return OperationalAssetReminder(kind: kind, dueAt: dueAt, state: state)
    }

    private func appendMissing(_ label: String, _ value: String?, to fields: inout [String]) {
        if isBlank(value) {
            fields.append(label)
        }
    }

    private func isBlank(_ value: String?) -> Bool {
        Self.trimmedValue(value) == nil
    }
}

enum OperationalAssetBootstrapService {
    private struct StarterAsset {
        let templateKey: String
        let name: String
        let category: OperationalAssetCategory
        let status: OperationalAssetStatus
        let systemURL: String?
        let notes: String
    }

    @discardableResult
    static func ensureStarterRecordsIfNeeded(in context: ModelContext) -> Int {
        let existing = (try? context.fetch(FetchDescriptor<OperationalAsset>())) ?? []
        guard existing.isEmpty else { return 0 }
        return installMissingStarterRecords(in: context)
    }

    @discardableResult
    static func installMissingStarterRecords(in context: ModelContext) -> Int {
        let existing = (try? context.fetch(FetchDescriptor<OperationalAsset>())) ?? []
        let existingKeys = Set(existing.compactMap(\.templateKey))
        let existingNames = Set(existing.map { $0.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() })
        var insertedCount = 0

        for starter in starterAssets() {
            let normalizedName = starter.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            guard !existingKeys.contains(starter.templateKey), !existingNames.contains(normalizedName) else {
                continue
            }
            context.insert(
                OperationalAsset(
                    templateKey: starter.templateKey,
                    name: starter.name,
                    category: starter.category,
                    status: starter.status,
                    systemURL: starter.systemURL,
                    notes: starter.notes
                )
            )
            insertedCount += 1
        }

        if insertedCount > 0 {
            try? context.save()
        }
        return insertedCount
    }

    private static func starterAssets() -> [StarterAsset] {
        [
            StarterAsset(
                templateKey: "scanner-keyboard-wedge",
                name: "Keyboard-wedge barcode scanner",
                category: .scanner,
                status: .active,
                systemURL: nil,
                notes: "Starter record for receive-scan hardware."
            ),
            StarterAsset(
                templateKey: "scanner-intraoral-lab",
                name: "Intraoral / lab scanner",
                category: .scanner,
                status: .monitorOnly,
                systemURL: nil,
                notes: "Starter record for scanner calibration and support tracking."
            ),
            StarterAsset(
                templateKey: "milling-unit",
                name: "Milling unit",
                category: .millingPrinting,
                status: .monitorOnly,
                systemURL: nil,
                notes: "Starter record for PM, warranty, and service-ticket tracking."
            ),
            StarterAsset(
                templateKey: "printing-unit",
                name: "3D printing unit",
                category: .millingPrinting,
                status: .monitorOnly,
                systemURL: nil,
                notes: "Starter record for printer PM, resin/material workflow, and service follow-ups."
            ),
            StarterAsset(
                templateKey: "lab-support-equipment",
                name: "Furnace / curing / compressor / suction equipment",
                category: .labEquipment,
                status: .monitorOnly,
                systemURL: nil,
                notes: "Starter record for non-scanner lab support equipment."
            ),
            StarterAsset(
                templateKey: "ai-import-proxy",
                name: "AI import proxy service",
                category: .softwareLicense,
                status: .active,
                systemURL: OperationalAsset.trimmedValue(AIProxyClient.shared.endpointURL),
                notes: "Starter record for hosting, provider billing, token rotation, and renewal review."
            ),
            StarterAsset(
                templateKey: "google-sheets-webhook",
                name: "Google Sheets webhook",
                category: .operationalSystem,
                status: .active,
                systemURL: OperationalAsset.trimmedValue(SheetsService.shared.endpointURL),
                notes: "Starter record for Apps Script ownership, export owner, and review cadence."
            )
        ]
    }
}
