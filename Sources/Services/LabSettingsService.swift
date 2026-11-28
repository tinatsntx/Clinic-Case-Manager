import Foundation
import SwiftData

struct LabTaskCatalogItem: Identifiable, Codable, Hashable {
    var key: String
    var displayName: String
    var defaultTurnaroundDays: Int
    var defaultWorkUnitLabel: String
    var defaultWorkUnitCount: Int
    var isBuiltIn: Bool

    var id: String { key }

    private enum CodingKeys: String, CodingKey {
        case key
        case displayName
        case defaultTurnaroundDays
        case defaultWorkUnitLabel
        case defaultWorkUnitCount
        case isBuiltIn
    }

    init(
        key: String,
        displayName: String,
        defaultTurnaroundDays: Int,
        defaultWorkUnitLabel: String,
        isBuiltIn: Bool,
        defaultWorkUnitCount: Int = 1
    ) {
        self.key = key
        self.displayName = displayName
        self.defaultTurnaroundDays = defaultTurnaroundDays
        self.defaultWorkUnitLabel = defaultWorkUnitLabel
        self.defaultWorkUnitCount = max(1, min(24, defaultWorkUnitCount))
        self.isBuiltIn = isBuiltIn
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let key = try container.decode(String.self, forKey: .key)
        let displayName = try container.decode(String.self, forKey: .displayName)
        let defaultTurnaroundDays = try container.decode(Int.self, forKey: .defaultTurnaroundDays)
        let isBuiltIn = try container.decode(Bool.self, forKey: .isBuiltIn)
        let defaultWorkUnitLabel = try container.decodeIfPresent(String.self, forKey: .defaultWorkUnitLabel)
            ?? (LabWorkTaskType(rawValue: key)?.defaultWorkUnitLabel ?? "unit")

        self = LabTaskCatalogItem(
            key: key,
            displayName: displayName,
            defaultTurnaroundDays: defaultTurnaroundDays,
            defaultWorkUnitLabel: defaultWorkUnitLabel,
            isBuiltIn: isBuiltIn,
            defaultWorkUnitCount: try container.decodeIfPresent(Int.self, forKey: .defaultWorkUnitCount) ?? 1
        ).sanitized()
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(key, forKey: .key)
        try container.encode(displayName, forKey: .displayName)
        try container.encode(defaultTurnaroundDays, forKey: .defaultTurnaroundDays)
        try container.encode(defaultWorkUnitLabel, forKey: .defaultWorkUnitLabel)
        try container.encode(defaultWorkUnitCount, forKey: .defaultWorkUnitCount)
        try container.encode(isBuiltIn, forKey: .isBuiltIn)
    }

    func sanitized(defaultDisplayName: String? = nil) -> LabTaskCatalogItem {
        let trimmedKey = key.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedName = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedDefaultDisplayName = (defaultDisplayName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedWorkUnitLabel = LabTaskCatalogItem.normalizedWorkUnitLabel(defaultWorkUnitLabel)
        let fallbackName: String
        let fallbackWorkUnitLabel: String
        if !trimmedDefaultDisplayName.isEmpty {
            fallbackName = trimmedDefaultDisplayName
        } else if isBuiltIn, let builtIn = LabWorkTaskType(rawValue: trimmedKey) {
            fallbackName = builtIn.displayName
        } else {
            fallbackName = "Custom in-house lab task"
        }
        if isBuiltIn, let builtIn = LabWorkTaskType(rawValue: trimmedKey) {
            fallbackWorkUnitLabel = builtIn.defaultWorkUnitLabel
        } else {
            fallbackWorkUnitLabel = "unit"
        }
        return LabTaskCatalogItem(
            key: trimmedKey,
            displayName: trimmedName.isEmpty ? fallbackName : trimmedName,
            defaultTurnaroundDays: max(1, defaultTurnaroundDays),
            defaultWorkUnitLabel: trimmedWorkUnitLabel.isEmpty ? fallbackWorkUnitLabel : trimmedWorkUnitLabel,
            isBuiltIn: isBuiltIn,
            defaultWorkUnitCount: defaultWorkUnitCount
        )
    }

    static func builtIn(_ type: LabWorkTaskType) -> LabTaskCatalogItem {
        LabTaskCatalogItem(
            key: type.rawValue,
            displayName: type.displayName,
            defaultTurnaroundDays: type.defaultTurnaroundDays,
            defaultWorkUnitLabel: type.defaultWorkUnitLabel,
            isBuiltIn: true
        )
    }

    static func custom(key: String = "custom.\(UUID().uuidString.lowercased())") -> LabTaskCatalogItem {
        LabTaskCatalogItem(
            key: key,
            displayName: "New in-house lab task",
            defaultTurnaroundDays: 1,
            defaultWorkUnitLabel: "unit",
            isBuiltIn: false
        )
    }

    private static func normalizedWorkUnitLabel(_ value: String) -> String {
        let normalized = value
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        let singular = ["units": "unit", "arches": "arch", "teeth": "tooth", "trays": "tray", "crowns": "crown", "cases": "case"]
        return singular[normalized] ?? normalized
    }
}

struct LabDoctorPanColorMapping: Identifiable, Codable, Hashable {
    var id: UUID
    var doctorName: String
    var panColorName: String
    var contactID: UUID?

    private enum CodingKeys: String, CodingKey {
        case id
        case doctorName
        case panColorName
        case contactID
    }

    init(id: UUID = UUID(), doctorName: String = "", panColorName: String = "", contactID: UUID? = nil) {
        self.id = id
        self.doctorName = doctorName
        self.panColorName = panColorName
        self.contactID = contactID
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decodeIfPresent(UUID.self, forKey: .id) ?? UUID()
        doctorName = try container.decode(String.self, forKey: .doctorName)
        panColorName = try container.decode(String.self, forKey: .panColorName)
        contactID = try container.decodeIfPresent(UUID.self, forKey: .contactID)
    }

    var sanitized: LabDoctorPanColorMapping? {
        let trimmedDoctor = Self.trimmedDisplayValue(doctorName)
        let trimmedColor = Self.trimmedDisplayValue(panColorName)
        guard !trimmedDoctor.isEmpty, !trimmedColor.isEmpty else { return nil }
        return LabDoctorPanColorMapping(id: id, doctorName: trimmedDoctor, panColorName: trimmedColor, contactID: contactID)
    }

    var doctorKey: String {
        DoctorDailyReportService.doctorIdentityKey(doctorName)
    }

    var panColorKey: String {
        Self.panColorKey(panColorName)
    }

    static func panColorKey(_ value: String) -> String {
        trimmedDisplayValue(value)
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
            .lowercased()
    }

    static func trimmedDisplayValue(_ value: String) -> String {
        value
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
    }
}

final class LabSettingsService: ObservableObject {
    static let shared = LabSettingsService()

    private enum Keys {
        static let doctorPresets = "LabDoctorPresets"
        static let doctorPanColorMappings = "LabDoctorPanColorMappings"
        static let defaultTechnicianName = "LabDefaultTechnicianName"
        static let combinedSectionsEnabled = "LabCombinedSectionsEnabled"
        static let labExportEnabled = "LabExportEnabled"
        static let taskCatalog = "LabTaskCatalog"
        static let autoPauseEnabled = "LabAutoPauseEnabled"
        static let autoPauseCutoffMinutes = "LabAutoPauseCutoffMinutes"
        static let autoResumeMinutes = "LabAutoResumeMinutes"
        static let queueAgingReminderEnabled = "LabQueueAgingReminderEnabled"
    }

    @Published var doctorPresetsText: String
    @Published var doctorPanColorMappings: [LabDoctorPanColorMapping]
    @Published var defaultTechnicianName: String
    @Published var combinedSectionsEnabled: Bool
    @Published var labExportEnabled: Bool
    @Published var taskCatalog: [LabTaskCatalogItem]
    @Published var autoPauseEnabled: Bool
    @Published var autoPauseCutoffMinutesAfterMidnight: Int
    @Published var autoResumeMinutesAfterMidnight: Int
    @Published var queueAgingReminderEnabled: Bool

    private init() {
        doctorPresetsText = UserDefaults.standard.string(forKey: Keys.doctorPresets) ?? ""
        doctorPanColorMappings = Self.loadDoctorPanColorMappings()
        defaultTechnicianName = UserDefaults.standard.string(forKey: Keys.defaultTechnicianName) ?? ""
        if UserDefaults.standard.object(forKey: Keys.combinedSectionsEnabled) == nil {
            combinedSectionsEnabled = true
        } else {
            combinedSectionsEnabled = UserDefaults.standard.bool(forKey: Keys.combinedSectionsEnabled)
        }
        if UserDefaults.standard.object(forKey: Keys.labExportEnabled) == nil {
            labExportEnabled = true
        } else {
            labExportEnabled = UserDefaults.standard.bool(forKey: Keys.labExportEnabled)
        }
        if UserDefaults.standard.object(forKey: Keys.autoPauseEnabled) == nil {
            autoPauseEnabled = true
        } else {
            autoPauseEnabled = UserDefaults.standard.bool(forKey: Keys.autoPauseEnabled)
        }
        if UserDefaults.standard.object(forKey: Keys.autoPauseCutoffMinutes) == nil {
            autoPauseCutoffMinutesAfterMidnight = LabTimerAutoPauseService.defaultCutoffMinutesAfterMidnight
        } else {
            autoPauseCutoffMinutesAfterMidnight = Self.normalizedCutoffMinutes(
                UserDefaults.standard.integer(forKey: Keys.autoPauseCutoffMinutes)
            )
        }
        if UserDefaults.standard.object(forKey: Keys.autoResumeMinutes) == nil {
            autoResumeMinutesAfterMidnight = LabTimerAutoPauseService.defaultResumeMinutesAfterMidnight
        } else {
            autoResumeMinutesAfterMidnight = Self.normalizedCutoffMinutes(
                UserDefaults.standard.integer(forKey: Keys.autoResumeMinutes)
            )
        }
        if UserDefaults.standard.object(forKey: Keys.queueAgingReminderEnabled) == nil {
            queueAgingReminderEnabled = true
        } else {
            queueAgingReminderEnabled = UserDefaults.standard.bool(forKey: Keys.queueAgingReminderEnabled)
        }
        taskCatalog = Self.loadTaskCatalog()
    }

    static func defaultTaskCatalog() -> [LabTaskCatalogItem] {
        LabWorkTaskType.allCases.map(LabTaskCatalogItem.builtIn)
    }

    var doctorPresets: [String] {
        doctorPresetsText
            .components(separatedBy: CharacterSet(charactersIn: ",\n"))
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
    }

    var casePanColorOptions: [String] {
        Self.panColorPickerOptions(from: doctorPanColorMappings)
    }

    var taskDisplayNames: [String] {
        Array(Set(taskCatalog.map(\.displayName)))
            .sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    func resolvedTechnicianName(fallback: String? = nil) -> String? {
        let stored = defaultTechnicianName.trimmingCharacters(in: .whitespacesAndNewlines)
        if !stored.isEmpty {
            return stored
        }
        let fallbackValue = (fallback ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return fallbackValue.isEmpty ? nil : fallbackValue
    }

    var autoPauseCutoffDate: Date {
        let calendar = Calendar.current
        return LabTimerAutoPauseService.cutoffDate(
            on: Date(),
            cutoffMinutesAfterMidnight: autoPauseCutoffMinutesAfterMidnight,
            calendar: calendar
        )
    }

    var autoPauseCutoffLabel: String {
        autoPauseCutoffDate.formatted(date: .omitted, time: .shortened)
    }

    var autoResumeDate: Date {
        let calendar = Calendar.current
        return LabTimerAutoPauseService.resumeDate(
            on: Date(),
            resumeMinutesAfterMidnight: autoResumeMinutesAfterMidnight,
            calendar: calendar
        )
    }

    var autoResumeLabel: String {
        autoResumeDate.formatted(date: .omitted, time: .shortened)
    }

    func setAutoPauseCutoff(from date: Date) {
        let components = Calendar.current.dateComponents([.hour, .minute], from: date)
        let hour = max(0, min(components.hour ?? 15, 23))
        let minute = max(0, min(components.minute ?? 15, 59))
        autoPauseCutoffMinutesAfterMidnight = Self.normalizedCutoffMinutes((hour * 60) + minute)
    }

    func setAutoResumeTime(from date: Date) {
        let components = Calendar.current.dateComponents([.hour, .minute], from: date)
        let hour = max(0, min(components.hour ?? 8, 23))
        let minute = max(0, min(components.minute ?? 0, 59))
        autoResumeMinutesAfterMidnight = Self.normalizedCutoffMinutes((hour * 60) + minute)
    }

    func displayName(forTaskKey key: String) -> String {
        let trimmedKey = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedKey.isEmpty else { return LabWorkTaskType.other.displayName }

        if let item = taskCatalog.first(where: { $0.key == trimmedKey }) {
            return item.displayName
        }
        if let builtIn = LabWorkTaskType(rawValue: trimmedKey) {
            return builtIn.displayName
        }
        if trimmedKey.hasPrefix("custom.") {
            return "Custom in-house lab task"
        }
        return trimmedKey
            .replacingOccurrences(of: "_", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func defaultTurnaroundDays(forTaskKey key: String) -> Int? {
        let trimmedKey = key.trimmingCharacters(in: .whitespacesAndNewlines)
        if let item = taskCatalog.first(where: { $0.key == trimmedKey }) {
            return item.defaultTurnaroundDays
        }
        return LabWorkTaskType(rawValue: trimmedKey)?.defaultTurnaroundDays
    }

    func defaultWorkUnitLabel(forTaskKey key: String) -> String {
        let trimmedKey = key.trimmingCharacters(in: .whitespacesAndNewlines)
        if let item = taskCatalog.first(where: { $0.key == trimmedKey }) {
            return item.defaultWorkUnitLabel
        }
        return LabWorkTaskType(rawValue: trimmedKey)?.defaultWorkUnitLabel ?? "unit"
    }

    func defaultWorkUnitCount(forTaskKey key: String) -> Int {
        let item = taskCatalog.first { $0.key == key.trimmingCharacters(in: .whitespacesAndNewlines) }
        return max(1, min(24, item?.defaultWorkUnitCount ?? 1))
    }

    func addCustomTask() {
        taskCatalog.append(.custom())
    }

    func panColor(for doctor: DoctorContact, clinic: ClinicSettingsCache = .shared) -> String? {
        guard !doctor.isPendingClinicRemoval else { return nil }
        if clinic.managesPanColor(doctor) {
            if let color = clinic.state.settings?.panColors[doctor.id] { return color }
            // A removed clinic assignment clears the color, including any linked fallback.
            return clinic.state.panColorAssignedIDs?.contains(doctor.id) == true ? nil : doctor.linkedLocalPanColor
        }
        return panColor(forDoctorName: doctor.name)
    }

    func effectivePanColors(for doctors: [DoctorContact], clinic: ClinicSettingsCache = .shared) -> [LabDoctorPanColorMapping] {
        let active = doctors.filter { !$0.isPendingClinicRemoval }
        let activeKeys = Set(active.map { DoctorDailyReportService.doctorIdentityKey($0.name) })
        let removedKeys = Set(doctors.filter(\.isPendingClinicRemoval).map {
            DoctorDailyReportService.doctorIdentityKey($0.name)
        })
        let managed = active.filter(clinic.managesPanColor)
        let managedKeys = Set(managed.map { DoctorDailyReportService.doctorIdentityKey($0.name) })
        let clinicMappings = managed.compactMap { doctor -> LabDoctorPanColorMapping? in
            guard let color = panColor(for: doctor, clinic: clinic) else { return nil }
            return LabDoctorPanColorMapping(id: doctor.id, doctorName: doctor.name, panColorName: color, contactID: doctor.id)
        }
        let localKeys = Set(active.filter { !clinic.managesPanColor($0) }.map {
            DoctorDailyReportService.doctorIdentityKey($0.name)
        })
        let suppressedKeys = managedKeys.subtracting(localKeys)
            .union(removedKeys.subtracting(activeKeys))
        return doctorPanColorMappings.filter { !suppressedKeys.contains($0.doctorKey) } + clinicMappings
    }

    @discardableResult
    @MainActor
    func setLocalPanColor(
        _ color: String, for doctor: DoctorContact, previousDoctorName: String? = nil,
        clinic: ClinicSettingsCache = .shared, in context: ModelContext
    ) throws -> Bool {
        guard !doctor.isPendingClinicRemoval, !clinic.managesPanColor(doctor) else { return false }
        let previousColor = doctor.linkedLocalPanColor
        if doctor.clinicAuthorityScope == clinic.scope {
            let trimmedColor = LabDoctorPanColorMapping.trimmedDisplayValue(color)
            doctor.linkedLocalPanColor = trimmedColor.isEmpty ? nil : trimmedColor
        }
        do {
            if context.hasChanges { try context.save() }
        } catch {
            doctor.linkedLocalPanColor = previousColor
            throw error
        }
        try clinic.clearPriorPanColorAssignment(for: doctor.id)

        if let previousDoctorName,
           DoctorDailyReportService.doctorIdentityKey(previousDoctorName) !=
            DoctorDailyReportService.doctorIdentityKey(doctor.name) {
            setPanColor("", forDoctorName: previousDoctorName)
        }
        setPanColor(color, forDoctorName: doctor.name)
        return true
    }

    @MainActor
    func movePanColorMapping(from oldName: String, to newName: String, alongside contacts: [DoctorContact]) {
        let oldKey = DoctorDailyReportService.doctorIdentityKey(oldName)
        guard oldKey != DoctorDailyReportService.doctorIdentityKey(newName),
              let color = panColor(forDoctorName: oldName),
              // A contact pending clinic removal still counts: "Keep on phone" leaves it relying on
              // this name mapping (hidden meanwhile by effectivePanColors), as the removeFromPhone
              // orphan check already assumes.
              !contacts.contains(where: {
                  DoctorDailyReportService.doctorIdentityKey($0.name) == oldKey
              }) else { return }

        setPanColor("", forDoctorName: oldName)
        if panColor(forDoctorName: newName) == nil {
            setPanColor(color, forDoctorName: newName)
        }
        saveDoctorPanColorMappings()
    }

    func panColor(forDoctorName doctorName: String) -> String? {
        let key = DoctorDailyReportService.doctorIdentityKey(doctorName)
        guard !key.isEmpty else { return nil }
        return doctorPanColorMappings.first { $0.doctorKey == key }?.panColorName
    }

    func setPanColor(_ panColorName: String, forDoctorName doctorName: String) {
        let trimmedDoctor = LabDoctorPanColorMapping.trimmedDisplayValue(doctorName)
        let doctorKey = DoctorDailyReportService.doctorIdentityKey(trimmedDoctor)
        guard !trimmedDoctor.isEmpty, !doctorKey.isEmpty else { return }

        let trimmedColor = LabDoctorPanColorMapping.trimmedDisplayValue(panColorName)
        var next = doctorPanColorMappings
        if let existingIndex = next.firstIndex(where: { $0.doctorKey == doctorKey }) {
            if trimmedColor.isEmpty {
                next.remove(at: existingIndex)
            } else {
                next[existingIndex].doctorName = trimmedDoctor
                next[existingIndex].panColorName = trimmedColor
            }
        } else if !trimmedColor.isEmpty {
            next.append(LabDoctorPanColorMapping(doctorName: trimmedDoctor, panColorName: trimmedColor))
        }

        doctorPanColorMappings = Self.sanitizedDoctorPanColorMappings(next)
    }

    func doctorNames(forPanColorName panColorName: String) -> [String] {
        Self.doctorNames(forPanColorName: panColorName, in: doctorPanColorMappings)
    }

    func doctorName(forPanColorName panColorName: String) -> String? {
        let matches = doctorNames(forPanColorName: panColorName)
        return matches.count == 1 ? matches[0] : nil
    }

    func saveSettings() {
        doctorPresetsText = doctorPresetsText.trimmingCharacters(in: .whitespacesAndNewlines)
        defaultTechnicianName = defaultTechnicianName.trimmingCharacters(in: .whitespacesAndNewlines)
        taskCatalog = Self.mergedTaskCatalog(with: taskCatalog)
        doctorPanColorMappings = Self.sanitizedDoctorPanColorMappings(doctorPanColorMappings)

        UserDefaults.standard.set(doctorPresetsText, forKey: Keys.doctorPresets)
        UserDefaults.standard.set(defaultTechnicianName, forKey: Keys.defaultTechnicianName)
        UserDefaults.standard.set(combinedSectionsEnabled, forKey: Keys.combinedSectionsEnabled)
        UserDefaults.standard.set(labExportEnabled, forKey: Keys.labExportEnabled)
        UserDefaults.standard.set(autoPauseEnabled, forKey: Keys.autoPauseEnabled)
        UserDefaults.standard.set(queueAgingReminderEnabled, forKey: Keys.queueAgingReminderEnabled)
        UserDefaults.standard.set(
            Self.normalizedCutoffMinutes(autoPauseCutoffMinutesAfterMidnight),
            forKey: Keys.autoPauseCutoffMinutes
        )
        UserDefaults.standard.set(
            Self.normalizedCutoffMinutes(autoResumeMinutesAfterMidnight),
            forKey: Keys.autoResumeMinutes
        )

        if let data = try? JSONEncoder().encode(taskCatalog) {
            UserDefaults.standard.set(data, forKey: Keys.taskCatalog)
        }
        saveDoctorPanColorMappings()
    }

    private func saveDoctorPanColorMappings() {
        if let data = try? JSONEncoder().encode(doctorPanColorMappings) {
            UserDefaults.standard.set(data, forKey: Keys.doctorPanColorMappings)
        }
    }

    struct BackupSettings: Codable {
        var doctorPresetsText: String?
        var defaultTechnicianName: String?
        var combinedSectionsEnabled: Bool?
        var labExportEnabled: Bool?
        var taskCatalog: [LabTaskCatalogItem]?
        var autoPauseEnabled: Bool?
        var autoPauseCutoffMinutesAfterMidnight: Int?
        var autoResumeMinutesAfterMidnight: Int?
        var queueAgingReminderEnabled: Bool?
    }

    var backupSettings: BackupSettings {
        BackupSettings(
            doctorPresetsText: doctorPresetsText,
            defaultTechnicianName: defaultTechnicianName,
            combinedSectionsEnabled: combinedSectionsEnabled,
            labExportEnabled: labExportEnabled,
            taskCatalog: taskCatalog,
            autoPauseEnabled: autoPauseEnabled,
            autoPauseCutoffMinutesAfterMidnight: autoPauseCutoffMinutesAfterMidnight,
            autoResumeMinutesAfterMidnight: autoResumeMinutesAfterMidnight,
            queueAgingReminderEnabled: queueAgingReminderEnabled
        )
    }

    func restoreBackupSettings(_ settings: BackupSettings?, panColors: [LabDoctorPanColorMapping]?) {
        guard settings != nil || panColors != nil else { return }
        doctorPresetsText = settings?.doctorPresetsText ?? doctorPresetsText
        defaultTechnicianName = settings?.defaultTechnicianName ?? defaultTechnicianName
        combinedSectionsEnabled = settings?.combinedSectionsEnabled ?? combinedSectionsEnabled
        labExportEnabled = settings?.labExportEnabled ?? labExportEnabled
        taskCatalog = settings?.taskCatalog ?? taskCatalog
        autoPauseEnabled = settings?.autoPauseEnabled ?? autoPauseEnabled
        autoPauseCutoffMinutesAfterMidnight = Self.normalizedCutoffMinutes(
            settings?.autoPauseCutoffMinutesAfterMidnight ?? autoPauseCutoffMinutesAfterMidnight
        )
        autoResumeMinutesAfterMidnight = Self.normalizedCutoffMinutes(
            settings?.autoResumeMinutesAfterMidnight ?? autoResumeMinutesAfterMidnight
        )
        queueAgingReminderEnabled = settings?.queueAgingReminderEnabled ?? queueAgingReminderEnabled
        doctorPanColorMappings = panColors ?? doctorPanColorMappings
        saveSettings()
    }

    private static func loadTaskCatalog() -> [LabTaskCatalogItem] {
        guard let data = UserDefaults.standard.data(forKey: Keys.taskCatalog),
              let stored = try? JSONDecoder().decode([LabTaskCatalogItem].self, from: data) else {
            return defaultTaskCatalog()
        }
        return mergedTaskCatalog(with: stored)
    }

    private static func mergedTaskCatalog(with stored: [LabTaskCatalogItem]) -> [LabTaskCatalogItem] {
        let defaults = defaultTaskCatalog()
        var builtInsByKey = Dictionary(uniqueKeysWithValues: defaults.map { ($0.key, $0) })
        let builtInOrder = defaults.map(\.key)
        var customTasks: [LabTaskCatalogItem] = []
        var seenCustomKeys: Set<String> = []

        for item in stored {
            let defaultDisplayName = builtInsByKey[item.key]?.displayName
            let sanitized = item.sanitized(defaultDisplayName: defaultDisplayName)
            guard !sanitized.key.isEmpty else { continue }

            if builtInsByKey[sanitized.key] != nil {
                builtInsByKey[sanitized.key] = LabTaskCatalogItem(
                    key: sanitized.key,
                    displayName: sanitized.displayName,
                    defaultTurnaroundDays: sanitized.defaultTurnaroundDays,
                    defaultWorkUnitLabel: sanitized.defaultWorkUnitLabel,
                    isBuiltIn: true,
                    defaultWorkUnitCount: sanitized.defaultWorkUnitCount
                )
                continue
            }

            guard seenCustomKeys.insert(sanitized.key).inserted else { continue }
            customTasks.append(
                LabTaskCatalogItem(
                    key: sanitized.key,
                    displayName: sanitized.displayName,
                    defaultTurnaroundDays: sanitized.defaultTurnaroundDays,
                    defaultWorkUnitLabel: sanitized.defaultWorkUnitLabel,
                    isBuiltIn: false,
                    defaultWorkUnitCount: sanitized.defaultWorkUnitCount
                )
            )
        }

        let builtIns = builtInOrder.compactMap { builtInsByKey[$0] }
        return builtIns + customTasks
    }

    private static func loadDoctorPanColorMappings() -> [LabDoctorPanColorMapping] {
        guard let data = UserDefaults.standard.data(forKey: Keys.doctorPanColorMappings),
              let stored = try? JSONDecoder().decode([LabDoctorPanColorMapping].self, from: data) else {
            return []
        }
        return sanitizedDoctorPanColorMappings(stored)
    }

    static func sanitizedDoctorPanColorMappings(_ stored: [LabDoctorPanColorMapping]) -> [LabDoctorPanColorMapping] {
        var mappingsByDoctorKey: [String: LabDoctorPanColorMapping] = [:]
        var doctorKeyOrder: [String] = []

        for item in stored {
            guard let sanitized = item.sanitized else { continue }
            guard !sanitized.doctorKey.isEmpty || sanitized.contactID != nil else { continue }
            let key = sanitized.contactID?.uuidString ?? "name:" + sanitized.doctorKey
            if mappingsByDoctorKey[key] == nil {
                doctorKeyOrder.append(key)
            }
            mappingsByDoctorKey[key] = sanitized
        }

        return doctorKeyOrder.compactMap { mappingsByDoctorKey[$0] }
    }

    static func panColorPickerOptions(from mappings: [LabDoctorPanColorMapping]) -> [String] {
        let configured = panColorOptions(from: mappings)
        var output: [String] = []
        for family in LabCasePanColorFamily.allCases {
            let aliases = configured.filter { LabCasePanColorDetectionService.configuredFamily(for: $0) == family }
            output += aliases.isEmpty ? [family.rawValue] : aliases
        }
        output += configured.filter { LabCasePanColorDetectionService.configuredFamily(for: $0) == nil }
        return output
    }

    static func panColorOptions(from mappings: [LabDoctorPanColorMapping]) -> [String] {
        var colorsByKey: [String: String] = [:]
        for item in sanitizedDoctorPanColorMappings(mappings) {
            let key = item.panColorKey
            guard !key.isEmpty, colorsByKey[key] == nil else { continue }
            colorsByKey[key] = item.panColorName
        }
        return colorsByKey.values.sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    static func doctorNames(
        forPanColorName panColorName: String,
        in mappings: [LabDoctorPanColorMapping]
    ) -> [String] {
        let colorKey = LabDoctorPanColorMapping.panColorKey(panColorName)
        guard !colorKey.isEmpty else { return [] }
        return sanitizedDoctorPanColorMappings(mappings)
            .filter { $0.panColorKey == colorKey }
            .map(\.doctorName)
            .sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    private static func normalizedCutoffMinutes(_ value: Int) -> Int {
        max(0, min(value, (24 * 60) - 1))
    }
}
