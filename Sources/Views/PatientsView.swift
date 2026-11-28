import PhotosUI
import SwiftData
import SwiftUI
import UIKit

private enum PatientRiskFilter: String, CaseIterable, Identifiable {
    case all = "All"
    case high = "High"
    case medium = "Medium"
    case low = "Low"
    case openCDL = "Open CDL"

    var id: String { rawValue }
}

struct PatientsView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var cdlCases: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\TaskItem.updatedAt, order: .reverse)]) private var tasks: [TaskItem]

    @State private var search: String = ""
    @State private var selectedRiskFilter: PatientRiskFilter = .all
    @State private var showAdd: Bool = false
    @State private var listAlertMessage: String?
    @State private var removalSelection: [(Patient, DeviceRecordRemovalRevision)] = []
    @State private var showRemovalConfirmation = false

    private var filtered: [Patient] {
        patients.filter { patient in
            let matchesRisk: Bool = {
                switch selectedRiskFilter {
                case .all:
                    return true
                case .high:
                    return patient.riskLevel == .high
                case .medium:
                    return patient.riskLevel == .medium
                case .low:
                    return patient.riskLevel == .low
                case .openCDL:
                    return openCDLCaseCount(for: patient) > 0
                }
            }()

            let matchesSearch: Bool = {
                guard !search.isEmpty else { return true }
                return patient.displayLabel.localizedCaseInsensitiveContains(search)
                    || patient.lastName.localizedCaseInsensitiveContains(search)
                    || patient.last4.localizedCaseInsensitiveContains(search)
            }()

            return matchesRisk && matchesSearch
        }
    }

    private var highRiskCount: Int {
        patients.filter { $0.riskLevel == .high }.count
    }

    private var withOpenCDLCount: Int {
        patients.filter { openCDLCaseCount(for: $0) > 0 }.count
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 12) {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(PatientRiskFilter.allCases) { filter in
                                    Button(filter.rawValue) {
                                        withAnimation(.easeInOut(duration: 0.15)) {
                                            selectedRiskFilter = filter
                                        }
                                    }
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(selectedRiskFilter == filter ? ClinicVAColor.selectedField : ClinicVAColor.divider.opacity(0.65))
                                    .clipShape(Capsule())
                                    .foregroundStyle(selectedRiskFilter == filter ? ClinicVAColor.primaryBlue : ClinicVAColor.text)
                                }
                            }
                            .padding(.vertical, 2)
                        }
                        TextField("Search patients...", text: $search)
                    }
                    .padding(.vertical, 4)
                }

                Section("At a glance") {
                    HStack(spacing: 10) {
                        statCardButton(filter: .all, title: "Patients", value: patients.count, tint: ClinicVAColor.primaryBlue)
                        statCardButton(filter: .high, title: "High Risk", value: highRiskCount, tint: ClinicVAColor.statusLate)
                        statCardButton(filter: .openCDL, title: "Open CDL", value: withOpenCDLCount, tint: ClinicVAColor.statusOutsourced)
                    }
                    .listRowInsets(EdgeInsets(top: 6, leading: 0, bottom: 6, trailing: 0))
                }

                if filtered.isEmpty {
                    Section {
                        ContentUnavailableView(
                            patients.isEmpty ? "No patients yet" : "No matching patients",
                            systemImage: patients.isEmpty ? "person.crop.circle" : "person.crop.circle.badge.exclamationmark",
                            description: Text(patients.isEmpty ? "Add a patient to get started." : "Try a different search or risk filter.")
                        )
                    }
                } else {
                    Section("Patients") {
                        ForEach(filtered) { patient in
                            NavigationLink {
                                PatientDetailView(patient: patient)
                            } label: {
                                VStack(alignment: .leading, spacing: 8) {
                                    HStack {
                                        Text(patient.displayLabel)
                                            .font(.headline)
                                        Spacer()
                                        Text(patient.riskLevel.rawValue.capitalized)
                                            .font(.caption2.weight(.semibold))
                                            .padding(.horizontal, 8)
                                            .padding(.vertical, 5)
                                            .background(riskColor(patient.riskLevel).opacity(0.15), in: Capsule())
                                    }
                                    Text("DoD last4: \(patient.last4)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)

                                    HStack(spacing: 14) {
                                        Text("Open Tasks: \(openTaskCount(for: patient))")
                                        Text("CDL Open: \(openCDLCaseCount(for: patient))")
                                    }
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                }
                            }
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                Button(role: .destructive) {
                                    confirmRemoval([patient])
                                } label: {
                                    Label("Delete", systemImage: "trash")
                                }
                            }
                        }
                        .onDelete { offsets in confirmRemoval(offsets.map { filtered[$0] }) }
                    }
                }
            }
            .clinicScreenSurface()
            .navigationTitle("Patients")
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    EditButton()
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { showAdd = true }) {
                        Label("New Patient", systemImage: "plus")
                    }
                }
            }
            .sheet(isPresented: $showAdd) {
                AddPatientSheet()
                    .presentationDetents([.medium, .large])
            }
            .confirmationDialog("Remove selected patients from this phone?", isPresented: $showRemovalConfirmation) {
                Button("Remove", role: .destructive) { removeSelectedPatients() }
                Button("Cancel", role: .cancel) { removalSelection = [] }
            } message: {
                let state = try? WebCDLSyncStateStore.currentClinicStore().deviceRecordStore.load()
                if removalSelection.contains(where: { state?.mayHaveClinicCopy(.patient, id: $0.0.id) == true }) {
                    if removalSelection.contains(where: { $0.1.hasLinkedCaseRecords }) {
                        Text("Removes it from this phone only. The clinic copy stays. Linked case records are also removed from this phone.")
                    } else {
                        Text("Removes it from this phone only. The clinic copy stays.")
                    }
                } else if removalSelection.contains(where: { $0.1.hasLinkedCaseRecords }) {
                    Text("Their linked case records are removed too.")
                }
            }
            .alert("Patients", isPresented: Binding(
                get: { listAlertMessage != nil },
                set: { if !$0 { listAlertMessage = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(listAlertMessage ?? "")
            }
            .onAppear {
                _ = PatientCaseLinker.backfillPatientsFromCases(in: modelContext)
            }
        }
    }

    private func confirmRemoval(_ patients: [Patient]) {
        do {
            removalSelection = try patients.map { ($0, try $0.removalRevision(in: modelContext)) }
            showRemovalConfirmation = true
        } catch {
            listAlertMessage = error.localizedDescription
        }
    }

    private func removeSelectedPatients() {
        defer { removalSelection = [] }
        do {
            for (patient, revision) in removalSelection {
                guard !patient.isDeleted, try patient.removalRevision(in: modelContext) == revision else {
                    throw Patient.RemovalError.changedSinceConfirmation
                }
            }
            if modelContext.hasChanges { try modelContext.save() }
            do {
                let scope = WebCDLSyncStateStore.currentClinicStore().deviceRecordBackendScope
                for (patient, _) in removalSelection {
                    try patient.deleteFromPhone(in: modelContext, backendScope: scope, removeLinkedWork: false)
                }
                try modelContext.save()
            } catch {
                modelContext.rollback()
                throw error
            }
        } catch {
            listAlertMessage = error.localizedDescription
        }
    }

    private func openTaskCount(for patient: Patient) -> Int {
        tasks.filter { $0.patientID == patient.id && $0.taskStatus != .completed && $0.taskStatus != .canceled }.count
    }

    private func openCDLCaseCount(for patient: Patient) -> Int {
        linkedCDLCases(for: patient).filter { $0.status.lowercased() != "completed" }.count
    }

    private func riskColor(_ level: RiskLevel) -> Color {
        ClinicVAColor.risk(level)
    }

    private func linkedCDLCases(for patient: Patient) -> [CDLCaseLog] {
        cdlCases.filter { PatientCaseLinker.matches($0, patient: patient) }
    }

    @ViewBuilder
    private func statCardButton(filter: PatientRiskFilter, title: String, value: Int, tint: Color) -> some View {
        Button {
            withAnimation(.easeInOut(duration: 0.15)) {
                selectedRiskFilter = filter
            }
        } label: {
            SummaryStatCard(
                title: title,
                value: value,
                tint: tint,
                isSelected: selectedRiskFilter == filter,
                borderWidth: 1.5
            )
        }
        .buttonStyle(.plain)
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
    @State private var saveErrorMessage: String?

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
                        Text(err).font(.footnote).foregroundStyle(ClinicVAColor.statusDueSoon)
                } else {
                        Text("Ticket image/text is not stored - only the last4 you save.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }

                Section("Identity") {
                    TextField("Last name", text: $lastName)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .onChange(of: lastName) { _, newValue in
                            lastName = newValue.uppercased()
                        }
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
                            last4 = Patient.last4Input(newValue)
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
            .clinicScreenSurface()
            .navigationTitle("New Patient")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        savePatient()
                    }
                    .disabled(firstInitial.isEmpty || lastName.isEmpty || !Patient.isValidLast4(last4))
                }
            }
            .onChange(of: ticketPhotoItem) { _, _ in
                Task { await loadTicketImage() }
            }
            .alert("Couldn’t save patient", isPresented: Binding(
                get: { saveErrorMessage != nil },
                set: { if !$0 { saveErrorMessage = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(saveErrorMessage ?? "")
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

    private func savePatient() {
        guard Patient.isValidLast4(last4) else { return }
        let patient = Patient(
            firstName: firstInitial,
            lastName: lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased(),
            last4: last4,
            risk: risk
        )
        modelContext.insert(patient)
        do {
            try modelContext.save()
            dismiss()
        } catch {
            modelContext.delete(patient)
            saveErrorMessage = error.localizedDescription
        }
    }
}
