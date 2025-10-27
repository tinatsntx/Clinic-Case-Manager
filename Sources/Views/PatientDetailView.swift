import SwiftUI
import SwiftData

struct PatientDetailView: View {
    @Environment(\.modelContext) private var modelContext
    let patient: Patient

    // Use queries filtered by patient.id
    @Query private var allTasks: [TaskItem]
    @Query private var allNotes: [CaseNote]
    @Query private var allAppts: [Appointment]

    private var tasks: [TaskItem] {
        allTasks.filter { $0.patientID == patient.id }.sorted { ($0.dueDate ?? .distantFuture) < ($1.dueDate ?? .distantFuture) }
    }
    private var notes: [CaseNote] {
        allNotes.filter { $0.patientID == patient.id }.sorted { $0.createdAt > $1.createdAt }
    }
    private var appts: [Appointment] {
        allAppts.filter { $0.patientID == patient.id }.sorted { $0.startsAt < $1.startsAt }
    }

    @State private var newNote: String = ""
    @State private var newTaskTitle: String = ""
    @State private var newTaskDate: Date = .now

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header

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
                            let t = TaskItem(patientID: patient.id, title: newTaskTitle, dueDate: newTaskDate)
                            modelContext.insert(t); try? modelContext.save()
                            newTaskTitle = ""
                        } label: { Label("Add Task", systemImage: "plus.circle.fill") }
                        .disabled(newTaskTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }

                GroupBox("Notes") {
                    ForEach(notes) { note in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(note.text)
                            Text(note.createdAt, style: .date).font(.caption2).foregroundStyle(.secondary)
                        }
                        Divider()
                    }
                    VStack {
                        TextField("Add a note…", text: $newNote, axis: .vertical)
                        HStack {
                            Spacer()
                            Button("Save Note") {
                                let n = CaseNote(patientID: patient.id, text: newNote)
                                modelContext.insert(n); try? modelContext.save()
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
                        let a = Appointment(patientID: patient.id, startsAt: Calendar.current.date(byAdding: .day, value: 7, to: .now)!, location: "Clinic", purpose: "Follow-up")
                        modelContext.insert(a); try? modelContext.save()
                    } label: { Label("Add appointment next week", systemImage: "calendar.badge.plus") }
                }
            }
            .padding()
        }
        .navigationTitle(patient.fullName)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                NavigationLink("Edit") {
                    EditPatientView(patient: patient)
                }
            }
        }
    }

    var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                VStack(alignment: .leading) {
                    Text(patient.fullName).font(.title).bold()
                    Text("DOB: \(patient.dateOfBirth.formatted(date: .abbreviated, time: .omitted)) • Age \(patient.age)")
                        .font(.subheadline).foregroundStyle(.secondary)
                    if let phone = patient.phone { Text(phone).font(.subheadline) }
                    if let email = patient.email { Text(email).font(.subheadline) }
                    if let ins = patient.insurance { Text("Insurance: \(ins)").font(.subheadline) }
                }
                Spacer()
                Text(patient.riskLevel.rawValue.capitalized)
                    .font(.caption).padding(.horizontal, 8).padding(.vertical, 4)
                    .background(Color.orange.opacity(0.15))
                    .clipShape(Capsule())
            }
        }
    }
}

struct TaskRow: View {
    @Environment(\.modelContext) private var modelContext
    @Bindable var task: TaskItem

    var body: some View {
        HStack {
            Button {
                task.taskStatus = task.taskStatus == .completed ? .pending : .completed
                try? modelContext.save()
            } label: {
                Image(systemName: task.taskStatus == .completed ? "checkmark.circle.fill" : "circle")
                    .imageScale(.large)
            }
            .buttonStyle(.plain)
            VStack(alignment: .leading) {
                Text(task.title).strikethrough(task.taskStatus == .completed)
                if let due = task.dueDate {
                    Text(due, style: .date).font(.caption).foregroundStyle(.secondary)
                }
            }
            Spacer()
        }
    }
}

struct EditPatientView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Bindable var patient: Patient
    @State private var risk: RiskLevel = .low

    var body: some View {
        Form {
            Section("Identity") {
                TextField("First name", text: $patient.firstName)
                TextField("Last name", text: $patient.lastName)
                DatePicker("Date of birth", selection: $patient.dateOfBirth, displayedComponents: .date)
            }
            Section("Contact") {
                TextField("Phone", text: Binding($patient.phone, replacingNilWith: ""))
                TextField("Email", text: Binding($patient.email, replacingNilWith: ""))
                TextField("Insurance", text: Binding($patient.insurance, replacingNilWith: ""))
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
                Button("Save") { try? modelContext.save(); dismiss() }
            }
        }
    }
}

extension Binding where Value == String? {
    init(_ base: Binding<String?>, replacingNilWith defaultValue: String) {
        self.init(
            get: { base.wrappedValue ?? defaultValue },
            set: { base.wrappedValue = $0.isEmpty ? nil : $0 }
        )
    }
}
