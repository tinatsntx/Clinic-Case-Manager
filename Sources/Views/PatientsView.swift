import SwiftUI
import SwiftData

struct PatientsView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\.lastName), SortDescriptor(\.firstName)]) private var patients: [Patient]
    @State private var search: String = ""
    @State private var showAdd: Bool = false

    private var filtered: [Patient] {
        guard !search.isEmpty else { return patients }
        return patients.filter {
            $0.fullName.localizedCaseInsensitiveContains(search)
                || ($0.phone ?? "").localizedCaseInsensitiveContains(search)
                || ($0.email ?? "").localizedCaseInsensitiveContains(search)
        }
    }

    var body: some View {
        NavigationStack {
            List {
                ForEach(filtered) { p in
                    NavigationLink {
                        PatientDetailView(patient: p)
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(p.fullName).bold()
                                Spacer()
                                Text(p.riskLevel.rawValue.capitalized)
                                    .font(.caption2).padding(.horizontal, 6).padding(.vertical, 2)
                                    .background(riskColor(p.riskLevel).opacity(0.15))
                                    .clipShape(Capsule())
                            }
                            Text("DOB: \(p.dateOfBirth.formatted(date: .abbreviated, time: .omitted))  •  Age \(p.age)")
                                .font(.caption).foregroundStyle(.secondary)
                            if let phone = p.phone { Text(phone).font(.caption2).foregroundStyle(.secondary) }
                        }
                    }
                }
                .onDelete(perform: delete)
            }
            .searchable(text: $search, prompt: "Search patients")
            .navigationTitle("Patients")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { showAdd = true }) {
                        Image(systemName: "plus")
                    }
                }
            }
            .sheet(isPresented: $showAdd) {
                AddPatientSheet()
                    .presentationDetents([.medium, .large])
            }
        }
    }

    private func delete(at offsets: IndexSet) {
        for index in offsets {
            modelContext.delete(filtered[index])
        }
        try? modelContext.save()
    }

    private func riskColor(_ level: RiskLevel) -> Color {
        switch level {
        case .low: return .green
        case .medium: return .orange
        case .high: return .red
        }
    }
}

struct AddPatientSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext

    @State private var firstName: String = ""
    @State private var lastName: String = ""
    @State private var dob: Date = Calendar.current.date(byAdding: .year, value: -30, to: .now)!
    @State private var phone: String = ""
    @State private var email: String = ""
    @State private var insurance: String = ""
    @State private var risk: RiskLevel = .low

    var body: some View {
        NavigationStack {
            Form {
                Section("Identity") {
                    TextField("First name", text: $firstName)
                    TextField("Last name", text: $lastName)
                    DatePicker("Date of birth", selection: $dob, displayedComponents: .date)
                }
                Section("Contact") {
                    TextField("Phone", text: $phone)
                    TextField("Email", text: $email)
                    TextField("Insurance", text: $insurance)
                }
                Section("Risk") {
                    Picker("Risk level", selection: $risk) {
                        ForEach(RiskLevel.allCases) { level in
                            Text(level.rawValue.capitalized).tag(level)
                        }
                    }
                }
            }
            .navigationTitle("New Patient")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        let p = Patient(firstName: firstName,
                                        lastName: lastName,
                                        dateOfBirth: dob,
                                        phone: phone.isEmpty ? nil : phone,
                                        email: email.isEmpty ? nil : email,
                                        insurance: insurance.isEmpty ? nil : insurance,
                                        risk: risk)
                        modelContext.insert(p)
                        try? modelContext.save()
                        dismiss()
                    }.disabled(firstName.isEmpty || lastName.isEmpty)
                }
            }
        }
    }
}
