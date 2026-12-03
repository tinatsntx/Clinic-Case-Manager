import Combine
import SwiftData
import SwiftUI

private struct DashboardCDLCaseSummary {
    let openCount: Int
    let reviewCount: Int
    let overdueCount: Int
    let overdueRows: [CDLCaseLog]
}

struct DashboardView: View {
    @Binding var selectedTab: RootTab
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Query(sort: [SortDescriptor(\Patient.createdAt, order: .reverse)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\TaskItem.updatedAt, order: .reverse)]) private var tasksAll: [TaskItem]
    @Query(sort: [SortDescriptor(\Appointment.startsAt)]) private var apptsAll: [Appointment]
    @Query(sort: [SortDescriptor(\CDLCaseLog.updatedAt, order: .reverse)]) private var cdlCases: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\LabWorkLog.updatedAt, order: .reverse)]) private var labRows: [LabWorkLog]
    @Query(sort: [SortDescriptor(\OperationalAsset.updatedAt, order: .reverse)]) private var operationalAssets: [OperationalAsset]
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared
    @ObservedObject private var webSyncSettings = WebCDLSyncConnectionSettings.shared
    @State private var initialSyncNeedsAttention = false
    @State private var recordReviewCount = 0
    @State private var showsDeviceRecordReview = false

    @Environment(\.modelContext) private var modelContext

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

    private var cdlCaseSummary: DashboardCDLCaseSummary {
        let evaluationContext = turnaroundPolicy.evaluationContext(comparisonRows: cdlCases)
        var openCount = 0
        var reviewCount = 0
        var overdueCount = 0
        var overdueRows: [CDLCaseLog] = []

        for row in cdlCases {
            if row.isOpenForDashboard {
                openCount += 1
            }
            if row.needsReview || !CDLCaseQualityService.issues(for: row).isEmpty {
                reviewCount += 1
            }
            if turnaroundPolicy.isOverdueAtCDL(row, evaluationContext: evaluationContext) {
                overdueCount += 1
                if overdueRows.count < 5 {
                    overdueRows.append(row)
                }
            }
        }

        return DashboardCDLCaseSummary(
            openCount: openCount,
            reviewCount: reviewCount,
            overdueCount: overdueCount,
            overdueRows: overdueRows
        )
    }

    private var openLabRows: [LabWorkLog] {
        labRows.filter { $0.isOpen && !$0.isArchived }
    }

    private var overdueLabRows: [LabWorkLog] {
        openLabRows.filter { $0.isOverdue() }
    }

    private var operationalReminderCounts: (dueNow: Int, dueSoon: Int, missingMetadata: Int) {
        var dueNow = 0
        var dueSoon = 0
        var missingMetadata = 0
        for asset in operationalAssets {
            for reminder in asset.dueReminders() {
                switch reminder.state {
                case .dueNow: dueNow += 1
                case .dueSoon: dueSoon += 1
                default: break
                }
            }
            if asset.isReminderEligible && !asset.missingMetadataFields.isEmpty {
                missingMetadata += 1
            }
        }
        return (dueNow, dueSoon, missingMetadata)
    }

    private var metricColumns: [GridItem] {
        Array(repeating: GridItem(.flexible(), spacing: 12), count: dynamicTypeSize.isAccessibilitySize ? 1 : 2)
    }

    var body: some View {
        let cdlSummary = cdlCaseSummary
        let currentOpenTasks = openTasks
        let today = Calendar.current.startOfDay(for: .now)
        let currentOverdueTasks = currentOpenTasks.filter { task in
            guard let due = task.dueDate else { return false }
            return Calendar.current.startOfDay(for: due) < today
        }
        let currentOpenLabRows = openLabRows
        let currentOverdueLabRows = currentOpenLabRows.filter { $0.isOverdue() }
        let currentUpcomingAppointments = upcomingAppointments
        let assetCounts = operationalReminderCounts
        let dueNowCount = assetCounts.dueNow
        let dueSoonCount = assetCounts.dueSoon
        let missingMetadataCount = assetCounts.missingMetadata
        let patientFullNameByID = Dictionary(
            patients.map { ($0.id, $0.fullName) },
            uniquingKeysWith: { first, _ in first }
        )

        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 28) {
                    workspaceHeader

                    if recordReviewCount > 0 {
                        Button {
                            showsDeviceRecordReview = true
                        } label: {
                            Label("\(recordReviewCount) records need review", systemImage: "exclamationmark.circle")
                        }
                        .accessibilityIdentifier("home.deviceRecordReview")
                    }

                    if initialSyncNeedsAttention {
                        NavigationLink {
                            WebCDLSyncSettingsView()
                        } label: {
                            Label("Clinic sync needs attention", systemImage: "exclamationmark.circle")
                        }
                        .accessibilityIdentifier("home.initialSyncNeedsAttention")
                    }

                    DashboardSection(title: "Today's workload", subtitle: "A live view of your clinic") {
                        LazyVGrid(columns: metricColumns, spacing: 12) {
                            metricButton("Cases open", id: "cases", value: cdlSummary.openCount,
                                         subtitle: "\(cdlSummary.overdueCount) overdue", symbol: "shippingbox.fill",
                                         tint: ClinicVAColor.primaryBlue, tab: .cdlCases)
                            metricButton("Review queue", id: "review", value: cdlSummary.reviewCount,
                                         subtitle: "Needs quality check", symbol: "checkmark.shield.fill",
                                         tint: ClinicVAColor.healthAccent, tab: .cdlCases)
                            metricButton("In-house lab", id: "lab", value: currentOpenLabRows.count,
                                         subtitle: "\(currentOverdueLabRows.count) overdue", symbol: "flask.fill",
                                         tint: ClinicVAColor.statusInHouseLab, tab: .lab)
                            metricButton("Open tasks", id: "tasks", value: currentOpenTasks.count,
                                         subtitle: "\(dueTodayTasks.count) due today", symbol: "checklist",
                                         tint: ClinicVAColor.primaryBlue, tab: .tasks)
                        }
                    }

                    if !currentOverdueTasks.isEmpty || cdlSummary.overdueCount > 0 || dueNowCount > 0 {
                        attentionSection(cdlSummary: cdlSummary, overdueTasks: currentOverdueTasks,
                                         dueNowCount: dueNowCount, dueSoonCount: dueSoonCount,
                                         missingMetadataCount: missingMetadataCount)
                    }

                    quickActions

                    DashboardSection(title: "Clinic overview") {
                        LazyVGrid(columns: metricColumns, spacing: 12) {
                            metricButton("Patients", id: "patients", value: patients.count,
                                         subtitle: "Active records", symbol: "person.2.fill",
                                         tint: ClinicVAColor.primaryBlue, tab: .patients)
                            metricButton("Reporting risks", id: "reports", value: cdlSummary.overdueCount + currentOverdueLabRows.count,
                                         subtitle: "Overdue cases & lab work", symbol: "chart.bar.xaxis",
                                         tint: ClinicVAColor.healthAccent, tab: .summary)
                            metricButton("Equipment due", id: "equipment", value: dueNowCount,
                                         subtitle: "\(dueSoonCount) due soon", symbol: "wrench.and.screwdriver.fill",
                                         tint: dueNowCount > 0 ? ClinicVAColor.statusLate : ClinicVAColor.primaryBlue,
                                         tab: .settings)
                            metricButton("Asset data", id: "assetData", value: missingMetadataCount,
                                         subtitle: "Records missing fields", symbol: "list.bullet.clipboard.fill",
                                         tint: ClinicVAColor.primaryBlue, tab: .settings)
                        }
                    }

                    reportsCard(cdlSummary: cdlSummary, openLabCount: currentOpenLabRows.count,
                                openTaskCount: currentOpenTasks.count)

                    if !currentUpcomingAppointments.isEmpty {
                        DashboardSection(title: "Upcoming appointments", subtitle: "The next 7 days") {
                            VStack(spacing: 0) {
                                ForEach(currentUpcomingAppointments) { appt in
                                    let apptPatientName = appt.patientID.flatMap { patientFullNameByID[$0] } ?? "Unlinked"
                                    AppointmentRow(appt: appt, patientName: apptPatientName)
                                        .padding(16)
                                    if appt.id != currentUpcomingAppointments.last?.id {
                                        Divider().padding(.leading, 16)
                                    }
                                }
                            }
                            .dashboardCard()
                        }
                    }

                    NavigationLink {
                        AppLockSettingsView()
                    } label: {
                        DashboardActionLabel(title: "Manage app lock", subtitle: "Privacy and access",
                                             symbol: "lock.shield", tint: ClinicVAColor.secondaryText)
                    }
                    .buttonStyle(DashboardPressStyle())
                    .dashboardCard()
                    .accessibilityIdentifier("dashboard.appLock")
                }
                .frame(maxWidth: 760)
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 28)
                .frame(maxWidth: .infinity)
            }
            .clinicScreenSurface()
            .navigationTitle("Home")
            .navigationDestination(isPresented: $showsDeviceRecordReview) {
                DeviceRecordReviewView()
            }
        }
        .onAppear(perform: refreshSyncIndicators)
        .onChange(of: selectedTab) { _, tab in
            if tab == .home { refreshSyncIndicators() }
        }
        .onChange(of: webSyncSettings.archiveRoleScope) { _, _ in refreshSyncIndicators() }
        .onChange(of: webSyncSettings.completeSnapshotSyncApproved) { _, _ in refreshSyncIndicators() }
        .onChange(of: [patients.count, tasksAll.count, operationalAssets.count]) { _, _ in
            if selectedTab == .home { refreshSyncIndicators() }
        }
        .onReceive(NotificationCenter.default.publisher(for: UserDefaults.didChangeNotification).receive(on: RunLoop.main)) { _ in
            guard selectedTab == .home else { return }
            refreshSyncIndicators()
        }
    }

    private func refreshSyncIndicators() {
        initialSyncNeedsAttention = webSyncSettings.completeSnapshotSyncApproved &&
            webSyncSettings.firstRunStateStore().initialSyncNeedsAttention
        recordReviewCount = ((try? DeviceRecordReviewSnapshot.load(
            settings: webSyncSettings, in: modelContext
        )) ?? .init()).count
    }

    private var workspaceHeader: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack(alignment: .top, spacing: 16) {
                VStack(alignment: .leading, spacing: 7) {
                    Text(Date.now, format: .dateTime.weekday(.wide).month(.abbreviated).day())
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.white.opacity(0.82))
                    Text("Case workspace")
                        .font(.title2.weight(.bold))
                        .foregroundStyle(.white)
                    Text("Keep every case moving forward.")
                        .font(.subheadline)
                        .foregroundStyle(.white.opacity(0.88))
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                if !dynamicTypeSize.isAccessibilitySize {
                    Image(systemName: "cross.case.fill")
                        .font(.system(size: 30, weight: .medium))
                        .foregroundStyle(.white)
                        .frame(width: 64, height: 64)
                        .background(.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 19))
                        .overlay {
                            RoundedRectangle(cornerRadius: 19)
                                .strokeBorder(.white.opacity(0.18), lineWidth: 1)
                        }
                        .accessibilityHidden(true)
                }
            }

            Button {
                openTab(.cdlCases)
            } label: {
                HStack(spacing: 10) {
                    Text("Open cases")
                    Spacer()
                    Image(systemName: "arrow.right")
                }
                .font(.headline)
                .foregroundStyle(Color(hex: 0x162E51))
                .padding(.horizontal, 16)
                .frame(minHeight: 50)
                .background(.white, in: RoundedRectangle(cornerRadius: 12))
            }
            .buttonStyle(DashboardPressStyle())
            .accessibilityLabel("Open cases")
            .accessibilityHint("Opens your case list")
            .accessibilityIdentifier("dashboard.openCases")
        }
        .padding(20)
        .background {
            RoundedRectangle(cornerRadius: 24)
                .fill(LinearGradient(colors: [Color(hex: 0x162E51), Color(hex: 0x005EA2)],
                                     startPoint: .topLeading, endPoint: .bottomTrailing))
        }
    }

    private func metricButton(_ title: String, id: String, value: Int, subtitle: String, symbol: String,
                              tint: Color, tab: RootTab) -> some View {
        Button {
            openTab(tab)
        } label: {
            DashboardMetricCard(title: title, value: value, subtitle: subtitle, tint: tint, symbol: symbol)
        }
        .buttonStyle(DashboardPressStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(.isButton)
        .accessibilityLabel(title)
        .accessibilityValue("\(value), \(subtitle)")
        .accessibilityHint("Opens \(destinationName(for: tab))")
        .accessibilityIdentifier("dashboard.metric.\(id)")
    }

    private var quickActions: some View {
        DashboardSection(title: "Quick actions", subtitle: "Go straight to your next task") {
            VStack(spacing: 0) {
                quickAction("Patients", symbol: "person.2.fill", tab: .patients)
                Divider().padding(.leading, 64)
                quickAction("Cases", symbol: "shippingbox.fill", tab: .cdlCases)
                Divider().padding(.leading, 64)
                quickAction("In-house lab", symbol: "flask.fill", tab: .lab)
                Divider().padding(.leading, 64)
                quickAction("Tasks", symbol: "checklist", tab: .tasks)
                Divider().padding(.leading, 64)
                quickAction("Reports", symbol: "chart.bar.xaxis", tab: .summary)
                Divider().padding(.leading, 64)
                NavigationLink {
                    DoctorsView()
                } label: {
                    DashboardActionLabel(title: "Doctors", symbol: "stethoscope")
                }
                .buttonStyle(DashboardPressStyle())
                .accessibilityIdentifier("dashboard.quick.doctors")
                if webSyncSettings.staffVisibility.showsEngineering {
                    Divider().padding(.leading, 64)
                    quickAction("Agent", symbol: "sparkles", tab: .agent)
                }
            }
            .dashboardCard()
        }
    }

    private func quickAction(_ title: String, symbol: String, tab: RootTab) -> some View {
        Button {
            openTab(tab)
        } label: {
            DashboardActionLabel(title: title, symbol: symbol)
        }
        .buttonStyle(DashboardPressStyle())
        .accessibilityIdentifier("dashboard.quick.\(destinationName(for: tab))")
    }

    private func destinationName(for tab: RootTab) -> String {
        switch tab {
        case .home: return "home"
        case .patients: return "patients"
        case .tasks: return "tasks"
        case .cdlCases: return "cases"
        case .lab: return "lab"
        case .summary: return "reports"
        case .agent: return "agent"
        case .settings: return "settings"
        }
    }

    private func attentionSection(cdlSummary: DashboardCDLCaseSummary, overdueTasks: [TaskItem],
                                  dueNowCount: Int, dueSoonCount: Int,
                                  missingMetadataCount: Int) -> some View {
        DashboardSection(title: "Needs attention", subtitle: "Follow-ups that need a closer look") {
            VStack(alignment: .leading, spacing: 16) {
                if !overdueTasks.isEmpty {
                    Label("Overdue tasks", systemImage: "clock.badge.exclamationmark")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(ClinicVAColor.statusLate)
                    ForEach(overdueTasks.prefix(5)) { task in
                        TaskRow(task: task, patientLabel: patientLabel(for: task), showStatusMenu: false)
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                            .onTapGesture { openTab(.tasks) }
                            .accessibilityAction(named: Text("Open tasks")) { openTab(.tasks) }
                            .accessibilityHint("Use Open tasks to view the task list")
                    }
                }

                if !cdlSummary.overdueRows.isEmpty {
                    if !overdueTasks.isEmpty { Divider() }
                    Label("Overdue CDL cases", systemImage: "shippingbox")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(ClinicVAColor.statusLate)
                    ForEach(cdlSummary.overdueRows) { row in
                        Button {
                            openTab(.cdlCases)
                        } label: {
                            HStack(alignment: .center, spacing: 12) {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(row.docCaseId ?? row.patientId)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.primary)
                                    Text("\(row.provider) • \(row.caseType)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer(minLength: 0)
                                Image(systemName: "chevron.right")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.tertiary)
                            }
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(DashboardPressStyle())
                    }
                }

                if dueNowCount > 0 {
                    if !overdueTasks.isEmpty || !cdlSummary.overdueRows.isEmpty { Divider() }
                    Button {
                        openTab(.settings)
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            Label("Equipment & systems", systemImage: "wrench.and.screwdriver")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(ClinicVAColor.statusLate)
                            Text("\(dueNowCount) reminder\(dueNowCount == 1 ? "" : "s") due now")
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(.primary)
                            Text("\(dueSoonCount) due soon · \(missingMetadataCount) records missing fields")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            Label("Review equipment", systemImage: "arrow.right")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(ClinicVAColor.primaryBlue)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(DashboardPressStyle())
                }
            }
            .padding(16)
            .dashboardCard()
        }
    }

    private func reportsCard(cdlSummary: DashboardCDLCaseSummary, openLabCount: Int,
                             openTaskCount: Int) -> some View {
        DashboardSection(title: "Reports") {
            Button {
                openTab(.summary)
            } label: {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 12) {
                        DashboardSymbol(symbol: "doc.richtext.fill", tint: ClinicVAColor.healthAccent)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Ready for the bigger picture?")
                                .font(.headline)
                                .foregroundStyle(.primary)
                            Text("Reports, PDFs, and shareable briefs")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                    Text("Review your week, month, quarter, or year in one place.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    LazyVGrid(columns: metricColumns, alignment: .leading, spacing: 10) {
                        SnapshotBadge(text: "\(cdlSummary.overdueCount) overdue", tint: ClinicVAColor.statusLate)
                        SnapshotBadge(text: "\(openLabCount) lab open", tint: ClinicVAColor.statusInHouseLab)
                        SnapshotBadge(text: "\(cdlSummary.reviewCount) to review", tint: ClinicVAColor.healthAccent)
                        SnapshotBadge(text: "\(openTaskCount) open tasks", tint: ClinicVAColor.primaryBlue)
                    }
                    HStack {
                        Text("Open reports")
                        Spacer()
                        Image(systemName: "arrow.right")
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(ClinicVAColor.primaryBlue)
                    .frame(minHeight: 32)
                }
                .padding(18)
                .dashboardCard()
            }
            .buttonStyle(DashboardPressStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel("Open reports")
            .accessibilityHint("Reports, PDFs, and shareable briefs")
            .accessibilityIdentifier("dashboard.reports")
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

private struct DashboardSection<Content: View>: View {
    let title: String
    var subtitle: String? = nil
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.title3.weight(.bold))
                    .foregroundStyle(.primary)
                    .accessibilityAddTraits(.isHeader)
                if let subtitle {
                    Text(subtitle)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
            content
        }
    }
}

private struct SnapshotBadge: View {
    let text: String
    let tint: Color

    var body: some View {
        Label {
            Text(text)
                .foregroundStyle(.primary)
        } icon: {
            Circle().fill(tint).frame(width: 6, height: 6)
        }
        .font(.caption.weight(.medium))
        .fixedSize(horizontal: false, vertical: true)
    }
}

private struct DashboardMetricCard: View {
    let title: String
    let value: Int
    let subtitle: String
    let tint: Color
    let symbol: String

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                DashboardSymbol(symbol: symbol, tint: tint)
                Spacer(minLength: 0)
                Image(systemName: "arrow.up.right")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.tertiary)
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(value, format: .number)
                    .font(.largeTitle.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(.primary)
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(16)
        .dashboardCard()
    }
}

private struct DashboardSymbol: View {
    let symbol: String
    let tint: Color

    var body: some View {
        Image(systemName: symbol)
            .font(.title3.weight(.semibold))
            .foregroundStyle(tint)
            .frame(width: 40, height: 40)
            .background(tint.opacity(0.10), in: RoundedRectangle(cornerRadius: 12))
            .accessibilityHidden(true)
    }
}

private struct DashboardActionLabel: View {
    let title: String
    var subtitle: String? = nil
    let symbol: String
    var tint: Color = ClinicVAColor.primaryBlue

    var body: some View {
        HStack(spacing: 12) {
            DashboardSymbol(symbol: symbol, tint: tint)
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.body.weight(.semibold))
                    .foregroundStyle(.primary)
                if let subtitle {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            Spacer(minLength: 4)
            Image(systemName: "chevron.right")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.tertiary)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(minHeight: 60)
        .contentShape(Rectangle())
    }
}

private struct DashboardPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.72 : 1)
    }
}

private extension View {
    func dashboardCard() -> some View {
        background(ClinicVAColor.card, in: RoundedRectangle(cornerRadius: 18))
            .overlay {
                RoundedRectangle(cornerRadius: 18)
                    .strokeBorder(ClinicVAColor.divider.opacity(0.65), lineWidth: 0.75)
            }
    }
}

struct AppointmentRow: View {
    let appt: Appointment
    let patientName: String

    init(appt: Appointment, patientName: String = "Unlinked") {
        self.appt = appt
        self.patientName = patientName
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
