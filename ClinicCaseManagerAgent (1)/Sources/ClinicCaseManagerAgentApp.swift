import SwiftUI
import SwiftData
import LocalAuthentication

@main
struct ClinicCaseManagerAgentApp: App {
    var container: ModelContainer = {
        do {
            return try ModelContainer(for: Patient.self,
                                      CaseRecord.self,
                                      TaskItem.self,
                                      CaseNote.self,
                                      Appointment.self,
                                      CDLCaseLog.self) // <- add CDL model
        } catch {
            fatalError("Failed to create ModelContainer: \(error)")
        }
    }()

    var body: some Scene {
        WindowGroup {
            RootView()
                .modelContainer(container)
        }
    }
}
