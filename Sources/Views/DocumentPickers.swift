import SwiftUI
import UniformTypeIdentifiers
import UIKit

struct DocumentOpenPicker: UIViewControllerRepresentable {
    let contentTypes: [UTType]
    var allowsMultipleSelection: Bool = false
    var asCopy: Bool = false
    let onPick: ([URL]) -> Void
    let onCancel: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onPick: onPick, onCancel: onCancel)
    }

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let controller = UIDocumentPickerViewController(forOpeningContentTypes: contentTypes, asCopy: asCopy)
        controller.delegate = context.coordinator
        controller.allowsMultipleSelection = allowsMultipleSelection
        return controller
    }

    func updateUIViewController(_ uiViewController: UIDocumentPickerViewController, context: Context) {}

    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        private let onPick: ([URL]) -> Void
        private let onCancel: () -> Void

        init(onPick: @escaping ([URL]) -> Void, onCancel: @escaping () -> Void) {
            self.onPick = onPick
            self.onCancel = onCancel
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            onPick(urls)
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentAt url: URL) {
            onPick([url])
        }

        func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
            onCancel()
        }
    }
}

struct DocumentExportPicker: UIViewControllerRepresentable {
    let urls: [URL]
    let onPick: ([URL]) -> Void
    let onCancel: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onPick: onPick, onCancel: onCancel)
    }

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let controller = UIDocumentPickerViewController(forExporting: urls, asCopy: true)
        controller.delegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ uiViewController: UIDocumentPickerViewController, context: Context) {}

    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        private let onPick: ([URL]) -> Void
        private let onCancel: () -> Void

        init(onPick: @escaping ([URL]) -> Void, onCancel: @escaping () -> Void) {
            self.onPick = onPick
            self.onCancel = onCancel
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            onPick(urls)
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentAt url: URL) {
            onPick([url])
        }

        func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
            onCancel()
        }
    }
}

struct PresentedDocumentOpenPicker: UIViewControllerRepresentable {
    @Binding var isPresented: Bool
    let contentTypes: [UTType]
    var allowsMultipleSelection: Bool = false
    var asCopy: Bool = false
    let onPick: ([URL]) -> Void
    let onCancel: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(
            isPresented: $isPresented,
            onPick: onPick,
            onCancel: onCancel
        )
    }

    func makeUIViewController(context: Context) -> UIViewController {
        let controller = UIViewController()
        controller.view.backgroundColor = .clear
        return controller
    }

    func updateUIViewController(_ uiViewController: UIViewController, context: Context) {
        context.coordinator.sync(
            isPresented: isPresented,
            from: uiViewController,
            contentTypes: contentTypes,
            allowsMultipleSelection: allowsMultipleSelection,
            asCopy: asCopy
        )
    }

    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        private let isPresented: Binding<Bool>
        private let onPick: ([URL]) -> Void
        private let onCancel: () -> Void
        private weak var picker: UIDocumentPickerViewController?

        init(
            isPresented: Binding<Bool>,
            onPick: @escaping ([URL]) -> Void,
            onCancel: @escaping () -> Void
        ) {
            self.isPresented = isPresented
            self.onPick = onPick
            self.onCancel = onCancel
        }

        func sync(
            isPresented: Bool,
            from controller: UIViewController,
            contentTypes: [UTType],
            allowsMultipleSelection: Bool,
            asCopy: Bool
        ) {
            if isPresented {
                DispatchQueue.main.async {
                    self.presentIfNeeded(
                        from: controller,
                        contentTypes: contentTypes,
                        allowsMultipleSelection: allowsMultipleSelection,
                        asCopy: asCopy
                    )
                }
            } else if let picker, picker.presentingViewController != nil {
                picker.dismiss(animated: true)
                self.picker = nil
            }
        }

        private func presentIfNeeded(
            from controller: UIViewController,
            contentTypes: [UTType],
            allowsMultipleSelection: Bool,
            asCopy: Bool
        ) {
            guard picker == nil,
                  controller.viewIfLoaded?.window != nil,
                  controller.presentedViewController == nil else {
                return
            }

            let picker: UIDocumentPickerViewController
            let folderOnly = contentTypes.count == 1 && contentTypes[0] == .folder
            if folderOnly {
                picker = UIDocumentPickerViewController(
                    documentTypes: [UTType.folder.identifier],
                    in: .open
                )
            } else {
                picker = UIDocumentPickerViewController(
                    forOpeningContentTypes: contentTypes,
                    asCopy: asCopy
                )
            }
            picker.delegate = self
            picker.allowsMultipleSelection = folderOnly ? true : allowsMultipleSelection
            self.picker = picker
            controller.present(picker, animated: true)
        }

        private func finish() {
            picker = nil
            isPresented.wrappedValue = false
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            finish()
            onPick(urls)
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentAt url: URL) {
            finish()
            onPick([url])
        }

        func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
            finish()
            onCancel()
        }
    }
}
