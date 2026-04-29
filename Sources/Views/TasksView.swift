import SwiftData
import SwiftUI

private enum TaskListFilter: String, CaseIterable, Identifiable {
    case attention = "Attention"
    case open = "Open"
    case completed = "Completed"
    case all = "All"

    var id: String { rawValue }
}

struct TasksView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\TaskItem.updatedAt, order: .reverse)]) private var tasks: [TaskItem]
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]

    @State private var selectedFilter: TaskListFilter = .attention
    @State private var search: String = ""
    @State private var showAddSheet: Bool = false
    @State private var taskAlertMessage: String?

    private var startOfToday: Date {
        Calendar.current.startOfDay(for: .now)
    }

    private var openTasks: [TaskItem] {
        tasks.filter { $0.taskStatus != .completed && $0.taskStatus != .canceled }
    }

    private var completedTasks: [TaskItem] {
        tasks.filter { $0.taskStatus == .completed }
    }

    private var overdueTasks: [TaskItem] {
        openTasks.filter { task in
            guard let due = task.dueDate else { return false }
            return Calendar.current.startOfDay(for: due) < startOfToday
        }
    }

    private var dueTodayTasks: [TaskItem] {
        openTasks.filter { task in
            guard let due = task.dueDate else { return false }
            return Calendar.current.isDate(due, inSameDayAs: .now)
        }
    }

    private var filtered: [TaskItem] {
        tasks
            .filter(matchesFilter)
            .filter(matchesSearch)
            .sorted { lhs, rhs in
                let leftDue = lhs.dueDate ?? .distantFuture
                let rightDue = rhs.dueDate ?? .distantFuture
                if leftDue != rightDue { return leftDue < rightDue }
                return lhs.updatedAt > rhs.updatedAt
            }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 12) {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(TaskListFilter.allCases) { filter in
                                    Button(filter.rawValue) {
                                        withAnimation(.easeInOut(duration: 0.15)) {
                                            selectedFilter = filter
                                        }
                                    }
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(selectedFilter == filter ? ClinicVAColor.selectedField : ClinicVAColor.divider.opacity(0.65))
                                    .clipShape(Capsule())
                                    .foregroundStyle(selectedFilter == filter ? ClinicVAColor.primaryBlue : ClinicVAColor.text)
                                }
                            }
                            .padding(.vertical, 2)
                        }

                        TextField("Search title or patient...", text: $search)
                    }
                    .padding(.vertical, 4)
                }

                Section("At a glance") {
                    HStack(spacing: 10) {
                        TaskStatCard(title: "Open", value: openTasks.count, tint: ClinicVAColor.primaryBlue)
                        TaskStatCard(title: "Overdue", value: overdueTasks.count, tint: ClinicVAColor.statusLate)
                        TaskStatCard(title: "Due Today", value: dueTodayTasks.count, tint: ClinicVAColor.statusDueSoon)
                        TaskStatCard(title: "Done", value: completedTasks.count, tint: ClinicVAColor.statusCompleted)
                    }
                    .listRowInsets(EdgeInsets(top: 6, leading: 0, bottom: 6, trailing: 0))
                }

                if filtered.isEmpty {
                    Section {
                        ContentUnavailableView(
                            selectedFilter == .completed ? "No completed tasks" : "No matching tasks",
                            systemImage: "checklist",
                            description: Text("Create a task or adjust filters.")
                        )
                    }
                } else {
                    Section("Tasks") {
                        ForEach(filtered) { task in
                            TaskRow(task: task, patientLabel: patientLabel(for: task))
                                .swipeActions(edge: .leading, allowsFullSwipe: false) {
                                    if task.taskStatus != .inProgress {
                                        Button {
                                            update(task, status: .inProgress)
                                        } label: {
                                            Label("Start", systemImage: "play.fill")
                                        }
                                        .tint(ClinicVAColor.primaryBlue)
                                    }
                                    if task.taskStatus == .completed || task.taskStatus == .canceled {
                                        Button {
                                            update(task, status: .pending)
                                        } label: {
                                            Label("Reopen", systemImage: "arrow.uturn.backward")
                                        }
                                        .tint(ClinicVAColor.secondaryText)
                                    }
                                }
                                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                    if task.taskStatus != .completed {
                                        Button {
                                            update(task, status: .completed)
                                        } label: {
                                            Label("Done", systemImage: "checkmark")
                                        }
                                        .tint(ClinicVAColor.statusCompleted)
                                    }
                                    if task.taskStatus != .canceled {
                                        Button(role: .destructive) {
                                            update(task, status: .canceled)
                                        } label: {
                                            Label("Cancel", systemImage: "xmark")
                                        }
                                    }
                                }
                        }
                        .onDelete(perform: delete)
                    }
                }
            }
            .clinicScreenSurface()
            .navigationTitle("Tasks")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button {
                        showAddSheet = true
                    } label: {
                        Label("New Task", systemImage: "plus")
                    }
                }
            }
            .sheet(isPresented: $showAddSheet) {
                AddTaskSheet()
                    .presentationDetents([.medium, .large])
            }
            .alert("Tasks", isPresented: Binding(
                get: { taskAlertMessage != nil },
                set: { if !$0 { taskAlertMessage = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(taskAlertMessage ?? "")
            }
        }
    }

    private func matchesFilter(_ task: TaskItem) -> Bool {
        switch selectedFilter {
        case .attention:
            guard task.taskStatus != .completed && task.taskStatus != .canceled else { return false }
            guard let due = task.dueDate else { return false }
            return Calendar.current.startOfDay(for: due) <= startOfToday
        case .open:
            return task.taskStatus != .completed && task.taskStatus != .canceled
        case .completed:
            return task.taskStatus == .completed
        case .all:
            return true
        }
    }

    private func matchesSearch(_ task: TaskItem) -> Bool {
        guard !search.isEmpty else { return true }
        let patient = patientLabel(for: task) ?? ""
        return task.title.localizedCaseInsensitiveContains(search)
            || patient.localizedCaseInsensitiveContains(search)
    }

    private func patientLabel(for task: TaskItem) -> String? {
        guard let patientID = task.patientID else { return nil }
        return patients.first(where: { $0.id == patientID })?.displayLabel
    }

    private func update(_ task: TaskItem, status: TaskStatus) {
        let previousStatus = task.taskStatus
        let previousUpdatedAt = task.updatedAt
        task.taskStatus = status
        task.updatedAt = .now
        guard persist("Failed to update task status") else {
            task.taskStatus = previousStatus
            task.updatedAt = previousUpdatedAt
            return
        }
    }

    private func delete(at offsets: IndexSet) {
        for index in offsets {
            modelContext.delete(filtered[index])
        }
        _ = persist("Failed to delete task")
    }

    @discardableResult
    private func persist(_ failurePrefix: String) -> Bool {
        do {
            try modelContext.save()
            return true
        } catch {
            taskAlertMessage = "\(failurePrefix): \(error.localizedDescription)"
            return false
        }
    }
}

private struct TaskStatCard: View {
    let title: String
    let value: Int
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("\(value)")
                .font(.title2.weight(.bold))
                .foregroundStyle(tint)
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(ClinicVAColor.card, in: RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(ClinicVAColor.divider, lineWidth: 1)
        )
    }
}

private struct AddTaskSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]

    @State private var title: String = ""
    @State private var includeDueDate: Bool = true
    @State private var dueDate: Date = Calendar.current.date(byAdding: .day, value: 1, to: .now) ?? .now
    @State private var selectedPatientID: UUID?
    @State private var saveErrorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Task") {
                    TextField("Task title", text: $title, axis: .vertical)
                        .lineLimit(1...3)
                    Picker("Patient", selection: $selectedPatientID) {
                        Text("Unassigned").tag(Optional<UUID>.none)
                        ForEach(patients) { patient in
                            Text(patient.displayLabel).tag(Optional(patient.id))
                        }
                    }
                }

                Section("Due date") {
                    Toggle("Set due date", isOn: $includeDueDate)
                    if includeDueDate {
                        DatePicker("Due", selection: $dueDate, displayedComponents: [.date, .hourAndMinute])
                    }
                }
            }
            .clinicScreenSurface()
            .navigationTitle("New Task")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        saveTask()
                    }
                    .disabled(title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .alert("Couldn’t save task", isPresented: Binding(
                get: { saveErrorMessage != nil },
                set: { if !$0 { saveErrorMessage = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(saveErrorMessage ?? "")
            }
        }
    }

    private func saveTask() {
        let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let task = TaskItem(
            patientID: selectedPatientID,
            title: trimmedTitle,
            dueDate: includeDueDate ? dueDate : nil,
            status: .pending
        )
        modelContext.insert(task)
        do {
            try modelContext.save()
            dismiss()
        } catch {
            modelContext.delete(task)
            saveErrorMessage = error.localizedDescription
        }
    }
}
