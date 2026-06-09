import SwiftData
import SwiftUI

private struct DashboardCDLCaseSummary {
    let openCount: Int
    let reviewCount: Int
    let overdueCount: Int
}

struct DashboardView: View {
    @Binding var selectedTab: RootTab
    @Query(sort: [SortDescriptor(\Patient.createdAt, order: .reverse)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\TaskItem.updatedAt, order: .reverse)]) private var tasksAll: [TaskItem]
    @Query(sort: [SortDescriptor(\Appointment.startsAt)]) private var apptsAll: [Appointment]
    @Query(sort: [SortDescriptor(\CDLCaseLog.updatedAt, order: .reverse)]) private var cdlCases: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\LabWorkLog.updatedAt, order: .reverse)]) private var labRows: [LabWorkLog]
    @Query(sort: [SortDescriptor(\OperationalAsset.updatedAt, order: .reverse)]) private var operationalAssets: [OperationalAsset]
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared

    private var openTasks: [TaskItem] {
        tasksAll.filter { $0.taskStatus != .completed && $0.taskStatus != .canceled }
    }

    private var overdueTasks: [TaskItem] {
        let today = Calendar.current.startOfDay(for: .now)
        return openTasks.filter { task in
            guard let due = task.dueDate else { return false }
            return Calendar.current.startOfDay(for: due) < today
        }
    }

    private var dueTodayTasks: [TaskItem] {
        openTasks.filter { task in
            guard let due = task.dueDate else { return false }
            return Calendar.current.isDateInToday(due)
        }
    }

    private var upcomingAppointments: [Appointment] {
        let now = Date()
        let in7 = Calendar.current.date(byAdding: .day, value: 7, to: now) ?? now
        return apptsAll.filter { $0.startsAt >= now && $0.startsAt <= in7 }
    }

    private var openCDLCases: [CDLCaseLog] {
        cdlCases.filter(\.isOpenForDashboard)
    }

    private var reviewQueueCases: [CDLCaseLog] {
        cdlCases.filter { $0.needsReview || !CDLCaseQualityService.issues(for: $0).isEmpty }
    }

    private var overdueCDLCases: [CDLCaseLog] {
        cdlCases.filter { turnaroundPolicy.isOverdueAtCDL($0, comparisonRows: cdlCases) }
    }

    private var cdlCaseSummary: DashboardCDLCaseSummary {
        let evaluationContext = turnaroundPolicy.evaluationContext(comparisonRows: cdlCases)
        var openCount = 0
        var reviewCount = 0
        var overdueCount = 0

        for row in cdlCases {
            if row.isOpenForDashboard {
                openCount += 1
            }
            if row.needsReview || !CDLCaseQualityService.issues(for: row).isEmpty {
                reviewCount += 1
            }
            if turnaroundPolicy.isOverdueAtCDL(row, evaluationContext: evaluationContext) {
                overdueCount += 1
            }
        }

        return DashboardCDLCaseSummary(
            openCount: openCount,
            reviewCount: reviewCount,
            overdueCount: overdueCount
        )
    }

    private var openLabRows: [LabWorkLog] {
        labRows.filter { $0.isOpen && !$0.isArchived }
    }

    private var overdueLabRows: [LabWorkLog] {
        openLabRows.filter { $0.isOverdue() }
    }

    private var operationalDueNowCount: Int {
        operationalAssets.flatMap { $0.dueReminders() }.filter { $0.state == .dueNow }.count
    }

    private var operationalDueSoonCount: Int {
        operationalAssets.flatMap { $0.dueReminders() }.filter { $0.state == .dueSoon }.count
    }

    private var operationalMissingMetadataAssets: [OperationalAsset] {
        operationalAssets
            .filter(\.isReminderEligible)
            .filter { !$0.missingMetadataFields.isEmpty }
    }

    var body: some View {
        let cdlSummary = cdlCaseSummary

        NavigationStack {
            List {
                Section("Operations Snapshot") {
                    HStack(spacing: 10) {
                        Button {
                            openTab(.patients)
                        } label: {
                            DashboardMetricCard(
                                title: "Patients",
                                value: patients.count,
                                subtitle: "Active records",
                                tint: ClinicVAColor.primaryBlue,
                                symbol: "person.2.fill"
                            )
                        }
                        .buttonStyle(.plain)

                        Button {
                            openTab(.tasks)
                        } label: {
                            DashboardMetricCard(
                                title: "Open Tasks",
                                value: openTasks.count,
                                subtitle: "\(dueTodayTasks.count) due today",
                                tint: ClinicVAColor.statusDueSoon,
                                symbol: "checklist"
                            )
                        }
                        .buttonStyle(.plain)
                    }

                    HStack(spacing: 10) {
                        Button {
                            openTab(.cdlCases)
                        } label: {
                            DashboardMetricCard(
                                title: "Cases Open",
                                value: cdlSummary.openCount,
                                subtitle: "\(cdlSummary.overdueCount) overdue",
                                tint: ClinicVAColor.statusOutsourced,
                                symbol: "shippingbox.fill"
                            )
                        }
                        .buttonStyle(.plain)

                        Button {
                            openTab(.cdlCases)
                        } label: {
                            DashboardMetricCard(
                                title: "Review Queue",
                                value: cdlSummary.reviewCount,
                                subtitle: "Needs quality check",
                                tint: ClinicVAColor.statusLate,
                                symbol: "exclamationmark.triangle.fill"
                            )
                        }
                        .buttonStyle(.plain)
                    }

                    HStack(spacing: 10) {
                        Button {
                            openTab(.lab)
                        } label: {
                            DashboardMetricCard(
                                title: "In-House Lab",
                                value: openLabRows.count,
                                subtitle: "\(overdueLabRows.count) overdue",
                                tint: ClinicVAColor.statusInHouseLab,
                                icon: .asset("InHouseLabTabIcon")
                            )
                        }
                        .buttonStyle(.plain)

                        Button {
                            openTab(.summary)
                        } label: {
                            DashboardMetricCard(
                                title: "Reports",
                                value: cdlSummary.overdueCount + overdueLabRows.count,
                                subtitle: "Open reporting + risk view",
                                tint: ClinicVAColor.healthAccent,
                                symbol: "calendar.badge.clock"
                            )
                        }
                        .buttonStyle(.plain)
                    }

                    HStack(spacing: 10) {
                        Button {
                            openTab(.settings)
                        } label: {
                            DashboardMetricCard(
                                title: "Equipment Due",
                                value: operationalDueNowCount,
                                subtitle: "\(operationalDueSoonCount) due soon",
                                tint: operationalDueNowCount > 0 ? ClinicVAColor.statusLate : ClinicVAColor.statusDueSoon,
                                symbol: "wrench.and.screwdriver.fill"
                            )
                        }
                        .buttonStyle(.plain)

                        Button {
                            openTab(.settings)
                        } label: {
                            DashboardMetricCard(
                                title: "Asset Data",
                                value: operationalMissingMetadataAssets.count,
                                subtitle: "Missing fields",
                                tint: ClinicVAColor.primaryBlue,
                                symbol: "list.bullet.clipboard.fill"
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }

                Section("Quick Actions") {
                    Button("Open Patients") { openTab(.patients) }
                    Button("Open Cases") { openTab(.cdlCases) }
                    Button("Open Lab") { openTab(.lab) }
                    Button("Open Tasks") { openTab(.tasks) }
                    Button("Open Reports") { openTab(.summary) }
                    NavigationLink("Open Doctors") {
                        DoctorsView()
                    }
                    Button("Open Agent") { openTab(.agent) }
                }

                Section("Leadership Reporting") {
                    Button {
                        openTab(.summary)
                    } label: {
                        VStack(alignment: .leading, spacing: 8) {
                            Label("Executive Reports and PDF", systemImage: "doc.richtext.fill")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(ClinicVAColor.navy)
                            Text("Generate polished Week / Month / Quarter / Year reports and copy a leadership-ready brief.")
                                .font(.caption)
                                .foregroundStyle(.secondary)

                            HStack(spacing: 8) {
                                SnapshotBadge(text: "\(overdueCDLCases.count) overdue", tint: ClinicVAColor.statusLate)
                                SnapshotBadge(text: "\(openLabRows.count) lab open", tint: ClinicVAColor.statusInHouseLab)
                                SnapshotBadge(text: "\(reviewQueueCases.count) review queue", tint: ClinicVAColor.statusDueSoon)
                                SnapshotBadge(text: "\(openTasks.count) open tasks", tint: ClinicVAColor.primaryBlue)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(12)
                        .background(
                            RoundedRectangle(cornerRadius: 14)
                                .fill(
                                    LinearGradient(
                                        colors: [ClinicVAColor.selectedField, ClinicVAColor.card],
                                        startPoint: .topLeading,
                                        endPoint: .bottomTrailing
                                    )
                                )
                        )
                    }
                    .buttonStyle(.plain)
                }

                if !overdueTasks.isEmpty || !overdueCDLCases.isEmpty || operationalDueNowCount > 0 {
                    Section("Attention Needed") {
                        if !overdueTasks.isEmpty {
                            Text("Overdue tasks")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.secondary)
                            ForEach(overdueTasks.prefix(5)) { task in
                                TaskRow(task: task, patientLabel: patientLabel(for: task), showStatusMenu: false)
                                    .onTapGesture { openTab(.tasks) }
                            }
                        }

                        if !overdueCDLCases.isEmpty {
                            Text("Overdue CDL cases")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.secondary)
                            ForEach(overdueCDLCases.prefix(5)) { row in
                                HStack(alignment: .top) {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(row.docCaseId ?? row.patientId)
                                            .font(.subheadline.weight(.semibold))
                                        Text("\(row.provider) • \(row.caseType)")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text("Overdue")
                                        .font(.caption2.weight(.semibold))
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 5)
                                        .background(ClinicVAColor.statusLate.opacity(0.15), in: Capsule())
                                        .foregroundStyle(ClinicVAColor.statusLate)
                                }
                                .contentShape(Rectangle())
                                .onTapGesture { openTab(.cdlCases) }
                            }
                        }

                        if operationalDueNowCount > 0 {
                            Text("Equipment and systems")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.secondary)
                            Button {
                                openTab(.settings)
                            } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text("\(operationalDueNowCount) reminder\(operationalDueNowCount == 1 ? "" : "s") due now")
                                            .font(.subheadline.weight(.semibold))
                                        Text("\(operationalDueSoonCount) due soon | \(operationalMissingMetadataAssets.count) records missing metadata")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text("Review")
                                        .font(.caption2.weight(.semibold))
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 5)
                                        .background(ClinicVAColor.statusLate.opacity(0.15), in: Capsule())
                                        .foregroundStyle(ClinicVAColor.statusLate)
                                }
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }

                if !upcomingAppointments.isEmpty {
                    Section("Upcoming 7 Days") {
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
            .clinicScreenSurface()
            .navigationTitle("Clinic Case Manager")
        }
    }

    private func patientLabel(for task: TaskItem) -> String? {
        guard let patientID = task.patientID else { return nil }
        return patients.first(where: { $0.id == patientID })?.displayLabel
    }

    private func openTab(_ tab: RootTab) {
        AppHaptics.tap()
        selectedTab = tab
    }
}

private struct SnapshotBadge: View {
    let text: String
    let tint: Color

    var body: some View {
        Text(text)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .background(tint.opacity(0.18), in: Capsule())
            .foregroundStyle(tint)
    }
}

private struct DashboardMetricCard: View {
    let title: String
    let value: Int
    let subtitle: String
    let tint: Color
    let icon: DashboardMetricIcon

    init(
        title: String,
        value: Int,
        subtitle: String,
        tint: Color,
        symbol: String
    ) {
        self.title = title
        self.value = value
        self.subtitle = subtitle
        self.tint = tint
        self.icon = .system(symbol)
    }

    init(
        title: String,
        value: Int,
        subtitle: String,
        tint: Color,
        icon: DashboardMetricIcon
    ) {
        self.title = title
        self.value = value
        self.subtitle = subtitle
        self.tint = tint
        self.icon = icon
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                icon.image
                Text(title)
                    .font(.caption.weight(.semibold))
            }
            .foregroundStyle(tint)

            Text("\(value)")
                .font(.title2.weight(.bold))
                .foregroundStyle(.primary)

            Text(subtitle)
                .font(.caption2)
                .foregroundStyle(.secondary)
                .lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(
            RoundedRectangle(cornerRadius: 8)
                .fill(ClinicVAColor.card)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(ClinicVAColor.divider, lineWidth: 1)
        )
    }
}

private enum DashboardMetricIcon {
    case system(String)
    case asset(String)

    @ViewBuilder
    var image: some View {
        switch self {
        case .system(let name):
            Image(systemName: name)
        case .asset(let name):
            Image(name)
                .renderingMode(.template)
                .resizable()
                .scaledToFit()
                .frame(width: 17, height: 17)
        }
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
