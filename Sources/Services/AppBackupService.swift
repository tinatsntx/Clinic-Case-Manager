import Foundation
import SwiftData

struct AppBackupSummary {
    let patients: Int
    let cdlCases: Int
    let tasks: Int
    let caseRecords: Int
    let notes: Int
    let appointments: Int
    let images: Int
}

enum AppBackupError: Error {
    case unsupportedSchema(Int)
}

enum AppBackupService {
    private static let schemaVersion = 1

    static func exportBackup(in context: ModelContext) throws -> URL {
        let patients = try context.fetch(FetchDescriptor<Patient>())
        let caseRecords = try context.fetch(FetchDescriptor<CaseRecord>())
        let tasks = try context.fetch(FetchDescriptor<TaskItem>())
        let notes = try context.fetch(FetchDescriptor<CaseNote>())
        let appointments = try context.fetch(FetchDescriptor<Appointment>())
        let cdlCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let doctorContacts = try context.fetch(FetchDescriptor<DoctorContact>())
        let doctorReportLogs = try context.fetch(FetchDescriptor<DoctorDailyReportLog>())

        let imageFilenames = Set(
            cdlCases.flatMap { row in
                (row.attachments ?? []) + (row.handoffProofAttachments ?? [])
            }
        )
        let images = imageFilenames.sorted().compactMap { filename -> BackupPayload.ImageBlob? in
            guard let data = ImageStorageService.shared.readData(filename: filename) else { return nil }
            return BackupPayload.ImageBlob(filename: filename, data: data)
        }

        let payload = BackupPayload(
            schemaVersion: schemaVersion,
            exportedAt: .now,
            patients: patients.map(BackupPayload.PatientRecord.init),
            caseRecords: caseRecords.map(BackupPayload.CaseRecordRecord.init),
            tasks: tasks.map(BackupPayload.TaskRecord.init),
            notes: notes.map(BackupPayload.NoteRecord.init),
            appointments: appointments.map(BackupPayload.AppointmentRecord.init),
            cdlCases: cdlCases.map(BackupPayload.CDLCaseRecord.init),
            doctorContacts: doctorContacts.map(BackupPayload.DoctorContactRecord.init),
            doctorReportLogs: doctorReportLogs.map(BackupPayload.DoctorReportLogRecord.init),
            images: images
        )

        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        let data = try encoder.encode(payload)

        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyyMMdd-HHmmss"
        let filename = "ClinicCaseManager-backup-\(formatter.string(from: .now)).ccmbackup.json"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        return url
    }

    @discardableResult
    static func restoreBackup(from fileURL: URL, in context: ModelContext) throws -> AppBackupSummary {
        let data = try Data(contentsOf: fileURL)
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let payload = try decoder.decode(BackupPayload.self, from: data)
        guard payload.schemaVersion == schemaVersion else {
            throw AppBackupError.unsupportedSchema(payload.schemaVersion)
        }

        // Remove existing case photos before replacing local data.
        let existingCDLCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let existingImages = Set(
            existingCDLCases.flatMap { row in
                (row.attachments ?? []) + (row.handoffProofAttachments ?? [])
            }
        )
        for filename in existingImages {
            ImageStorageService.shared.delete(filename: filename)
        }

        let existingPatients = try context.fetch(FetchDescriptor<Patient>())
        for row in existingPatients { context.delete(row) }

        let existingCaseRecords = try context.fetch(FetchDescriptor<CaseRecord>())
        for row in existingCaseRecords { context.delete(row) }

        let existingTasks = try context.fetch(FetchDescriptor<TaskItem>())
        for row in existingTasks { context.delete(row) }

        let existingNotes = try context.fetch(FetchDescriptor<CaseNote>())
        for row in existingNotes { context.delete(row) }

        let existingAppointments = try context.fetch(FetchDescriptor<Appointment>())
        for row in existingAppointments { context.delete(row) }

        let existingCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        for row in existingCases { context.delete(row) }

        let existingDoctorContacts = try context.fetch(FetchDescriptor<DoctorContact>())
        for row in existingDoctorContacts { context.delete(row) }

        let existingDoctorReportLogs = try context.fetch(FetchDescriptor<DoctorDailyReportLog>())
        for row in existingDoctorReportLogs { context.delete(row) }

        for record in payload.patients {
            context.insert(record.model())
        }
        for record in payload.caseRecords {
            context.insert(record.model())
        }
        for record in payload.tasks {
            context.insert(record.model())
        }
        for record in payload.notes {
            context.insert(record.model())
        }
        for record in payload.appointments {
            context.insert(record.model())
        }
        for record in payload.cdlCases {
            context.insert(record.model())
        }
        for record in payload.doctorContacts ?? [] {
            context.insert(record.model())
        }
        for record in payload.doctorReportLogs ?? [] {
            context.insert(record.model())
        }
        for image in payload.images {
            _ = ImageStorageService.shared.write(data: image.data, filename: image.filename)
        }

        try context.save()
        _ = PatientCaseLinker.backfillPatientsFromCases(in: context)
        _ = CDLPrivacyService.purgeStoredPHI(in: context)

        return AppBackupSummary(
            patients: payload.patients.count,
            cdlCases: payload.cdlCases.count,
            tasks: payload.tasks.count,
            caseRecords: payload.caseRecords.count,
            notes: payload.notes.count,
            appointments: payload.appointments.count,
            images: payload.images.count
        )
    }
}

private struct BackupPayload: Codable {
    struct PatientRecord: Codable {
        var id: UUID
        var firstName: String
        var lastName: String
        var last4: String
        var dateOfBirth: Date
        var phone: String?
        var email: String?
        var insurance: String?
        var risk: String
        var createdAt: Date
        var updatedAt: Date

        init(_ model: Patient) {
            id = model.id
            firstName = model.firstName
            lastName = model.lastName
            last4 = model.last4
            dateOfBirth = model.dateOfBirth
            phone = model.phone
            email = model.email
            insurance = model.insurance
            risk = model.risk
            createdAt = model.createdAt
            updatedAt = model.updatedAt
        }

        func model() -> Patient {
            let restored = Patient(
                id: id,
                firstName: firstName,
                lastName: lastName,
                last4: last4,
                dateOfBirth: dateOfBirth,
                phone: phone,
                email: email,
                insurance: insurance,
                risk: RiskLevel(rawValue: risk) ?? .low,
                createdAt: createdAt,
                updatedAt: updatedAt
            )
            restored.risk = risk
            return restored
        }
    }

    struct CaseRecordRecord: Codable {
        var id: UUID
        var patientID: UUID
        var title: String
        var status: String
        var openedAt: Date
        var closedAt: Date?

        init(_ model: CaseRecord) {
            id = model.id
            patientID = model.patientID
            title = model.title
            status = model.status
            openedAt = model.openedAt
            closedAt = model.closedAt
        }

        func model() -> CaseRecord {
            let restored = CaseRecord(
                id: id,
                patientID: patientID,
                title: title,
                status: CaseStatus(rawValue: status) ?? .intake,
                openedAt: openedAt,
                closedAt: closedAt
            )
            restored.status = status
            return restored
        }
    }

    struct TaskRecord: Codable {
        var id: UUID
        var patientID: UUID?
        var title: String
        var dueDate: Date?
        var status: String
        var createdAt: Date
        var updatedAt: Date

        init(_ model: TaskItem) {
            id = model.id
            patientID = model.patientID
            title = model.title
            dueDate = model.dueDate
            status = model.status
            createdAt = model.createdAt
            updatedAt = model.updatedAt
        }

        func model() -> TaskItem {
            let restored = TaskItem(
                id: id,
                patientID: patientID,
                title: title,
                dueDate: dueDate,
                status: TaskStatus(rawValue: status) ?? .pending,
                createdAt: createdAt,
                updatedAt: updatedAt
            )
            restored.status = status
            return restored
        }
    }

    struct NoteRecord: Codable {
        var id: UUID
        var patientID: UUID?
        var text: String
        var createdAt: Date

        init(_ model: CaseNote) {
            id = model.id
            patientID = model.patientID
            text = model.text
            createdAt = model.createdAt
        }

        func model() -> CaseNote {
            CaseNote(id: id, patientID: patientID, text: text, createdAt: createdAt)
        }
    }

    struct AppointmentRecord: Codable {
        var id: UUID
        var patientID: UUID?
        var startsAt: Date
        var location: String?
        var purpose: String?

        init(_ model: Appointment) {
            id = model.id
            patientID = model.patientID
            startsAt = model.startsAt
            location = model.location
            purpose = model.purpose
        }

        func model() -> Appointment {
            Appointment(id: id, patientID: patientID, startsAt: startsAt, location: location, purpose: purpose)
        }
    }

    struct CDLCaseRecord: Codable {
        var id: UUID
        var date: Date
        var direction: String
        var status: String
        var provider: String
        var patientId: String
        var caseType: String
        var priority: String
        var sentToCdlAt: Date?
        var receivedFromCdlAt: Date?
        var completedAt: Date?
        var notes: String?
        var caseKey: String
        var label: String?
        var digitalCase: Bool?
        var deliveryMode: String?
        var labName: String?
        var docCaseId: String?
        var product: String?
        var tooth: String?
        var shade: String?
        var shipDate: Date?
        var estimatedArrivalAtCdl: Date?
        var requestedReturnDate: Date?
        var nextWalkoverDate: Date?
        var rxInstructionsRaw: String?
        var chartingNotesRaw: String?
        var needsReview: Bool
        var attachments: [String]?
        var handoffBatchCode: String?
        var handoffDeliveredAt: Date?
        var handoffDeliveredTo: String?
        var handoffBoxCount: Int?
        var handoffNote: String?
        var handoffProofAttachments: [String]?
        var createdAt: Date
        var updatedAt: Date

        init(_ model: CDLCaseLog) {
            id = model.id
            date = model.date
            direction = model.direction
            status = model.status
            provider = model.provider
            patientId = model.patientId
            caseType = model.caseType
            priority = model.priority
            sentToCdlAt = model.sentToCdlAt
            receivedFromCdlAt = model.receivedFromCdlAt
            completedAt = model.completedAt
            notes = model.notes
            caseKey = model.caseKey
            label = model.label
            digitalCase = model.digitalCase
            deliveryMode = model.deliveryMode
            labName = model.labName
            docCaseId = model.docCaseId
            product = model.product
            tooth = model.tooth
            shade = model.shade
            shipDate = model.shipDate
            estimatedArrivalAtCdl = model.estimatedArrivalAtCdl
            requestedReturnDate = model.requestedReturnDate
            nextWalkoverDate = model.nextWalkoverDate
            rxInstructionsRaw = model.rxInstructionsRaw
            chartingNotesRaw = model.chartingNotesRaw
            needsReview = model.needsReview
            attachments = model.attachments
            handoffBatchCode = model.handoffBatchCode
            handoffDeliveredAt = model.handoffDeliveredAt
            handoffDeliveredTo = model.handoffDeliveredTo
            handoffBoxCount = model.handoffBoxCount
            handoffNote = model.handoffNote
            handoffProofAttachments = model.handoffProofAttachments
            createdAt = model.createdAt
            updatedAt = model.updatedAt
        }

        func model() -> CDLCaseLog {
            let restored = CDLCaseLog(
                id: id,
                date: date,
                direction: direction,
                status: status,
                provider: provider,
                patientId: patientId,
                caseType: caseType,
                priority: priority,
                sentToCdlAt: sentToCdlAt,
                receivedFromCdlAt: receivedFromCdlAt,
                completedAt: completedAt,
                notes: notes,
                label: label,
                digitalCase: digitalCase,
                deliveryMode: deliveryMode,
                labName: labName,
                docCaseId: docCaseId,
                product: product,
                tooth: tooth,
                shade: shade,
                shipDate: shipDate,
                estimatedArrivalAtCdl: estimatedArrivalAtCdl,
                requestedReturnDate: requestedReturnDate,
                nextWalkoverDate: nextWalkoverDate,
                rxInstructionsRaw: rxInstructionsRaw,
                chartingNotesRaw: chartingNotesRaw,
                needsReview: needsReview,
                attachments: attachments,
                handoffBatchCode: handoffBatchCode,
                handoffDeliveredAt: handoffDeliveredAt,
                handoffDeliveredTo: handoffDeliveredTo,
                handoffBoxCount: handoffBoxCount,
                handoffNote: handoffNote,
                handoffProofAttachments: handoffProofAttachments,
                createdAt: createdAt,
                updatedAt: updatedAt
            )
            restored.caseKey = caseKey
            return restored
        }
    }

    struct DoctorContactRecord: Codable {
        var id: UUID
        var name: String
        var emailTo: String
        var emailCC: String?
        var phone: String?
        var sendDailyReport: Bool
        var preferredTimezone: String?
        var createdAt: Date
        var updatedAt: Date

        init(_ model: DoctorContact) {
            id = model.id
            name = model.name
            emailTo = model.emailTo
            emailCC = model.emailCC
            phone = model.phone
            sendDailyReport = model.sendDailyReport
            preferredTimezone = model.preferredTimezone
            createdAt = model.createdAt
            updatedAt = model.updatedAt
        }

        func model() -> DoctorContact {
            DoctorContact(
                id: id,
                name: name,
                emailTo: emailTo,
                emailCC: emailCC,
                phone: phone,
                sendDailyReport: sendDailyReport,
                preferredTimezone: preferredTimezone,
                createdAt: createdAt,
                updatedAt: updatedAt
            )
        }
    }

    struct DoctorReportLogRecord: Codable {
        var id: UUID
        var doctorID: UUID
        var doctorName: String
        var reportDate: Date
        var sentAt: Date
        var sentTo: String
        var status: String
        var errorMessage: String?

        init(_ model: DoctorDailyReportLog) {
            id = model.id
            doctorID = model.doctorID
            doctorName = model.doctorName
            reportDate = model.reportDate
            sentAt = model.sentAt
            sentTo = model.sentTo
            status = model.status
            errorMessage = model.errorMessage
        }

        func model() -> DoctorDailyReportLog {
            DoctorDailyReportLog(
                id: id,
                doctorID: doctorID,
                doctorName: doctorName,
                reportDate: reportDate,
                sentAt: sentAt,
                sentTo: sentTo,
                status: status,
                errorMessage: errorMessage
            )
        }
    }

    struct ImageBlob: Codable {
        var filename: String
        var data: Data
    }

    var schemaVersion: Int
    var exportedAt: Date
    var patients: [PatientRecord]
    var caseRecords: [CaseRecordRecord]
    var tasks: [TaskRecord]
    var notes: [NoteRecord]
    var appointments: [AppointmentRecord]
    var cdlCases: [CDLCaseRecord]
    var doctorContacts: [DoctorContactRecord]?
    var doctorReportLogs: [DoctorReportLogRecord]?
    var images: [ImageBlob]
}
