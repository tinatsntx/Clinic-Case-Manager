import SwiftUI
import UIKit
#if canImport(VisionKit)
import VisionKit

struct CaseBarcodeScannerSheet: View {
    @Environment(\.dismiss) private var dismiss
    let knownCaseNumbers: [String]
    var onScanned: (String) -> Void
    var onClose: () -> Void
    @State private var candidateValues: [String] = []
    @State private var scannerError: String?
    @State private var finished = false
    @State private var selectionRequest: ReceiveCameraManualSelection?

    var body: some View {
        NavigationStack {
            ZStack {
                CaseBarcodeScannerRepresentable(
                    knownCaseNumbers: knownCaseNumbers,
                    isActive: !finished,
                    selectionRequest: selectionRequest,
                    onScanned: handleSelection,
                    onCandidatesChanged: { if !finished { candidateValues = $0 } },
                    onUnavailable: { if !finished { scannerError = $0; candidateValues = [] } }
                )
                VStack {
                    Text(scannerError ?? "Fit one CN or its barcode inside the box. Hold steady, or tap a detected number. Pinch to zoom if the print is small.")
                        .font(.caption.weight(.semibold))
                        .multilineTextAlignment(.center)
                        .padding(12)
                        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
                    Spacer()
                }
                .padding(.horizontal, 16)
                .padding(.top, 18)
                .allowsHitTesting(false)
                if !candidateValues.isEmpty {
                    VStack {
                        Spacer()
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Detected open cases — tap to choose")
                                .font(.caption2.weight(.semibold))
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(candidateValues, id: \.self) { value in
                                        Button(value) { selectionRequest = ReceiveCameraManualSelection(value: value) }
                                            .buttonStyle(.borderedProminent)
                                            .controlSize(.small)
                                    }
                                }
                            }
                        }
                        .padding(10)
                        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
                        .padding(16)
                    }
                }
            }
            .navigationTitle("Scan Case Number")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", action: close)
                }
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in close() }
    }

    private func handleSelection(_ value: String) {
        guard !finished, scannerError == nil else { return }
        finished = true
        onScanned(value)
        dismiss()
    }

    private func close() {
        guard !finished else { return }
        finished = true
        onClose()
        dismiss()
    }
}

private struct ReceiveCameraManualSelection {
    let id = UUID()
    let value: String
}

private struct CaseBarcodeScannerRepresentable: UIViewControllerRepresentable {
    let knownCaseNumbers: [String]
    let isActive: Bool
    let selectionRequest: ReceiveCameraManualSelection?
    var onScanned: (String) -> Void
    var onCandidatesChanged: ([String]) -> Void
    var onUnavailable: (String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(knownCaseNumbers: knownCaseNumbers, onScanned: onScanned,
                    onCandidatesChanged: onCandidatesChanged, onUnavailable: onUnavailable)
    }

    func makeUIViewController(context: Context) -> ReceiveCaseScannerViewController {
        let scanner = DataScannerViewController(
            recognizedDataTypes: [
                .barcode(symbologies: [.code128, .code39, .code39Checksum, .code93, .upce, .ean8, .ean13, .pdf417, .qr]),
                .text(languages: ["en-US"], textContentType: nil)
            ],
            // Keep small-print resolution. VisionKit owns focus, lens and capture cadence.
            qualityLevel: .accurate,
            recognizesMultipleItems: true,
            isHighFrameRateTrackingEnabled: false,
            isPinchToZoomEnabled: true,
            isGuidanceEnabled: true,
            isHighlightingEnabled: true
        )
        let coordinator = context.coordinator
        scanner.delegate = coordinator
        return ReceiveCaseScannerViewController(scanner: scanner,
            onAppear: { [weak coordinator] in coordinator?.start(scanner) },
            onDisappear: { [weak coordinator] in coordinator?.suspend(scanner) },
            onRegionChanged: { [weak coordinator] in coordinator?.clearRecognition() })
    }

    func updateUIViewController(_ controller: ReceiveCaseScannerViewController, context: Context) {
        if !isActive { context.coordinator.stop(controller.scanner) }
        context.coordinator.updateKnownCases(knownCaseNumbers)
        if let selectionRequest {
            context.coordinator.requestSelection(selectionRequest, scanner: controller.scanner)
        }
    }

    static func dismantleUIViewController(_ controller: ReceiveCaseScannerViewController, coordinator: Coordinator) {
        coordinator.stop(controller.scanner)
        controller.scanner.delegate = nil
    }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        private var knownCaseNumbers: [String]
        private var index: ReceiveCameraCaseIndex
        private var state = ReceiveCameraScanState()
        private var lastRawValues: [String] = []
        private var selectionWork: DispatchWorkItem?
        private var started = false
        private var lastSelectionRequestID: UUID?
        private let onScanned: (String) -> Void
        private let onCandidatesChanged: ([String]) -> Void
        private let onUnavailable: (String) -> Void

        init(knownCaseNumbers: [String], onScanned: @escaping (String) -> Void,
             onCandidatesChanged: @escaping ([String]) -> Void, onUnavailable: @escaping (String) -> Void) {
            self.knownCaseNumbers = knownCaseNumbers
            index = ReceiveCameraCaseIndex(knownCaseNumbers: knownCaseNumbers)
            self.onScanned = onScanned
            self.onCandidatesChanged = onCandidatesChanged
            self.onUnavailable = onUnavailable
        }

        func start(_ scanner: DataScannerViewController) {
            guard !state.isClosed, !started else { return }
            state.resume()
            guard state.isActive else { return }
            do {
                try scanner.startScanning()
                started = true
            } catch {
                unavailable(scanner)
            }
        }

        func stop(_ scanner: DataScannerViewController) {
            state.invalidate()
            selectionWork?.cancel()
            selectionWork = nil
            started = false
            scanner.stopScanning()
        }

        func suspend(_ scanner: DataScannerViewController) {
            state.suspend()
            selectionWork?.cancel()
            selectionWork = nil
            lastRawValues = []
            started = false
            scanner.stopScanning()
            onCandidatesChanged([])
        }

        func requestSelection(_ request: ReceiveCameraManualSelection, scanner: DataScannerViewController) {
            guard request.id != lastSelectionRequestID else { return }
            lastSelectionRequestID = request.id
            let revision = state.revision
            // SwiftUI delivers button requests during updateUIViewController.
            // Revalidate on delivery, including after a cancelled dismissal.
            DispatchQueue.main.async { [weak self, weak scanner] in
                guard let self, let scanner, scanner.isScanning,
                      let value = self.state.select(request.value, revision: revision) else { return }
                self.finish(value, scanner: scanner)
            }
        }

        func updateKnownCases(_ values: [String]) {
            guard values != knownCaseNumbers else { return }
            knownCaseNumbers = values
            index = ReceiveCameraCaseIndex(knownCaseNumbers: values)
            clearRecognition()
        }

        func clearRecognition() {
            selectionWork?.cancel()
            selectionWork = nil
            lastRawValues = []
            state.observe(.init(), now: ProcessInfo.processInfo.systemUptime)
            // Layout / SwiftUI updates can call this; publish after that update.
            DispatchQueue.main.async { [weak self] in
                guard let self, self.state.isActive, self.state.snapshot.candidates.isEmpty else { return }
                self.onCandidatesChanged([])
            }
        }

        func dataScanner(_ scanner: DataScannerViewController, becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable) {
            unavailable(scanner)
        }

        private func unavailable(_ scanner: DataScannerViewController) {
            guard state.isActive else { return }
            stop(scanner)
            // No OCR, identifiers, or raw error details are logged or uploaded.
            onUnavailable("Camera scanning is unavailable. Close and reopen the scanner, or enter the CN manually.")
        }

        func dataScanner(_ scanner: DataScannerViewController, didTapOn item: RecognizedItem) {
            guard let raw = rawValue(item) else { return }
            let tapped = index.snapshot(rawValues: [raw]).candidates
            guard tapped.count == 1, let value = tapped.first?.value,
                  let selected = state.select(value) else { return }
            finish(selected, scanner: scanner)
        }

        func dataScanner(_ scanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            observe(allItems, scanner: scanner)
        }
        func dataScanner(_ scanner: DataScannerViewController, didUpdate updatedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            observe(allItems, scanner: scanner)
        }
        func dataScanner(_ scanner: DataScannerViewController, didRemove removedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            observe(allItems, scanner: scanner)
        }

        private func observe(_ items: [RecognizedItem], scanner: DataScannerViewController) {
            guard state.isActive, !state.didSelect else { return }
            let region = scanner.regionOfInterest ?? .zero
            let rawValues = items.filter { item in
                let bounds = item.bounds
                // Never let a partially visible suffix or an off-guide label win.
                return ReceiveCameraScanRegion.contains(
                    corners: [bounds.topLeft, bounds.topRight, bounds.bottomLeft, bounds.bottomRight], in: region)
            }.compactMap(rawValue).sorted()
            // Geometry-only updates need no repeated parsing or SwiftUI publication.
            guard rawValues != lastRawValues else { return }
            lastRawValues = rawValues
            let previousValues = state.snapshot.candidates.map(\.value)
            state.observe(index.snapshot(rawValues: rawValues), now: ProcessInfo.processInfo.systemUptime)
            let values = state.snapshot.candidates.map(\.value)
            if values != previousValues { onCandidatesChanged(values) }
            selectionWork?.cancel()
            selectionWork = nil
            guard let deadline = state.selectionDeadline else { return }
            let work = DispatchWorkItem { [weak self, weak scanner] in
                guard let self, let scanner, scanner.isScanning,
                      let value = self.state.selectIfStable(now: ProcessInfo.processInfo.systemUptime) else { return }
                self.finish(value, scanner: scanner)
            }
            selectionWork = work
            DispatchQueue.main.asyncAfter(deadline: .now() + max(0, deadline - ProcessInfo.processInfo.systemUptime), execute: work)
        }

        private func finish(_ value: String, scanner: DataScannerViewController) {
            stop(scanner)
            onScanned(value)
        }

        private func rawValue(_ item: RecognizedItem) -> String? {
            switch item {
            case .barcode(let barcode): return barcode.payloadStringValue
            case .text(let text): return text.transcript
            @unknown default: return nil
            }
        }
    }
}

/// Start only after presentation, and use the scanner's coordinates for both
/// its recognition region and the guide. Re-layout also clears pending selection.
final class ReceiveCaseScannerViewController: UIViewController {
    let scanner: DataScannerViewController
    private let onAppear: () -> Void
    private let onDisappear: () -> Void
    private let onRegionChanged: () -> Void
    private let guide = CAShapeLayer()

    init(scanner: DataScannerViewController, onAppear: @escaping () -> Void,
         onDisappear: @escaping () -> Void, onRegionChanged: @escaping () -> Void) {
        self.scanner = scanner
        self.onAppear = onAppear
        self.onDisappear = onDisappear
        self.onRegionChanged = onRegionChanged
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override func viewDidLoad() {
        super.viewDidLoad()
        addChild(scanner)
        view.addSubview(scanner.view)
        scanner.didMove(toParent: self)
        guide.fillColor = UIColor.clear.cgColor
        guide.strokeColor = UIColor.systemYellow.cgColor
        guide.lineWidth = 3
        guide.lineDashPattern = [10, 7]
        scanner.overlayContainerView.layer.addSublayer(guide)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        scanner.view.frame = view.bounds
        scanner.view.layoutIfNeeded()
        let region = ReceiveCameraScanRegion.rect(in: scanner.view.bounds)
        if scanner.regionOfInterest != region {
            onRegionChanged()
            scanner.regionOfInterest = region
        }
        let guideRect = scanner.overlayContainerView.convert(region, from: scanner.view)
        guide.path = UIBezierPath(roundedRect: guideRect, cornerRadius: 14).cgPath
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        onAppear()
    }

    override func viewWillDisappear(_ animated: Bool) {
        onDisappear()
        super.viewWillDisappear(animated)
    }
}
#endif
