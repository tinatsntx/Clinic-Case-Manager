import SwiftUI

/// Uses the presenting Lab view's roster; never fetches or caches another store's doctors.
struct LabDoctorPickerSheet: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var doctorActivity = DoctorActivityStore.shared
    @State private var searchText = ""

    let doctorOptions: [String]
    let doctorContacts: [DoctorContact]
    let selectedDoctor: String
    let onSelect: (String) -> Void

    var body: some View {
        let choices = LabDoctorRankingService.quickLogPickerChoices(
            in: doctorOptions,
            activity: doctorActivity.resolver(contacts: doctorContacts)
        )
        let matchingDoctors = LabDoctorRankingService.matchingDoctorNames(in: choices, searchText: searchText)
        NavigationStack {
            List {
                if choices.isEmpty {
                    ContentUnavailableView(
                        doctorOptions.isEmpty ? "No saved doctors" : "No active doctors",
                        systemImage: "person.crop.circle",
                        description: doctorOptions.isEmpty
                            ? Text("Add doctor contacts in Settings > Doctors or presets in Lab settings. You can also cancel and type a doctor in Quick Log.")
                            : Text("Add or reactivate a doctor in Settings > Doctors. You can also cancel and type a doctor in Quick Log.")
                    )
                } else if matchingDoctors.isEmpty {
                    ContentUnavailableView(
                        "No matching doctors",
                        systemImage: "magnifyingglass",
                        description: Text("Try another name, or cancel and type a doctor in Quick Log.")
                    )
                } else {
                    ForEach(matchingDoctors, id: \.self) { doctor in
                        let isSelected = DoctorDailyReportService.doctorIdentityKey(doctor)
                            == DoctorDailyReportService.doctorIdentityKey(selectedDoctor)
                        Button {
                            onSelect(doctor)
                            dismiss()
                        } label: {
                            HStack {
                                Text(doctor)
                                    .foregroundStyle(.primary)
                                Spacer()
                                if isSelected {
                                    Image(systemName: "checkmark")
                                        .accessibilityHidden(true)
                                }
                            }
                            .contentShape(Rectangle())
                        }
                        .accessibilityAddTraits(isSelected ? .isSelected : [])
                    }
                }
            }
            .navigationTitle("Choose doctor")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $searchText, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search doctors")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .accessibilityIdentifier("lab.doctor.cancel")
                }
            }
        }
    }
}
