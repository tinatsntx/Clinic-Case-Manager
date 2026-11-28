import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import type { ExtractCasePayload, ExtractResponse, ExtractableField } from "../types";
import { FailureMessage, staffFailure, type StaffFailure } from "./SupportReference";

// Fields the AI can return — used to build the required_fields list for the request.
export const EXTRACTABLE_FIELDS: ExtractableField[] = [
  "patient_id",
  "doctor",
  "product",
  "case_type",
  "tooth",
  "shade"
];

const MAX_EXTRACT_IMAGE_BASE64_LENGTH = 2_750_000;
const RETRY_NOTICE_DELAY_MS = 4_000;
const MAX_FAST_RETRY_FAILURE_MS = 15_000;

type PreparedImage = {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  close: () => void;
};

class ScanImagePreparationError extends Error {
  constructor(readonly reason: "unsupported_image" | "image_too_large") {
    super(reason);
  }
}

/**
 * Downscale a File/Blob to at most maxDimension px on the longest side,
 * then return a base64-encoded JPEG (WITHOUT the "data:…" prefix).
 *
 * Mirrors the iOS behaviour in ImageStorageService:
 *   maxSavedImageDimension = 2200, jpegCompressionQuality = 0.68
 *
 * When the canvas API is unavailable (e.g. some test environments) the
 * function falls back to reading the file as-is and base64-encoding it
 * directly (no resize/recompress).
 */
export async function downscaleImageToBase64(
  file: File,
  // Tighter than the iOS storage settings (2200/0.68): this image is uploaded
  // transiently for extraction, and smaller JPEGs are much less likely to hit
  // mobile-network or model timeout edges.
  maxDimension = 1280,
  quality = 0.56
): Promise<string> {
  // Feature-detect canvas — jsdom does not implement canvas.getContext and
  // will throw (not return null) when called. Catch that too.
  if (typeof document !== "undefined") {
    const testCanvas = document.createElement("canvas");
    try {
      if (typeof testCanvas.getContext === "function" && testCanvas.getContext("2d")) {
        return downscaleViaCanvas(file, maxDimension, quality);
      }
    } catch {
      // canvas not available — fall through to FileReader fallback
    }
  }
  // Fallback: convert the raw file bytes to base64 without resizing.
  return fileToBase64(file);
}

async function downscaleViaCanvas(
  file: File,
  maxDimension: number,
  quality: number
): Promise<string> {
  const image = await loadImageForCanvas(file);
  const { width, height } = image;

  let targetW = width;
  let targetH = height;
  const longest = Math.max(width, height);
  if (longest > maxDimension) {
    const scale = maxDimension / longest;
    targetW = Math.floor(width * scale);
    targetH = Math.floor(height * scale);
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d")!;
    image.draw(ctx, targetW, targetH);

    let nextQuality = quality;
    let base64 = canvasToJpegBase64(canvas, nextQuality);
    while (base64.length > MAX_EXTRACT_IMAGE_BASE64_LENGTH && nextQuality > 0.42) {
      nextQuality = Math.max(0.42, nextQuality - 0.08);
      base64 = canvasToJpegBase64(canvas, nextQuality);
    }
    if (base64.length > MAX_EXTRACT_IMAGE_BASE64_LENGTH) {
      throw new ScanImagePreparationError("image_too_large");
    }
    return base64;
  } finally {
    image.close();
  }
}

async function loadImageForCanvas(file: File): Promise<PreparedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, width, height) => ctx.drawImage(bitmap, 0, 0, width, height),
        close: () => bitmap.close()
      };
    } catch {
      // Some mobile browsers cannot create ImageBitmap from camera/photo-library
      // blobs they can still render in an <img>. Try that path before failing.
    }
  }

  return loadHtmlImage(file);
}

async function loadHtmlImage(file: File): Promise<PreparedImage> {
  if (typeof Image === "undefined") {
    throw new ScanImagePreparationError("unsupported_image");
  }

  const url = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = "async";

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new ScanImagePreparationError("unsupported_image"));
      image.src = url;
      if (typeof image.decode === "function") {
        image.decode().then(resolve, () => undefined);
      }
    });

    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      draw: (ctx, width, height) => ctx.drawImage(image, 0, 0, width, height),
      close: () => URL.revokeObjectURL(url)
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function canvasToJpegBase64(canvas: HTMLCanvasElement, quality: number): string {
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return dataUrl.split(",")[1] ?? "";
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Strip data-URL prefix if present.
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64 ?? "");
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function errorStatus(error: unknown): number | null {
  if (error instanceof ApiError) {
    return error.status;
  }
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = Number((error as { status?: unknown }).status);
    return Number.isFinite(status) ? status : null;
  }
  return null;
}

function shouldRetryScanError(error: unknown, elapsedMs: number): boolean {
  if (elapsedMs > MAX_FAST_RETRY_FAILURE_MS) {
    return false;
  }
  const status = errorStatus(error);
  if (status !== null) {
    return [429, 502, 503, 504].includes(status);
  }
  return error instanceof TypeError;
}

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function scanFailureMessage(error: unknown, elapsedMs: number): string {
  if (error instanceof ScanImagePreparationError) {
    return error.reason === "image_too_large"
      ? "Photo is too large — take a closer, flatter photo and try again."
      : "Scan needs a JPEG, PNG, WebP, or a photo this browser can convert.";
  }
  const status = errorStatus(error);
  if (status === 401 || status === 403) {
    return "Sign in again to use scan fill.";
  }
  if (status === 400 || status === 413 || status === 422) {
    return "Scan could not read that image — take a clearer JPEG/PNG photo or enter manually.";
  }
  if (elapsedMs > 30_000) {
    return "Scan timed out — take a closer, flatter photo or enter manually.";
  }
  return "Scan failed — enter manually.";
}

export interface CaseSlipPhotoAidProps {
  /** When this key changes the component resets (e.g. pass a form-reset counter). */
  resetKey?: number | string;
  /**
   * When true a "Scan & fill" button is shown after a photo is selected.
   * Requires onExtracted to also be provided.
   */
  extractAvailable?: boolean;
  /**
   * Current non-empty form values used as draft_fields hints for the extraction.
   * Key = ExtractableField raw value, value = current field string.
   */
  currentDraftFields?: Partial<Record<ExtractableField, string>>;
  /**
   * Called when the backend returns extracted field values.
   * The parent should fill only currently-empty fields.
   */
  onExtracted?: (values: ExtractResponse["values"], confidenceByField: ExtractResponse["confidence_by_field"]) => void;
  /** Called to execute the extraction request. */
  onExtract?: (payload: ExtractCasePayload) => Promise<ExtractResponse | null>;
  /** Called once when a scan starts, before any extraction request. */
  onScanStart?: () => void;
  /** When this key changes, a pending scan is discarded and never fills the form; the photo stays. */
  discardScanKey?: number;
}

export function CaseSlipPhotoAid({
  resetKey,
  extractAvailable = false,
  currentDraftFields,
  onExtracted,
  onExtract,
  onScanStart,
  discardScanKey
}: CaseSlipPhotoAidProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<StaffFailure | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const currentUrlRef = useRef<string | null>(null);
  const scanGenerationRef = useRef(0);
  const scanningRef = useRef(false);
  const onExtractedRef = useRef(onExtracted);
  onExtractedRef.current = onExtracted;
  const disclosureId = useId();

  function invalidateScan() {
    scanGenerationRef.current += 1;
    scanningRef.current = false;
    setScanning(false);
  }

  // Revoke the current object URL if we have one.
  function revokeCurrentUrl() {
    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current);
      currentUrlRef.current = null;
    }
  }

  // Reset when the parent form resets (resetKey changes).
  useEffect(() => {
    if (resetKey === undefined) return;
    invalidateScan();
    revokeCurrentUrl();
    setPreviewUrl(null);
    setSelectedFile(null);
    setScanError(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  // Invalidate the scan before any promise can resume after unmount.
  useLayoutEffect(() => {
    return () => {
      scanGenerationRef.current += 1;
      revokeCurrentUrl();
    };
  }, []);

  useEffect(() => {
    if (!extractAvailable) invalidateScan();
  }, [extractAvailable]);

  useEffect(() => {
    if (!discardScanKey) return;
    invalidateScan();
    setScanError(null);
  }, [discardScanKey]);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    invalidateScan();

    // Revoke any prior URL before creating a new one.
    revokeCurrentUrl();

    const url = URL.createObjectURL(file);
    currentUrlRef.current = url;
    setPreviewUrl(url);
    setSelectedFile(file);
    setScanError(null);

    // Selection is local reference only. Sending requires the disclosed AI action.
  }

  function handleRemove() {
    invalidateScan();
    revokeCurrentUrl();
    setPreviewUrl(null);
    setSelectedFile(null);
    setScanError(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  async function handleScanAndFill() {
    if (!selectedFile) return;
    await scanFile(selectedFile);
  }

  async function scanFile(file: File) {
    if (!extractAvailable || !onExtract || !onExtracted || scanningRef.current) return;
    const generation = scanGenerationRef.current;
    const isCurrent = () => generation === scanGenerationRef.current;
    scanningRef.current = true;
    setScanning(true);
    setScanError(null);
    onScanStart?.();
    let lastFailureElapsedMs = 0;
    try {
      const base64 = await downscaleImageToBase64(file);
      if (!isCurrent()) return;
      const payload: ExtractCasePayload = {
        image_base64: base64,
        required_fields: EXTRACTABLE_FIELDS,
        draft_fields: currentDraftFields
      };
      // The AI service can cold-start; retry once only for fast transient
      // failures. Slow timeouts and validation errors should not resend the
      // same photo and make the user wait through the same failure again.
      let result = null;
      let attemptStarted = nowMs();
      try {
        result = await onExtract(payload);
      } catch (error) {
        if (!isCurrent()) return;
        const elapsedMs = nowMs() - attemptStarted;
        lastFailureElapsedMs = elapsedMs;
        if (!shouldRetryScanError(error, elapsedMs)) {
          throw error;
        }
        setScanError("Scan service warming up — retrying…");
        await new Promise((resolve) => setTimeout(resolve, RETRY_NOTICE_DELAY_MS));
        if (!isCurrent()) return;
        attemptStarted = nowMs();
        try {
          result = await onExtract(payload);
        } catch (retryError) {
          lastFailureElapsedMs = nowMs() - attemptStarted;
          throw retryError;
        }
      }
      if (!isCurrent()) return;
      if (result === null) {
        setScanError("Scan unavailable — enter manually.");
      } else {
        setScanError(null);
        onExtractedRef.current?.(result.values, result.confidence_by_field);
      }
    } catch (error) {
      if (isCurrent()) setScanError(staffFailure(scanFailureMessage(error, lastFailureElapsedMs), error));
    } finally {
      if (isCurrent()) {
        scanningRef.current = false;
        setScanning(false);
      }
    }
  }

  const showScanButton = extractAvailable && !!selectedFile && !!onExtract && !!onExtracted;

  return (
    <div className="case-slip-photo-aid">
      {!previewUrl && (
        <label className="case-slip-photo-aid-trigger">
          Add case slip photo (reference only)
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="case-slip-photo-aid-input"
            onChange={handleFileChange}
            aria-label="Add case slip photo (reference only)"
          />
        </label>
      )}

      {previewUrl && (
        <div className="case-slip-photo-aid-preview">
          <img
            src={previewUrl}
            alt="Case slip reference photo"
            className="case-slip-photo-aid-img"
          />
          <div className="case-slip-photo-aid-controls">
            <label className="case-slip-photo-aid-replace-trigger">
              Replace photo
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="case-slip-photo-aid-input"
                onChange={handleFileChange}
                aria-label="Replace case slip photo"
              />
            </label>
            <button
              type="button"
              className="case-slip-photo-aid-remove"
              onClick={handleRemove}
            >
              Remove photo
            </button>
          </div>
          {showScanButton && (
            <div className="case-slip-scan-row">
              {scanning ? (
                <span className="case-slip-scan-status" role="status" aria-live="polite">
                  Reading photo&hellip;
                </span>
              ) : (
                <button
                  type="button"
                  className="case-slip-scan-btn"
                  onClick={handleScanAndFill}
                  aria-label="Scan photo and fill form fields with AI"
                  aria-describedby={disclosureId}
                >
                  Scan &amp; fill with AI
                </button>
              )}
              {scanError ? (
                <span className="case-slip-scan-error" role="alert"><FailureMessage failure={scanError} /></span>
              ) : null}
            </div>
          )}
        </div>
      )}

      <p id={disclosureId} className="case-slip-photo-aid-caption">
        {extractAvailable && onExtract && onExtracted
          ? "Adding or replacing a photo creates a local preview; the photo is not saved with the case. Scan & fill with AI sends the photo and current form values through the clinic server to OpenAI for extraction. Review the results before saving."
          : "Reference only – not uploaded or saved with the case."}
      </p>
    </div>
  );
}
