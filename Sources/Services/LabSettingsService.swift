import Foundation

struct LabTaskCatalogItem: Identifiable, Codable, Hashable {
    var key: String
    var displayName: String
    var defaultTurnaroundDays: Int
    var isBuiltIn: Bool

    var id: String { key }

    func sanitized(defaultDisplayName: String? = nil) -> LabTaskCatalogItem {
        let trimmedKey = key.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedName = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedDefaultDisplayName = (defaultDisplayName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let fallbackName: String
        if !trimmedDefaultDisplayName.isEmpty {
            fallbackName = trimmedDefaultDisplayName
        } else if isBuiltIn, let builtIn = LabWorkTaskType(rawValue: trimmedKey) {
            fallbackName = builtIn.displayName
        } else {
            fallbackName = "Custom lab task"
        }
        return LabTaskCatalogItem(
            key: trimmedKey,
            displayName: trimmedName.isEmpty ? fallbackName : trimmedName,
            defaultTurnaroundDays: max(1, defaultTurnaroundDays),
            isBuiltIn: isBuiltIn
        )
    }

    static func builtIn(_ type: LabWorkTaskType) -> LabTaskCatalogItem {
        LabTaskCatalogItem(
            key: type.rawValue,
            displayName: type.displayName,
            defaultTurnaroundDays: type.defaultTurnaroundDays,
            isBuiltIn: true
        )
    }

    static func custom(key: String = "custom.\(UUID().uuidString.lowercased())") -> LabTaskCatalogItem {
        LabTaskCatalogItem(
            key: key,
            displayName: "New lab task",
            defaultTurnaroundDays: 1,
            isBuiltIn: false
        )
    }
}

final class LabSettingsService: ObservableObject {
    static let shared = LabSettingsService()

    private enum Keys {
        static let doctorPresets = "LabDoctorPresets"
        static let defaultTechnicianName = "LabDefaultTechnicianName"
        static let combinedSectionsEnabled = "LabCombinedSectionsEnabled"
        static let labExportEnabled = "LabExportEnabled"
        static let taskCatalog = "LabTaskCatalog"
    }

    @Published var doctorPresetsText: String
    @Published var defaultTechnicianName: String
    @Published var combinedSectionsEnabled: Bool
    @Published var labExportEnabled: Bool
    @Published var taskCatalog: [LabTaskCatalogItem]

    private init() {
        doctorPresetsText = UserDefaults.standard.string(forKey: Keys.doctorPresets) ?? ""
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
            return "Custom lab task"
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

    func addCustomTask() {
        taskCatalog.append(.custom())
    }

    func saveSettings() {
        doctorPresetsText = doctorPresetsText.trimmingCharacters(in: .whitespacesAndNewlines)
        defaultTechnicianName = defaultTechnicianName.trimmingCharacters(in: .whitespacesAndNewlines)
        taskCatalog = Self.mergedTaskCatalog(with: taskCatalog)

        UserDefaults.standard.set(doctorPresetsText, forKey: Keys.doctorPresets)
        UserDefaults.standard.set(defaultTechnicianName, forKey: Keys.defaultTechnicianName)
        UserDefaults.standard.set(combinedSectionsEnabled, forKey: Keys.combinedSectionsEnabled)
        UserDefaults.standard.set(labExportEnabled, forKey: Keys.labExportEnabled)

        if let data = try? JSONEncoder().encode(taskCatalog) {
            UserDefaults.standard.set(data, forKey: Keys.taskCatalog)
        }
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
                    isBuiltIn: true
                )
                continue
            }

            guard seenCustomKeys.insert(sanitized.key).inserted else { continue }
            customTasks.append(
                LabTaskCatalogItem(
                    key: sanitized.key,
                    displayName: sanitized.displayName,
                    defaultTurnaroundDays: sanitized.defaultTurnaroundDays,
                    isBuiltIn: false
                )
            )
        }

        let builtIns = builtInOrder.compactMap { builtInsByKey[$0] }
        return builtIns + customTasks
    }
}
