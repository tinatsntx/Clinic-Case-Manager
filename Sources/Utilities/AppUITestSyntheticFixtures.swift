#if DEBUG && targetEnvironment(simulator)
import Foundation
import SwiftData
import UIKit

enum AppUITestSyntheticFixtures {
    static var receiveCheckmarkRowID: UUID { stableID(namespace: 4, index: 252) }

    @MainActor
    static func makeReceivePhoto() -> UIImage? {
        guard AppUITestConfiguration.usesSyntheticReceivePhoto else { return nil }
        return UIGraphicsImageRenderer(size: CGSize(width: 64, height: 64)).image { context in
            context.cgContext.setFillColor(UIColor.systemTeal.cgColor)
            context.cgContext.fill(CGRect(x: 0, y: 0, width: 64, height: 64))
        }
    }

    static func populate(in context: ModelContext, referenceDate: Date = .now) throws {
        guard AppUITestConfiguration.usesPopulatedSyntheticData else { return }

        let calendar = Calendar.current
        let patients = makePatients()
        patients.forEach { context.insert($0) }

        makeTasks(patients: patients, referenceDate: referenceDate, calendar: calendar)
            .forEach { context.insert($0) }
        makeAppointments(patients: patients, referenceDate: referenceDate, calendar: calendar)
            .forEach { context.insert($0) }
        makeCDLCases(referenceDate: referenceDate, calendar: calendar)
            .forEach { context.insert($0) }
        makeLabRows(referenceDate: referenceDate, calendar: calendar)
            .forEach { context.insert($0) }
        makeOperationalAssets(referenceDate: referenceDate, calendar: calendar)
            .forEach { context.insert($0) }
        if ProcessInfo.processInfo.arguments.contains("--cdl-detail-receipt-ui-tests") {
            makeInconsistentReceiptCases(referenceDate: referenceDate).forEach { context.insert($0) }
        }

        if ProcessInfo.processInfo.arguments.contains("--receive-checkmark-ui-tests") {
            context.insert(CDLCaseLog(
                id: receiveCheckmarkRowID, date: referenceDate,
                direction: "Outgoing", status: "at-CDL", provider: "Dr Synthetic",
                patientId: "SYNTHETIC, R0252", caseType: AppUITestConfiguration.usesSyntheticReceivePhoto
                    ? "Crown" : CDLCaseClassificationService.dentureRPDComboCaseType,
                docCaseId: "CN990084-01"
            ))
            if ProcessInfo.processInfo.arguments.contains("--receive-checkmark-duplicate-ui-tests") {
                context.insert(CDLCaseLog(
                    id: stableID(namespace: 4, index: 253), date: referenceDate.addingTimeInterval(-1),
                    direction: "Outgoing", status: "at-CDL", provider: "Dr Synthetic Two",
                    patientId: "SYNTHETIC, R0253", caseType: "Crown", docCaseId: "CN990084-01"
                ))
                context.insert(CDLCaseLog(
                    id: stableID(namespace: 4, index: 254), date: referenceDate.addingTimeInterval(-2),
                    direction: "Outgoing", status: "at-CDL", provider: "Dr Synthetic",
                    patientId: "SYNTHETIC, R0254", caseType: "Crown", docCaseId: "CN990084-02"
                ))
            }
            if ProcessInfo.processInfo.arguments.contains("--receive-checkmark-received-ui-tests") {
                context.insert(CDLCaseLog(
                    id: stableID(namespace: 4, index: 255), date: referenceDate.addingTimeInterval(-1),
                    direction: "Outgoing", status: "Completed", provider: "Dr Synthetic",
                    patientId: "SYNTHETIC, R0255", caseType: "Crown",
                    receivedFromCdlAt: referenceDate, docCaseId: "CN990084-01"
                ))
            }
        }

        try context.save()
    }

    private static func makeInconsistentReceiptCases(referenceDate: Date) -> [CDLCaseLog] {
        [
            CDLCaseLog(
                id: stableID(namespace: 4, index: 250),
                direction: "Outgoing", status: "at-CDL", provider: "Dr Synthetic",
                patientId: "SYNTHETIC, R0250", caseType: "Crown",
                receivedFromCdlAt: referenceDate, docCaseId: "CN990083-01", product: "Synthetic crown"
            ),
            CDLCaseLog(
                id: stableID(namespace: 4, index: 251),
                direction: "Incoming", status: "rework", provider: "Dr Synthetic",
                patientId: "SYNTHETIC, R0251", caseType: "Crown",
                receivedFromCdlAt: referenceDate, completedAt: referenceDate,
                docCaseId: "CN990083-02", product: "Synthetic crown"
            )
        ]
    }

    private static func makePatients() -> [Patient] {
        (0..<20).map { index in
            Patient(
                id: stableID(namespace: 1, index: index),
                firstName: "Synthetic\(index)",
                lastName: "UITest\(index)",
                last4: String(format: "%04d", index),
                risk: RiskLevel.allCases[index % RiskLevel.allCases.count]
            )
        }
    }

    private static func makeTasks(
        patients: [Patient],
        referenceDate: Date,
        calendar: Calendar
    ) -> [TaskItem] {
        (0..<24).map { index in
            let dayOffset: Int
            let status: TaskStatus
            switch index % 4 {
            case 0:
                dayOffset = -3
                status = .pending
            case 1:
                dayOffset = 0
                status = .inProgress
            case 2:
                dayOffset = 4
                status = .pending
            default:
                dayOffset = -1
                status = .completed
            }
            return TaskItem(
                id: stableID(namespace: 2, index: index),
                patientID: patients[index % patients.count].id,
                title: "Synthetic dashboard task \(index + 1)",
                dueDate: calendar.date(byAdding: .day, value: dayOffset, to: referenceDate),
                status: status
            )
        }
    }

    private static func makeAppointments(
        patients: [Patient],
        referenceDate: Date,
        calendar: Calendar
    ) -> [Appointment] {
        (0..<12).map { index in
            Appointment(
                id: stableID(namespace: 3, index: index),
                patientID: patients[index % patients.count].id,
                startsAt: calendar.date(
                    byAdding: .hour,
                    value: 24 * ((index % 6) + 1) + index,
                    to: referenceDate
                ) ?? referenceDate,
                location: "Synthetic Clinic",
                purpose: "Synthetic follow-up \(index + 1)"
            )
        }
    }

    private static func makeCDLCases(referenceDate: Date, calendar: Calendar) -> [CDLCaseLog] {
        let caseTypes = ["Crown", "Bridge", "Denture", "RPD", "Night Guard"]
        let products = ["Zirconia crown", "Three-unit bridge", "Complete denture", "Partial denture", "Occlusal guard"]

        return (0..<250).map { index in
            let caseTypeIndex = index % caseTypes.count
            let state = index % 5
            let sentDayOffset: Int?
            let receivedDayOffset: Int?
            let completedDayOffset: Int?
            let status: String
            let direction: String

            switch state {
            case 0:
                sentDayOffset = -10
                receivedDayOffset = -4
                completedDayOffset = -4
                status = "completed"
                direction = "Incoming"
            case 1:
                sentDayOffset = -35
                receivedDayOffset = nil
                completedDayOffset = nil
                status = "at-CDL"
                direction = "Outgoing"
            case 2:
                sentDayOffset = -28
                receivedDayOffset = nil
                completedDayOffset = nil
                status = "partial-return"
                direction = "Outgoing"
            case 3:
                sentDayOffset = -4
                receivedDayOffset = nil
                completedDayOffset = nil
                status = "at-CDL"
                direction = "Outgoing"
            default:
                sentDayOffset = nil
                receivedDayOffset = nil
                completedDayOffset = nil
                status = "intake"
                direction = "Outgoing"
            }

            let sentAt = sentDayOffset.flatMap { calendar.date(byAdding: .day, value: $0, to: referenceDate) }
            let receivedAt = receivedDayOffset.flatMap { calendar.date(byAdding: .day, value: $0, to: referenceDate) }
            let completedAt = completedDayOffset.flatMap { calendar.date(byAdding: .day, value: $0, to: referenceDate) }
            let recordDate = sentAt ?? calendar.date(byAdding: .day, value: -(index % 14), to: referenceDate) ?? referenceDate

            return CDLCaseLog(
                id: stableID(namespace: 4, index: index),
                date: recordDate,
                direction: direction,
                status: status,
                provider: "Dr Synthetic \((index % 8) + 1)",
                patientId: index == 3 ? "SYNTHETIC, S0003" : "UITEST\(index % 20), S\(String(format: "%04d", index % 10_000))",
                caseType: caseTypes[caseTypeIndex],
                priority: index % 7 == 0 ? "rush" : "routine",
                sentToCdlAt: sentAt,
                receivedFromCdlAt: receivedAt,
                completedAt: completedAt,
                notes: index == 3
                    ? "  I called the dental laboratory.\nShip date: Friday\nEnclosures: upper model\n  "
                    : "Synthetic UI performance fixture",
                labName: CDLCaseLog.defaultLabName,
                docCaseId: "SYN-\(String(format: "%04d", index + 1))",
                product: products[caseTypeIndex],
                tooth: caseTypeIndex < 2 ? "\((index % 28) + 1)" : nil,
                shade: caseTypeIndex < 2 ? "A2" : nil,
                requestedReturnDate: sentAt.flatMap { calendar.date(byAdding: .day, value: 14, to: $0) },
                needsReview: index % 11 == 0,
                createdAt: recordDate,
                updatedAt: referenceDate
            )
        }
    }

    private static func makeLabRows(referenceDate: Date, calendar: Calendar) -> [LabWorkLog] {
        (0..<18).map { index in
            let isCompleted = index % 5 == 0
            return LabWorkLog(
                id: stableID(namespace: 5, index: index),
                receivedAt: calendar.date(byAdding: .day, value: -(index % 6), to: referenceDate) ?? referenceDate,
                completedAt: isCompleted ? referenceDate : nil,
                dueAt: calendar.date(byAdding: .day, value: index % 3 == 0 ? -2 : 3, to: referenceDate),
                doctorName: "Dr Synthetic \((index % 8) + 1)",
                patientDisplayKey: "UITEST\(index % 20), S\(String(format: "%04d", index))",
                taskTypeKeys: [LabWorkTaskType.allCases[index % LabWorkTaskType.allCases.count].rawValue],
                statusKey: isCompleted ? LabWorkStatus.completed.rawValue : LabWorkStatus.received.rawValue
            )
        }
    }

    private static func makeOperationalAssets(
        referenceDate: Date,
        calendar: Calendar
    ) -> [OperationalAsset] {
        [
            OperationalAsset(
                id: stableID(namespace: 6, index: 0),
                name: "Synthetic Scanner",
                category: .scanner,
                manufacturer: "Synthetic",
                modelName: "UI-1",
                serialNumber: "SYN-001",
                location: "Synthetic Clinic",
                vendorName: "Synthetic Vendor",
                internalOwner: "UI Tests",
                installedAt: calendar.date(byAdding: .year, value: -1, to: referenceDate),
                calibrationDueAt: calendar.date(byAdding: .day, value: -1, to: referenceDate),
                warrantyExpiresAt: calendar.date(byAdding: .year, value: 1, to: referenceDate)
            ),
            OperationalAsset(
                id: stableID(namespace: 6, index: 1),
                name: "Synthetic Mill",
                category: .millingPrinting,
                manufacturer: "Synthetic",
                modelName: "UI-2",
                assetTag: "SYN-002",
                location: "Synthetic Lab",
                serviceContact: "Synthetic Support",
                internalOwner: "UI Tests",
                installedAt: calendar.date(byAdding: .year, value: -1, to: referenceDate),
                preventiveMaintenanceDueAt: calendar.date(byAdding: .day, value: 20, to: referenceDate),
                warrantyExpiresAt: calendar.date(byAdding: .year, value: 1, to: referenceDate)
            ),
            OperationalAsset(
                id: stableID(namespace: 6, index: 2),
                name: "Synthetic Records System",
                category: .operationalSystem
            )
        ]
    }

    private static func stableID(namespace: Int, index: Int) -> UUID {
        UUID(
            uuidString: String(
                format: "00000000-0000-0000-%04d-%012d",
                namespace,
                index
            )
        )!
    }
}
#endif
