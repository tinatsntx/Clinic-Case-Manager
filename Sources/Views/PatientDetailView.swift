import SwiftUI
import SwiftData

struct PatientDetailView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    let patient: Patient

    @Query private var allTasks: [TaskItem]
    @Query private var allNotes: [CaseNote]
    @Query private var allAppts: [Appointment]
    @Query private var allCDLCases: [CDLCaseLog]

    private var tasks: [TaskItem] {
        allTasks
            .filter { $0.patientID == patient.id }
            .sorted { ($0.dueDate ?? .distantFuture) < ($1.dueDate ?? .distantFuture) }
    }

    private var notes: [CaseNote] {
        allNotes
            .filter { $0.patientID == patient.id }
            .sorted { $0.createdAt > $1.createdAt }
    }

    private var appts: [Appointment] {
        allAppts
            .filter { $0.patientID == patient.id }
            .sorted { $0.startsAt < $1.startsAt }
    }

    private var cdlCases: [CDLCaseLog] {
        allCDLCases
            .filter { PatientCaseLinker.matches($0, patient: patient) }
            .sorted { $0.date > $1.date }
    }

    @State private var newNote: String = ""
    @State private var newTaskTitle: String = ""
    @State private var newTaskDate: Date = .now
    @State private var showDeleteConfirm: Bool = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header

                GroupBox("CDL Cases") {
                    if cdlCases.isEmpty {
                        Text("No linked CDL cases.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(cdlCases.prefix(12)) { row in
                            NavigationLink {
                                CDLCaseDetailView(row: row)
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(row.docCaseId ?? row.patientId).bold()
                                    Text(row.status).font(.caption).foregroundStyle(.secondary)
                                    if let due = row.requestedReturnDate {
                                        Text("Return: \(due.formatted(date: .abbreviated, time: .omitted))")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                }
                            }
                            Divider()
                        }
                    }
                }

                GroupBox("Tasks") {
                    if tasks.isEmpty {
                        Text("No tasks yet.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(tasks) { task in
                            TaskRow(task: task)
                                .contextMenu {
                                    Button("Complete") { task.taskStatus = .completed; try? modelContext.save() }
                                    Button("Delete", role: .destructive) { modelContext.delete(task); try? modelContext.save() }
                                }
                            Divider()
                        }
                    }

                    VStack(alignment: .leading) {
                        TextField("New task title", text: $newTaskTitle)
                        DatePicker("Due", selection: $newTaskDate, displayedComponents: [.date, .hourAndMinute])
                        Button {
                            let task = TaskItem(patientID: patient.id, title: newTaskTitle, dueDate: newTaskDate)
                            modelContext.insert(task)
                            try? modelContext.save()
                            newTaskTitle = ""
                        } label: {
                            Label("Add Task", systemImage: "plus.circle.fill")
                        }
                        .disabled(newTaskTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }

                GroupBox("Notes") {
                    ForEach(notes) { note in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(note.text)
                            Text(note.createdAt, style: .date)
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                        Divider()
                    }
                    VStack {
                        TextField("Add a note", text: $newNote, axis: .vertical)
                        HStack {
                            Spacer()
                            Button("Save Note") {
                                let note = CaseNote(patientID: patient.id, text: newNote)
                                modelContext.insert(note)
                                try? modelContext.save()
                                newNote = ""
                            }
                            .disabled(newNote.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    }
                }

                GroupBox("Appointments") {
                    ForEach(appts) { appt in
                        AppointmentRow(appt: appt)
                        Divider()
                    }
                    Button {
                        let appt = Appointment(
                            patientID: patient.id,
                            startsAt: Calendar.current.date(byAdding: .day, value: 7, to: .now)!,
                            location: "Clinic",
                            purpose: "Follow-up"
                        )
                        modelContext.insert(appt)
                        try? modelContext.save()
                    } label: {
                        Label("Add appointment next week", systemImage: "calendar.badge.plus")
                    }
                }
            }
            .padding()
        }
        .navigationTitle("Patient")
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                NavigationLink("Edit") {
                    EditPatientView(patient: patient)
                }
            }
            ToolbarItem(placement: .navigationBarTrailing) {
                Button(role: .destructive) {
                    showDeleteConfirm = true
                } label: {
                    Image(systemName: "trash")
                }
            }
        }
        .confirmationDialog("Delete this patient?", isPresented: $showDeleteConfirm) {
            Button("Delete Patient", role: .destructive) {
                deletePatient()
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(patient.displayLabel)
                        .font(.title)
                        .bold()
                    Text("DoD last4: \(patient.last4)")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Text(patient.riskLevel.rawValue.capitalized)
                    .font(.caption)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(Color.orange.opacity(0.15))
                    .clipShape(Capsule())
            }
        }
    }

    private func deletePatient() {
        for task in allTasks where task.patientID == patient.id {
            modelContext.delete(task)
        }
        for note in allNotes where note.patientID == patient.id {
            modelContext.delete(note)
        }
        for appt in allAppts where appt.patientID == patient.id {
            modelContext.delete(appt)
        }
        modelContext.delete(patient)
        try? modelContext.save()
        dismiss()
    }
}

struct TaskRow: View {
    @Environment(\.modelContext) private var modelContext
    @Bindable var task: TaskItem
    var patientLabel: String? = nil
    var showStatusMenu: Bool = true

    private var isOverdue: Bool {
        guard let due = task.dueDate else { return false }
        guard task.taskStatus != .completed && task.taskStatus != .canceled else { return false }
        return Calendar.current.startOfDay(for: due) < Calendar.current.startOfDay(for: .now)
    }

    private var dueStyle: Color {
        if isOverdue { return .red }
        guard let due = task.dueDate else { return .secondary }
        if Calendar.current.isDateInToday(due) && task.taskStatus != .completed && task.taskStatus != .canceled {
            return .orange
        }
        return .secondary
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Button {
                task.taskStatus = task.taskStatus == .completed ? .pending : .completed
                task.updatedAt = .now
                try? modelContext.save()
            } label: {
                Image(systemName: task.taskStatus == .completed ? "checkmark.circle.fill" : "circle")
                    .imageScale(.large)
                    .foregroundStyle(task.taskStatus == .completed ? .green : .secondary)
            }
            .buttonStyle(.plain)

            VStack(alignment: .leading, spacing: 5) {
                Text(task.title)
                    .font(.body.weight(.semibold))
                    .strikethrough(task.taskStatus == .completed)

                if let patientLabel, !patientLabel.isEmpty {
                    Text(patientLabel)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                if let due = task.dueDate {
                    HStack(spacing: 6) {
                        Image(systemName: isOverdue ? "exclamationmark.triangle.fill" : "calendar")
                        Text(due, style: .date)
                        Text(due, style: .time)
                    }
                    .font(.caption)
                    .foregroundStyle(dueStyle)
                } else {
                    Text("No due date")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            Spacer(minLength: 8)

            if showStatusMenu {
                Menu {
                    ForEach(TaskStatus.allCases) { status in
                        Button(statusLabel(status), systemImage: statusIcon(status)) {
                            task.taskStatus = status
                            task.updatedAt = .now
                            try? modelContext.save()
                        }
                    }
                } label: {
                    Text(statusLabel(task.taskStatus))
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(statusColor(task.taskStatus).opacity(0.18))
                        .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func statusLabel(_ status: TaskStatus) -> String {
        switch status {
        case .pending: return "Pending"
        case .inProgress: return "In Progress"
        case .completed: return "Completed"
        case .canceled: return "Canceled"
        }
    }

    private func statusIcon(_ status: TaskStatus) -> String {
        switch status {
        case .pending: return "clock"
        case .inProgress: return "play.fill"
        case .completed: return "checkmark"
        case .canceled: return "xmark"
        }
    }

    private func statusColor(_ status: TaskStatus) -> Color {
        switch status {
        case .pending: return .gray
        case .inProgress: return .blue
        case .completed: return .green
        case .canceled: return .red
        }
    }
}

struct EditPatientView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Bindable var patient: Patient

    var body: some View {
        Form {
            Section("Identity") {
                TextField("Last name", text: $patient.lastName)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                TextField("First initial", text: $patient.firstName)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .onChange(of: patient.firstName) { _, newValue in
                        let trimmed = newValue.trimmingCharacters(in: .whitespacesAndNewlines)
                        patient.firstName = trimmed.first.map { String($0).uppercased() } ?? ""
                    }
                TextField("DoD ID last4", text: $patient.last4)
                    .keyboardType(.numberPad)
                    .onChange(of: patient.last4) { _, newValue in
                        let digitsOnly = newValue.filter(\.isNumber)
                        patient.last4 = String(digitsOnly.prefix(4))
                    }
            }
            Section("Risk") {
                Picker("Risk level", selection: Binding(
                    get: { patient.riskLevel },
                    set: { patient.riskLevel = $0 }
                )) {
                    ForEach(RiskLevel.allCases) { level in
                        Text(level.rawValue.capitalized).tag(level)
                    }
                }
            }
        }
        .navigationTitle("Edit Patient")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") {
                    sanitize(patient: patient)
                    try? modelContext.save()
                    dismiss()
                }
                .disabled(patient.firstName.isEmpty || patient.lastName.isEmpty || patient.last4.count != 4)
            }
        }
        .onAppear {
            sanitize(patient: patient)
        }
    }

    private func sanitize(patient: Patient) {
        patient.lastName = patient.lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let trimmedInitial = patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines)
        patient.firstName = trimmedInitial.first.map { String($0).uppercased() } ?? ""
        patient.last4 = String(patient.last4.filter(\.isNumber).prefix(4))

        patient.phone = nil
        patient.email = nil
        patient.insurance = nil
        patient.dateOfBirth = Date(timeIntervalSince1970: 0)
    }
}
