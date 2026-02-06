import SwiftUI
import SwiftData
import PhotosUI
import UIKit

struct PatientsView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var cdlCases: [CDLCaseLog]
    @State private var search: String = ""
    @State private var showAdd: Bool = false

    private var filtered: [Patient] {
        guard !search.isEmpty else { return patients }
        return patients.filter { patient in
            patient.displayLabel.localizedCaseInsensitiveContains(search)
                || patient.lastName.localizedCaseInsensitiveContains(search)
                || patient.last4.localizedCaseInsensitiveContains(search)
        }
    }

    var body: some View {
        NavigationStack {
            List {
                ForEach(filtered) { patient in
                    NavigationLink {
                        PatientDetailView(patient: patient)
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(patient.displayLabel).bold()
                                Spacer()
                                Text(patient.riskLevel.rawValue.capitalized)
                                    .font(.caption2).padding(.horizontal, 6).padding(.vertical, 2)
                                    .background(riskColor(patient.riskLevel).opacity(0.15))
                                    .clipShape(Capsule())
                            }
                            Text("DoD last4: \(patient.last4)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            let linked = linkedCDLCases(for: patient)
                            if !linked.isEmpty {
                                let openCount = linked.filter { $0.status.lowercased() != "completed" }.count
                                Text("CDL cases: \(linked.count) total, \(openCount) open")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        Button(role: .destructive) {
                            delete(patient)
                        } label: {
                            Label("Delete", systemImage: "trash")
                        }
                    }
                }
                .onDelete(perform: delete)
            }
            .searchable(text: $search, prompt: "Search patients")
            .navigationTitle("Patients")
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    EditButton()
                }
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
            .onAppear {
                _ = PatientCaseLinker.backfillPatientsFromCases(in: modelContext)
            }
        }
    }

    private func delete(at offsets: IndexSet) {
        for index in offsets {
            modelContext.delete(filtered[index])
        }
        try? modelContext.save()
    }

    private func delete(_ patient: Patient) {
        modelContext.delete(patient)
        try? modelContext.save()
    }

    private func riskColor(_ level: RiskLevel) -> Color {
        switch level {
        case .low: return .green
        case .medium: return .orange
        case .high: return .red
        }
    }

    private func linkedCDLCases(for patient: Patient) -> [CDLCaseLog] {
        cdlCases.filter { PatientCaseLinker.matches($0, patient: patient) }
    }
}

struct AddPatientSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext

    @State private var lastName: String = ""
    @State private var firstInitial: String = ""
    @State private var last4: String = ""
    @State private var risk: RiskLevel = .low

    @State private var ticketPhotoItem: PhotosPickerItem?
    @State private var ticketImage: UIImage?
    @State private var extracting: Bool = false
    @State private var extractError: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Work ticket scan") {
                    PhotosPicker(selection: $ticketPhotoItem, matching: .images) {
                        Label("Select ticket photo", systemImage: "doc.text.viewfinder")
                    }

                    if let img = ticketImage {
                        Image(uiImage: img)
                            .resizable()
                            .scaledToFit()
                            .frame(maxHeight: 160)
                    }

                    if extracting {
                        ProgressView("Extracting DoD ID last4...")
                    } else {
                        Button("Extract DoD ID last4") {
                            Task { await extractDodLast4() }
                        }
                        .disabled(ticketImage == nil)
                    }

                    if let err = extractError {
                        Text(err).font(.footnote).foregroundStyle(.orange)
                    } else {
                        Text("Ticket image/text is not stored-only the last4 you save.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }

                Section("Identity") {
                    TextField("Last name", text: $lastName)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                    TextField("First initial", text: $firstInitial)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .onChange(of: firstInitial) { _, newValue in
                            let trimmed = newValue.trimmingCharacters(in: .whitespacesAndNewlines)
                            firstInitial = trimmed.first.map { String($0).uppercased() } ?? ""
                        }
                    TextField("DoD ID last4", text: $last4)
                        .keyboardType(.numberPad)
                        .onChange(of: last4) { _, newValue in
                            let digitsOnly = newValue.filter(\.isNumber)
                            last4 = String(digitsOnly.prefix(4))
                        }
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
                        let patient = Patient(firstName: firstInitial,
                                              lastName: lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased(),
                                              last4: last4,
                                              risk: risk)
                        modelContext.insert(patient)
                        try? modelContext.save()
                        dismiss()
                    }
                    .disabled(firstInitial.isEmpty || lastName.isEmpty || last4.count != 4)
                }
            }
            .onChange(of: ticketPhotoItem) { _, _ in
                Task { await loadTicketImage() }
            }
        }
    }

    private func loadTicketImage() async {
        guard let ticketPhotoItem else { return }
        extractError = nil
        if let data = try? await ticketPhotoItem.loadTransferable(type: Data.self),
           let img = UIImage(data: data) {
            ticketImage = img
        }
    }

    private func extractDodLast4() async {
        guard let img = ticketImage else { return }
        extracting = true
        defer { extracting = false }

        do {
            let text = try await OcrParser.recognizeText(in: img)
            if let found = DodIdParser.extractLast4(from: text) {
                last4 = found
                extractError = nil
            } else {
                extractError = "Couldn't find a DoD ID number in the scan. You can type the last 4 manually."
            }
        } catch {
            extractError = "OCR failed: \(error.localizedDescription)"
        }
    }
}
