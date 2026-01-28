import SwiftUI
import SwiftData

struct TasksView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\TaskItem.createdAt, order: .reverse)]) private var tasks: [TaskItem]
    @State private var showOnlyOpen: Bool = true
    @State private var search: String = ""

    private var filtered: [TaskItem] {
        tasks.filter { t in
            let openOK = showOnlyOpen ? (t.taskStatus != .completed && t.taskStatus != .canceled) : true
            let textOK = search.isEmpty ? true : t.title.localizedCaseInsensitiveContains(search)
            return openOK && textOK
        }
        .sorted { ($0.dueDate ?? .distantFuture) < ($1.dueDate ?? .distantFuture) }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Toggle("Show only open", isOn: $showOnlyOpen)
                    TextField("Search tasks", text: $search)
                }
                ForEach(filtered) { task in
                    TaskRow(task: task)
                        .contextMenu {
                            Button("Start") { task.taskStatus = .inProgress; try? modelContext.save() }
                            Button("Complete") { task.taskStatus = .completed; try? modelContext.save() }
                            Button("Cancel", role: .destructive) { task.taskStatus = .canceled; try? modelContext.save() }
                        }
                }
                .onDelete(perform: delete)
            }
            .navigationTitle("Tasks")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button {
                        let t = TaskItem(title: "General task", dueDate: Calendar.current.date(byAdding: .day, value: 2, to: .now))
                        modelContext.insert(t); try? modelContext.save()
                    } label: { Image(systemName: "plus") }
                }
            }
        }
    }

    private func delete(at offsets: IndexSet) {
        for index in offsets {
            modelContext.delete(filtered[index])
        }
        try? modelContext.save()
    }
}
