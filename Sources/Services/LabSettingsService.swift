import Foundation

final class LabSettingsService: ObservableObject {
    static let shared = LabSettingsService()

    private enum Keys {
        static let doctorPresets = "LabDoctorPresets"
        static let defaultTechnicianName = "LabDefaultTechnicianName"
        static let combinedSectionsEnabled = "LabCombinedSectionsEnabled"
        static let labExportEnabled = "LabExportEnabled"
    }

    @Published var doctorPresetsText: String
    @Published var defaultTechnicianName: String
    @Published var combinedSectionsEnabled: Bool
    @Published var labExportEnabled: Bool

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
    }

    var doctorPresets: [String] {
        doctorPresetsText
            .components(separatedBy: CharacterSet(charactersIn: ",\n"))
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
    }

    func resolvedTechnicianName(fallback: String? = nil) -> String? {
        let stored = defaultTechnicianName.trimmingCharacters(in: .whitespacesAndNewlines)
        if !stored.isEmpty {
            return stored
        }
        let fallbackValue = (fallback ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return fallbackValue.isEmpty ? nil : fallbackValue
    }

    func saveSettings() {
        doctorPresetsText = doctorPresetsText.trimmingCharacters(in: .whitespacesAndNewlines)
        defaultTechnicianName = defaultTechnicianName.trimmingCharacters(in: .whitespacesAndNewlines)
        UserDefaults.standard.set(doctorPresetsText, forKey: Keys.doctorPresets)
        UserDefaults.standard.set(defaultTechnicianName, forKey: Keys.defaultTechnicianName)
        UserDefaults.standard.set(combinedSectionsEnabled, forKey: Keys.combinedSectionsEnabled)
        UserDefaults.standard.set(labExportEnabled, forKey: Keys.labExportEnabled)
    }
}
