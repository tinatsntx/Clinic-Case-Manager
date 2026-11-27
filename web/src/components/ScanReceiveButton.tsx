import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useMountedOwnership } from "../auth/clinicSessionOwnership";
import { findCaseByScannedNumber, hasBarcodeDetector, normalizeScannedCaseNumber } from "../domain/barcodeScan";
import type { CDLCaseSyncEnvelope } from "../types";

interface ScanReceiveButtonProps {
  cases: CDLCaseSyncEnvelope[];
  onCaseFound: (id: string) => void;
}

type ScanState = "idle" | "requesting" | "scanning" | "denied" | "no-match";

// BarcodeDetector is not yet in the standard TypeScript lib; declare a minimal shape.
interface BarcodeDetectorResult {
  rawValue: string;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): {
    detect(source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap): Promise<BarcodeDetectorResult[]>;
  };
}

function getBarcodeDetectorClass(): BarcodeDetectorConstructor | null {
  if (typeof window !== "undefined" && "BarcodeDetector" in window) {
    return (window as unknown as Record<string, unknown>)["BarcodeDetector"] as BarcodeDetectorConstructor;
  }
  return null;
}

export function ScanReceiveButton({ cases, onCaseFound }: ScanReceiveButtonProps) {
  const isMounted = useMountedOwnership();
  const [open, setOpen] = useState(false);
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [noMatchValue, setNoMatchValue] = useState("");
  const [manualInput, setManualInput] = useState("");
  const [manualError, setManualError] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const isDetecting = useRef(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    isDetecting.current = false;
  }, []);

  const handleClose = useCallback(() => {
    stopCamera();
    setOpen(false);
    setScanState("idle");
    setNoMatchValue("");
    setManualInput("");
    setManualError("");
  }, [stopCamera]);

  useLayoutEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleScannedValue = useCallback(
    (raw: string) => {
      stopCamera();
      const found = findCaseByScannedNumber(cases, raw);
      if (found) {
        handleClose();
        onCaseFound(found.record.id);
      } else {
        setScanState("no-match");
        setNoMatchValue(normalizeScannedCaseNumber(raw) || raw.trim());
      }
    },
    [cases, handleClose, onCaseFound, stopCamera]
  );

  const startDetectionLoop = useCallback(
    (video: HTMLVideoElement, detector: { detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResult[]> }) => {
      let lastTick = 0;
      const intervalMs = 300;

      const tick = (now: number) => {
        if (!isDetecting.current) return;
        if (now - lastTick >= intervalMs) {
          lastTick = now;
          detector
            .detect(video)
            .then((results: BarcodeDetectorResult[]) => {
              if (!isDetecting.current) return;
              if (results.length > 0 && results[0].rawValue) {
                isDetecting.current = false;
                handleScannedValue(results[0].rawValue);
                return;
              }
            })
            .catch(() => {
              // Detection errors are non-fatal; keep looping.
            });
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [handleScannedValue]
  );

  const startCamera = useCallback(async () => {
    if (!hasBarcodeDetector()) return;
    if (typeof navigator.mediaDevices?.getUserMedia !== "function") return;

    setScanState("requesting");
    setNoMatchValue("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" }
      });
      if (!isMounted()) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      streamRef.current = stream;

      const DetectorClass = getBarcodeDetectorClass();
      if (!DetectorClass) {
        stopCamera();
        setScanState("idle");
        return;
      }

      const detector = new DetectorClass({ formats: ["code_128", "code_39", "qr_code", "ean_13", "ean_8", "upc_a", "upc_e", "itf", "aztec", "data_matrix", "pdf417"] });

      setScanState("scanning");

      // Attach stream to video element after state update settles.
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) {
          stopCamera();
          return;
        }
        video.srcObject = stream;
        video.play().catch(() => {
          // Autoplay may be blocked; the user can tap play.
        });
        isDetecting.current = true;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        startDetectionLoop(video, detector as any);
      });
    } catch {
      if (isMounted()) setScanState("denied");
    }
  }, [isMounted, startDetectionLoop, stopCamera]);

  const handleOpen = useCallback(() => {
    setOpen(true);
    setScanState("idle");
    setNoMatchValue("");
    setManualInput("");
    setManualError("");
    if (hasBarcodeDetector() && typeof navigator.mediaDevices?.getUserMedia === "function") {
      void startCamera();
    }
  }, [startCamera]);

  const handleManualSubmit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      const value = manualInput.trim();
      if (!value) {
        setManualError("Enter a case number.");
        return;
      }
      setManualError("");
      const found = findCaseByScannedNumber(cases, value);
      if (found) {
        handleClose();
        onCaseFound(found.record.id);
      } else {
        setManualError(`No case matches "${normalizeScannedCaseNumber(value) || value}".`);
      }
    },
    [cases, handleClose, manualInput, onCaseFound]
  );

  const handleRetryScan = useCallback(() => {
    setNoMatchValue("");
    setScanState("idle");
    void startCamera();
  }, [startCamera]);

  const cameraAvailable = hasBarcodeDetector() && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  return (
    <>
      <button type="button" className="scan-receive-trigger" onClick={handleOpen} aria-label="Scan case barcode">
        Scan case
      </button>

      {open && (
        <div className="scan-receive-backdrop" role="dialog" aria-modal="true" aria-label="Scan to receive case">
          <div className="scan-receive-panel">
            <div className="scan-receive-header">
              <strong>Scan to receive case</strong>
              <button type="button" className="scan-receive-close" onClick={handleClose} aria-label="Close scan panel">
                Close
              </button>
            </div>

            {cameraAvailable && (
              <div className="scan-receive-camera-zone">
                {scanState === "requesting" && (
                  <p className="scan-receive-status">Requesting camera access&hellip;</p>
                )}
                {scanState === "denied" && (
                  <p className="scan-receive-status scan-receive-status--warn">
                    Camera access was denied. Use manual entry below.
                  </p>
                )}
                {(scanState === "scanning" || scanState === "no-match") && (
                  // biome-ignore lint/media/useMediaCaption: live camera preview, no captions needed
                  <video
                    ref={videoRef}
                    className="scan-receive-video"
                    playsInline
                    muted
                    aria-label="Camera barcode scanner preview"
                  />
                )}
                {scanState === "no-match" && noMatchValue && (
                  <div className="scan-receive-no-match" role="alert">
                    <span>No case matches &ldquo;{noMatchValue}&rdquo;.</span>
                    <button type="button" onClick={handleRetryScan}>
                      Scan again
                    </button>
                  </div>
                )}
                {scanState === "scanning" && (
                  <p className="scan-receive-status scan-receive-status--hint">
                    Point the camera at a case-number barcode.
                  </p>
                )}
              </div>
            )}

            <div className="scan-receive-manual">
              <strong className="scan-receive-manual-label">Case # manual entry</strong>
              <form className="scan-receive-manual-form" onSubmit={handleManualSubmit} aria-label="Manual case number entry">
                <label className="scan-receive-manual-field" htmlFor="scan-receive-manual-input">
                  Case number
                  <input
                    id="scan-receive-manual-input"
                    type="text"
                    autoComplete="off"
                    autoCapitalize="characters"
                    placeholder="e.g. SYN-CASE-101"
                    value={manualInput}
                    onChange={(e) => {
                      setManualInput(e.target.value);
                      setManualError("");
                    }}
                  />
                </label>
                {manualError && (
                  <p className="scan-receive-manual-error" role="alert">
                    {manualError}
                  </p>
                )}
                <button type="submit" className="primary-button scan-receive-go">
                  Go
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
