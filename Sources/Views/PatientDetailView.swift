import SwiftUI
import SwiftData

struct PatientDetailView: View {
    @State private var taskRemoval: (TaskItem, DeviceRecordRemovalRevision)?
    @State private var showTaskRemoval = false

    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    let patient: Patient

    @Query private var allTasks: [TaskItem]
    @Query private var allNotes: [CaseNote]
    @Query private var allAppts: [Appointment]
    @Query private var allCDLCases: [CDLCaseLog]
    @Query private var allLabWork: [LabWorkLog]

    init(patient: Patient) {
        self.patient = patient
        let patientID: UUID? = patient.id
        _allTasks = Query(
            filter: #Predicate<TaskItem> { $0.patientID == patientID }
        )
        _allNotes = Query(
            filter: #Predicate<CaseNote> { $0.patientID == patientID },
            sort: [SortDescriptor(\CaseNote.createdAt, order: .reverse)]
        )
        _allAppts = Query(
            filter: #Predicate<Appointment> { $0.patientID == patientID },
            sort: [SortDescriptor(\Appointment.startsAt)]
        )
        _allCDLCases = Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)])
        _allLabWork = Query(
            filter: #Predicate<LabWorkLog> { !$0.isArchived },
            sort: [SortDescriptor(\LabWorkLog.receivedAt, order: .reverse)]
        )
    }

    private var tasks: [TaskItem] {
        allTasks
            .sorted { ($0.dueDate ?? .distantFuture) < ($1.dueDate ?? .distantFuture) }
    }

    private var notes: [CaseNote] {
        allNotes
    }

    private var appts: [Appointment] {
        allAppts
    }

    private var cdlCases: [CDLCaseLog] {
        let targetKey = PatientCaseLinker.identityKey(for: patient)
        return allCDLCases
            .filter { PatientCaseLinker.identityKey(for: $0) == targetKey }
    }

    private var labWork: [LabWorkLog] {
        allLabWork
            .filter { LabPatientLinkService.matches($0, patient: patient) }
    }

    @State private var newNote: String = ""
    @State private var newTaskTitle: String = ""
    @State private var newTaskDate: Date = .now
    @State private var removalRevision: DeviceRecordRemovalRevision?
    @State private var showDeleteConfirm: Bool = false
    @State private var detailAlertMessage: String?

    var body: some View {
        let patientCDLCases = cdlCases
        let patientLabWork = labWork
        let patientTasks = tasks
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) {
                header

                GroupBox("Cases") {
                    if patientCDLCases.isEmpty {
                        Text("No linked cases.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(patientCDLCases.prefix(12)) { row in
                            NavigationLink {
                                CDLCaseDetailView(row: row)
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(row.docCaseId ?? row.patientId).bold()
                                    Text(row.statusDisplayName).font(.caption).foregroundStyle(.secondary)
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

            GroupBox("In-House Lab") {
                if patientLabWork.isEmpty {
                    Text("No linked in-house lab work.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(patientLabWork.prefix(12)) { row in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(row.taskLabels.joined(separator: " / "))
                                    .bold()
                                Text(row.statusDisplayName)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                Text("Received: \(row.receivedAt.formatted(date: .abbreviated, time: .shortened))")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                if let dueAt = row.dueAt {
                                    Text("Due: \(dueAt.formatted(date: .abbreviated, time: .omitted))")
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                                if let linkedCDLCaseNumber = row.linkedCDLCaseNumber, !linkedCDLCaseNumber.isEmpty {
                                    Text(linkedCDLCaseNumber)
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Divider()
                        }
                    }
                }

                GroupBox("Tasks") {
                    if patientTasks.isEmpty {
                        Text("No tasks yet.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(patientTasks) { task in
                            TaskRow(task: task)
                                .contextMenu {
                                    Button("Complete") {
                                        updateTask(task, status: .completed)
                                    }
                                    Button("Delete", role: .destructive) {
                                        confirmTaskRemoval(task)
                                    }
                                }
                            Divider()
                        }
                    }

                    VStack(alignment: .leading) {
                        TextField("New task title", text: $newTaskTitle)
                        DatePicker("Due", selection: $newTaskDate, displayedComponents: [.date, .hourAndMinute])
                        Button {
                            let trimmedTitle = newTaskTitle.trimmingCharacters(in: .whitespacesAndNewlines)
                            let task = TaskItem(patientID: patient.id, title: trimmedTitle, dueDate: newTaskDate)
                            modelContext.insert(task)
                            if persist("Failed to add task") {
                                newTaskTitle = ""
                            } else {
                                modelContext.delete(task)
                            }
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
                                let trimmed = newNote.trimmingCharacters(in: .whitespacesAndNewlines)
                                let note = CaseNote(patientID: patient.id, text: trimmed)
                                modelContext.insert(note)
                                if persist("Failed to save note") {
                                    newNote = ""
                                } else {
                                    modelContext.delete(note)
                                }
                            }
                            .disabled(newNote.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    }
                }

                GroupBox("Appointments") {
                    ForEach(appts) { appt in
                        AppointmentRow(appt: appt, patientName: patient.fullName)
                        Divider()
                    }
                    Button {
                        let startsAt = Calendar.current.date(byAdding: .day, value: 7, to: .now) ?? .now
                        let appt = Appointment(
                            patientID: patient.id,
                            startsAt: startsAt,
                            location: "Clinic",
                            purpose: "Follow-up"
                        )
                        modelContext.insert(appt)
                        if !persist("Failed to add appointment") {
                            modelContext.delete(appt)
                        }
                    } label: {
                        Label("Add appointment next week", systemImage: "calendar.badge.plus")
                    }
                }
            }
            .padding()
        }
        .background(ClinicVAColor.background)
        .navigationTitle("Patient")
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                NavigationLink("Edit") {
                    EditPatientView(patient: patient)
                }
            }
            ToolbarItem(placement: .navigationBarTrailing) {
                Button(role: .destructive) {
                    do {
                        removalRevision = try patient.removalRevision(in: modelContext)
                        showDeleteConfirm = true
                    } catch {
                        detailAlertMessage = error.localizedDescription
                    }
                } label: {
                    Image(systemName: "trash")
                }
            }
        }
        .confirmationDialog("Delete this patient?", isPresented: $showDeleteConfirm) {
            Button("Delete Patient", role: .destructive) {
                deletePatient()
            }
            Button("Cancel", role: .cancel) { removalRevision = nil }
        } message: {
            let state = try? WebCDLSyncStateStore.currentClinicStore().deviceRecordStore.load()
            if state?.mayHaveClinicCopy(.patient, id: patient.id) == true {
                if removalRevision?.hasLinkedCaseRecords == true {
                    Text("Removes it from this phone only. The clinic copy stays. Linked case records are also removed from this phone.")
                } else {
                    Text("Removes it from this phone only. The clinic copy stays.")
                }
            } else if removalRevision?.hasLinkedCaseRecords == true {
                Text("Its linked case records are removed too.")
            }
        }
        .confirmationDialog("Remove task?", isPresented: $showTaskRemoval, presenting: taskRemoval) { selection in
            Button("Remove", role: .destructive) { deleteTask(selection.0, reviewed: selection.1) }
            Button("Cancel", role: .cancel) { taskRemoval = nil }
        } message: { _ in
            Text("Removes it from this phone only. The clinic copy stays.")
        }
        .alert("Patient update failed", isPresented: Binding(
            get: { detailAlertMessage != nil },
            set: { if !$0 { detailAlertMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(detailAlertMessage ?? "")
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
                    .background(ClinicVAColor.risk(patient.riskLevel).opacity(0.15))
                    .foregroundStyle(ClinicVAColor.risk(patient.riskLevel))
                    .clipShape(Capsule())
            }
        }
    }

    private func deletePatient() {
        defer { removalRevision = nil }
        do {
            guard let removalRevision, !patient.isDeleted,
                  try patient.removalRevision(in: modelContext) == removalRevision else {
                throw Patient.RemovalError.changedSinceConfirmation
            }
            if modelContext.hasChanges { try modelContext.save() }
            do {
                let scope = WebCDLSyncStateStore.currentClinicStore().deviceRecordBackendScope
                try patient.deleteFromPhone(in: modelContext, backendScope: scope)
                try modelContext.save()
            } catch {
                modelContext.rollback()
                throw error
            }
            dismiss()
        } catch {
            detailAlertMessage = "Failed to delete patient: \(error.localizedDescription)"
        }
    }

    private func confirmTaskRemoval(_ task: TaskItem) {
        do {
            let state = try WebCDLSyncStateStore.currentClinicStore().deviceRecordStore.load()
            if state.mayHaveClinicCopy(.taskItem, id: task.id) {
                taskRemoval = (task, try task.removalRevision())
                showTaskRemoval = true
            } else {
                deleteTask(task, reviewed: try task.removalRevision())
            }
        } catch {
            detailAlertMessage = error.localizedDescription
        }
    }

    private func deleteTask(_ task: TaskItem, reviewed: DeviceRecordRemovalRevision) {
        defer { taskRemoval = nil }
        do {
            guard !task.isDeleted, try task.removalRevision() == reviewed else {
                detailAlertMessage = "The task changed. Review it before removing it."
                return
            }
            if modelContext.hasChanges { try modelContext.save() }
            let scope = WebCDLSyncStateStore.currentClinicStore().deviceRecordBackendScope
            task.deleteFromPhone(in: modelContext, backendScope: scope)
            if !persist("Failed to delete task") { modelContext.rollback() }
        } catch {
            detailAlertMessage = error.localizedDescription
        }
    }

    private func updateTask(_ task: TaskItem, status: TaskStatus) {
        let previousStatus = task.taskStatus
        let previousUpdated = task.updatedAt
        task.taskStatus = status
        task.updatedAt = .now
        guard persist("Failed to update task") else {
            task.taskStatus = previousStatus
            task.updatedAt = previousUpdated
            return
        }
    }

    @discardableResult
    private func persist(_ failurePrefix: String) -> Bool {
        do {
            try modelContext.save()
            return true
        } catch {
            detailAlertMessage = "\(failurePrefix): \(error.localizedDescription)"
            return false
        }
    }
}

struct TaskRow: View {
    @Environment(\.modelContext) private var modelContext
    @Bindable var task: TaskItem
    var patientLabel: String? = nil
    var showStatusMenu: Bool = true
    @State private var taskAlertMessage: String?

    private var isOverdue: Bool {
        guard let due = task.dueDate else { return false }
        guard task.taskStatus != .completed && task.taskStatus != .canceled else { return false }
        return Calendar.current.startOfDay(for: due) < Calendar.current.startOfDay(for: .now)
    }

    private var dueStyle: Color {
        if isOverdue { return ClinicVAColor.statusLate }
        guard let due = task.dueDate else { return .secondary }
        if Calendar.current.isDateInToday(due) && task.taskStatus != .completed && task.taskStatus != .canceled {
            return ClinicVAColor.statusDueSoon
        }
        return .secondary
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Button {
                setTaskStatus(task.taskStatus == .completed ? .pending : .completed)
            } label: {
                Image(systemName: task.taskStatus == .completed ? "checkmark.circle.fill" : "circle")
                    .imageScale(.large)
                    .foregroundStyle(task.taskStatus == .completed ? ClinicVAColor.statusCompleted : .secondary)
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
                            setTaskStatus(status)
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
        .alert("Task update failed", isPresented: Binding(
            get: { taskAlertMessage != nil },
            set: { if !$0 { taskAlertMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(taskAlertMessage ?? "")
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
        ClinicVAColor.taskStatus(status)
    }

    private func setTaskStatus(_ status: TaskStatus) {
        let previousStatus = task.taskStatus
        let previousUpdated = task.updatedAt
        task.taskStatus = status
        task.updatedAt = .now
        do {
            try modelContext.save()
        } catch {
            task.taskStatus = previousStatus
            task.updatedAt = previousUpdated
            taskAlertMessage = "Could not save task changes: \(error.localizedDescription)"
        }
    }
}

struct EditPatientView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    let patient: Patient
    @State private var original: PatientEditorDraft
    @State private var draft: PatientEditorDraft
    @State private var editSaveErrorMessage: String?

    init(patient: Patient) {
        self.patient = patient
        let fields = PatientEditorDraft(patient)
        _original = State(initialValue: fields)
        _draft = State(initialValue: fields)
    }

    var body: some View {
        Form {
            Section("Identity") {
                TextField("Last name", text: $draft.lastName)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                TextField("First initial", text: $draft.firstName)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .onChange(of: draft.firstName) { _, value in
                        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
                        draft.firstName = trimmed.first.map { String($0).uppercased() } ?? ""
                    }
                TextField("DoD ID last4", text: $draft.last4)
                    .keyboardType(.numberPad)
                    .onChange(of: draft.last4) { _, value in
                        draft.last4 = Patient.last4Input(value)
                    }
            }
            Section("Risk") {
                Picker("Risk level", selection: $draft.risk) {
                    ForEach(RiskLevel.allCases) { level in
                        Text(level.rawValue.capitalized).tag(level)
                    }
                }
            }
        }
        .clinicScreenSurface()
        .navigationTitle("Edit Patient")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") {
                    do {
                        guard !patient.isDeleted, patient.modelContext != nil, patient.id == original.revision.id else {
                            editSaveErrorMessage = "This patient was removed while you were editing."
                            return
                        }
                        var conflicts: [String] = []
                        let saved = try patient.saveEdits(save: {
                            try DeviceRecordEditorMerge.recordReview(conflicts, for: patient, type: .patient)
                            try modelContext.save()
                        }) {
                            guard let fields = draft.apply(to: patient, opened: original) else {
                                editSaveErrorMessage = "Enter the last name and first initial before changing this clinic identity."
                                return false
                            }
                            conflicts = fields
                            return true
                        }
                        if saved { dismiss() }
                    } catch {
                        editSaveErrorMessage = error.localizedDescription
                    }
                }
                .disabled(!canSave)
            }
        }
        .alert("Couldn’t save patient", isPresented: Binding(
            get: { editSaveErrorMessage != nil },
            set: { if !$0 { editSaveErrorMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(editSaveErrorMessage ?? "")
        }
    }

    private var canSave: Bool {
        // A clinic pull supplies a display key and last4 without separate name fields.
        let hasFirstName = !draft.firstName.isEmpty || original.firstName.isEmpty
        let hasLastName = !draft.lastName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || original.lastName.isEmpty
        return hasFirstName && hasLastName && Patient.isValidLast4(draft.last4)
    }

}

struct PatientEditorDraft: Equatable {
    let revision: DeviceRecordEditorRevision
    let clinicDisplayKey: String?
    var firstName: String
    var lastName: String
    var last4: String
    var risk: RiskLevel

    init(_ patient: Patient) {
        revision = DeviceRecordEditorRevision(patient, projection: WebCDLDeviceRecordPushService.projection(
            of: patient, formatter: WebCDLDeviceRecordPushService.isoFormatter()
        ))
        clinicDisplayKey = patient.clinicDisplayKey
        let identity = PatientCaseLinker.components(fromClinicDisplayKey: clinicDisplayKey)
        firstName = identity?.firstInitial ?? patient.firstName
        lastName = identity?.lastName ?? patient.lastName
        last4 = patient.last4
        risk = patient.riskLevel
    }

    func apply(to patient: Patient, opened: Self, at date: Date = .now) -> [String]? {
        let current = Self(patient)
        var merge = DeviceRecordEditorMerge(hasConcurrentChanges: current != opened)
        let first = merge.value(opened: opened.firstName, current: current.firstName,
                                draft: firstName, field: "displayKey")
        let last = merge.value(opened: opened.lastName, current: current.lastName,
                               draft: lastName == opened.lastName ? opened.lastName :
                                   lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased(),
                               field: "displayKey")
        let suffix = merge.value(opened: opened.last4, current: current.last4, draft: last4, field: "last4")
        let risk = merge.value(opened: opened.risk, current: current.risk, draft: risk, field: "riskLevel")
        let identityChanged = first != current.firstName || last != current.lastName || suffix != current.last4
        var conflicts = merge.conflictFields
        if identityChanged {
            guard Patient.isValidLast4(suffix) else { return nil }
            if let key = current.clinicDisplayKey {
                guard !first.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                      !last.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
                if key != opened.clinicDisplayKey, PatientCaseLinker.components(fromClinicDisplayKey: key) == nil {
                    conflicts.append("displayKey")
                }
            }
            patient.firstName = first
            patient.lastName = last
            patient.last4 = suffix
            patient.clinicDisplayKey = nil
        }
        if risk != current.risk { patient.riskLevel = risk }
        if identityChanged || risk != current.risk { patient.updatedAt = date }
        patient.phone = nil
        patient.email = nil
        patient.insurance = nil
        patient.dateOfBirth = Date(timeIntervalSince1970: 0)
        return conflicts.mergingConflictFields(nil)
    }
}
