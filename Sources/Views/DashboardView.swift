import SwiftUI
import SwiftData

struct DashboardView: View {
    @Environment(\.modelContext) private var modelContext
    @Binding var selectedTab: RootTab
    @Query(sort: [SortDescriptor(\Patient.createdAt, order: .reverse)]) private var patients: [Patient]
    @Query private var tasksAll: [TaskItem]
    @Query private var apptsAll: [Appointment]

    private var overdueOrTodayTasks: [TaskItem] {
        let now = Date()
        return tasksAll.filter { task in
            guard task.taskStatus != .completed else { return false }
            guard let due = task.dueDate else { return false }
            return Calendar.current.startOfDay(for: due) <= Calendar.current.startOfDay(for: now)
        }.sorted { ($0.dueDate ?? .distantFuture) < ($1.dueDate ?? .distantFuture) }
    }

    private var upcomingAppointments: [Appointment] {
        let now = Date()
        let in7 = Calendar.current.date(byAdding: .day, value: 7, to: now)!
        return apptsAll.filter { $0.startsAt >= now && $0.startsAt <= in7 }
            .sorted { $0.startsAt < $1.startsAt }
    }

    var body: some View {
        NavigationStack {
            List {
                Section("At a glance") {
                    HStack {
                        Button {
                            selectedTab = .patients
                        } label: {
                            StatTile(title: "Patients", value: patients.count)
                        }
                        .buttonStyle(.plain)

                        Button {
                            selectedTab = .tasks
                        } label: {
                            StatTile(title: "Tasks", value: tasksAll.filter { $0.taskStatus != .completed }.count)
                        }
                        .buttonStyle(.plain)

                        Button {
                            selectedTab = .tasks
                        } label: {
                            StatTile(title: "Overdue/Today", value: overdueOrTodayTasks.count)
                        }
                        .buttonStyle(.plain)
                    }
                    .listRowInsets(EdgeInsets())
                }

                Section("Quick actions") {
                    Button("Open Patients") { selectedTab = .patients }
                    Button("Open CDL Cases") { selectedTab = .cdlCases }
                    Button("Open Tasks") { selectedTab = .tasks }
                    Button("Open Summary") { selectedTab = .summary }
                }

                if !overdueOrTodayTasks.isEmpty {
                    Section("Due today & overdue") {
                        ForEach(overdueOrTodayTasks) { task in
                            TaskRow(task: task)
                        }
                    }
                }

                if !upcomingAppointments.isEmpty {
                    Section("Upcoming 7 days") {
                        ForEach(upcomingAppointments) { appt in
                            AppointmentRow(appt: appt)
                        }
                    }
                }

                Section {
                    NavigationLink("Manage App Lock") {
                        AppLockSettingsView()
                    }
                }
            }
            .navigationTitle("Clinic Case Manager")
        }
    }
}

struct StatTile: View {
    let title: String
    let value: Int
    var body: some View {
        VStack(alignment: .leading) {
            Text("\(value)")
                .font(.largeTitle).bold()
            Text(title).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(.thinMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .padding(.horizontal)
    }
}

struct AppointmentRow: View {
    let appt: Appointment
    @Query private var patients: [Patient]

    init(appt: Appointment) {
        self.appt = appt
        _patients = Query()
    }

    private var patientName: String {
        guard let pid = appt.patientID,
              let p = patients.first(where: { $0.id == pid }) else { return "Unlinked" }
        return p.fullName
    }

    var body: some View {
        HStack {
            VStack(alignment: .leading) {
                Text(patientName).bold()
                Text(appt.purpose ?? "Appointment")
                    .font(.subheadline).foregroundStyle(.secondary)
            }
            Spacer()
            VStack(alignment: .trailing) {
                Text(appt.startsAt, style: .date)
                Text(appt.startsAt, style: .time).font(.caption)
            }
        }
    }
}
