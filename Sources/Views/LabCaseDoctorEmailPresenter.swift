import MessageUI
import SwiftData
import SwiftUI

@MainActor
final class LabCaseDoctorEmailPresenter: ObservableObject {
    struct Composer: Identifiable {
        let id = UUID()
        let draft: LabCaseDoctorEmailDraft
        let row: LabWorkLog
        let completionAt: Date?
        let auditActor: CaseLabAuditActor
        let isInactiveDoctor: Bool
    }
    struct ContactEditor: Identifiable {
        let id = UUID()
        let contact: DoctorContact?
        let initialName: String
    }
    struct Problem: Identifiable {
        let id = UUID()
        let message: String
        var contact: DoctorContact? = nil
        var initialName: String? = nil
    }

    @Published private(set) var isPreparing = false
    @Published var composer: Composer?
    @Published var contactEditor: ContactEditor?
    @Published var problem: Problem?
    private var pendingProblem: Problem?
    private var ownsCapture = false
    private var onSent: (() -> Void)?

    func start(row: LabWorkLog, contacts: [DoctorContact], taskLabel: @escaping (String) -> String, technicianName: String, onSent: (() -> Void)? = nil) {
        guard !isPreparing, row.status == .completed else { return }
        isPreparing = true
        self.onSent = onSent
        ownsCapture = true
        LabCardCaptureState.shared.beginCapture()
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(50))
            guard row.status == .completed else { finish(); return }
            guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
                problem = Problem(message: SignedInIdentityStore.editingDeniedMessage)
                return
            }
            guard MFMailComposeViewController.canSendMail() else {
                problem = Problem(message: "Mail is not configured on this device.")
                return
            }
            switch LabCaseDoctorEmailService.recipientResolution(for: row, contacts: contacts) {
            case let .ready(contact, to, cc):
                let draft = LabCaseDoctorEmailService.draft(for: row, to: to, cc: cc, taskLabel: taskLabel, technicianName: technicianName, timeZone: contact.preferredTimeZoneValue)
                let isInactive = DoctorActivityStore.shared.resolver(contacts: contacts).isInactive(contact)
                composer = Composer(draft: draft, row: row, completionAt: row.completedAt, auditActor: auditActor,
                                    isInactiveDoctor: isInactive)
            case let .noContact(doctorName):
                problem = Problem(message: "No doctor contact matches \(doctorName). Add a contact, then tap Email doctor again.", initialName: doctorName)
            case let .noEmail(contact):
                problem = Problem(message: "\(contact.name) has no valid email address. Edit the contact, then tap Email doctor again.", contact: contact)
            case let .ambiguous(contacts):
                problem = Problem(message: "More than one doctor matches this case: \(contacts.map(\.name).joined(separator: ", ")). Confirm the doctor name before emailing.")
            }
        }
    }

    func mailFinished(_ result: MFMailComposeResult, error: Error?, composer item: Composer, context: ModelContext) {
        switch result {
        case .sent:
            // If another screen reopened the row during composition, this email
            // cannot mark a later completion as notified.
            if item.row.status == .completed, item.row.completedAt == item.completionAt {
                let old = (item.row.doctorNotifiedAt, item.row.doctorNotifiedRecipients, item.row.doctorNotifiedCompletionAt, item.row.updatedAt)
                let recipients = item.draft.toRecipients + item.draft.ccRecipients
                LabCaseDoctorEmailService.markNotified(item.row, recipients: recipients)
                do {
                    try context.save()
                    LabWorkAuditService.log(action: "doctor-emailed", row: item.row, details: recipients.joined(separator: ", "), actor: item.auditActor)
                    onSent?()
                    AppHaptics.success()
                } catch {
                    item.row.doctorNotifiedAt = old.0
                    item.row.doctorNotifiedRecipients = old.1
                    item.row.doctorNotifiedCompletionAt = old.2
                    item.row.updatedAt = old.3
                    pendingProblem = Problem(message: "Mail was sent, but the notification record could not be saved: \(error.localizedDescription)")
                }
            }
        case .failed:
            pendingProblem = Problem(message: "Mail could not send the email. \(error?.localizedDescription ?? "Please try again.")")
        case .cancelled, .saved: break
        @unknown default: break
        }
        composer = nil
    }

    func composerDismissed() {
        if let pendingProblem {
            self.pendingProblem = nil
            problem = pendingProblem
        } else { finish() }
    }

    func editContact(for problem: Problem) {
        self.problem = nil
        contactEditor = ContactEditor(contact: problem.contact, initialName: problem.initialName ?? problem.contact?.name ?? "")
    }

    func finish() {
        isPreparing = false
        onSent = nil
        if ownsCapture {
            ownsCapture = false
            LabCardCaptureState.shared.endCapture()
        }
    }
}

private struct LabCaseDoctorEmailModifier: ViewModifier {
    @Environment(\.modelContext) private var modelContext
    @ObservedObject var presenter: LabCaseDoctorEmailPresenter

    func body(content: Content) -> some View {
        content
            .sheet(item: $presenter.composer, onDismiss: { presenter.composerDismissed() }) { item in
                VStack(spacing: 0) {
                    if item.isInactiveDoctor {
                        Label("Inactive doctor", systemImage: "exclamationmark.triangle")
                            .font(.subheadline)
                            .padding(8)
                    }
                    LabCaseDoctorMailComposeView(draft: item.draft) { result, error in
                        presenter.mailFinished(result, error: error, composer: item, context: modelContext)
                    }
                }
                .interactiveDismissDisabled()
            }
            .sheet(item: $presenter.contactEditor, onDismiss: { presenter.finish() }) { item in
                DoctorContactEditorSheet(doctor: item.contact, initialName: item.initialName)
            }
            .alert(item: $presenter.problem) { problem in
                if problem.contact != nil || problem.initialName != nil {
                    return Alert(title: Text("Email doctor"), message: Text(problem.message), primaryButton: .default(Text(problem.contact == nil ? "Add doctor contact" : "Edit contact")) { presenter.editContact(for: problem) }, secondaryButton: .cancel { presenter.finish() })
                }
                return Alert(title: Text("Email doctor"), message: Text(problem.message), dismissButton: .default(Text("OK")) { presenter.finish() })
            }
    }
}

extension View {
    func labCaseDoctorEmailPresentation(_ presenter: LabCaseDoctorEmailPresenter) -> some View {
        modifier(LabCaseDoctorEmailModifier(presenter: presenter))
    }
}

private struct LabCaseDoctorMailComposeView: UIViewControllerRepresentable {
    let draft: LabCaseDoctorEmailDraft
    let onFinish: (MFMailComposeResult, Error?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onFinish: onFinish) }
    func makeUIViewController(context: Context) -> MFMailComposeViewController {
        let controller = MFMailComposeViewController()
        controller.mailComposeDelegate = context.coordinator
        controller.setToRecipients(draft.toRecipients)
        controller.setCcRecipients(draft.ccRecipients)
        controller.setSubject(draft.subject)
        controller.setMessageBody(draft.body, isHTML: false)
        return controller
    }
    func updateUIViewController(_ controller: MFMailComposeViewController, context: Context) {}

    final class Coordinator: NSObject, MFMailComposeViewControllerDelegate {
        let onFinish: (MFMailComposeResult, Error?) -> Void
        init(onFinish: @escaping (MFMailComposeResult, Error?) -> Void) { self.onFinish = onFinish }
        func mailComposeController(_ controller: MFMailComposeViewController, didFinishWith result: MFMailComposeResult, error: Error?) {
            onFinish(result, error)
            controller.dismiss(animated: true)
        }
    }
}
