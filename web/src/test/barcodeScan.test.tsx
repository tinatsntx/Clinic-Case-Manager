import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScanReceiveButton } from "../components/ScanReceiveButton";
import { findCaseByScannedNumber, hasBarcodeDetector, normalizeScannedCaseNumber } from "../domain/barcodeScan";
import type { CDLCaseSyncEnvelope } from "../types";

// -----------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------

function makeCase(id: string, doctorCaseId: string | null): CDLCaseSyncEnvelope {
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-05-20T14:00:00.000Z",
      direction: "Outgoing",
      status: "at-CDL",
      providerName: "Synthetic Provider",
      patientIdentifier: "SYNTHETIC, S0000",
      caseType: "Crown",
      priority: "routine",
      labName: "CDL",
      doctorCaseId,
      digitalCase: false,
      deliveryMode: "walk-over",
      product: null,
      tooth: null,
      shade: null,
      shipDate: null,
      estimatedArrivalAtCdl: null,
      requestedReturnDate: null,
      nextWalkoverDate: null,
      sentToCdlAt: "2026-05-20T15:00:00.000Z",
      receivedFromCdlAt: null,
      completedAt: null,
      cdlLastStatusRequestSentAt: null,
      cdlFollowUpResponseSummary: null,
      cdlPromisedReturnDate: null,
      cdlFollowUpAfterDate: null,
      cdlFollowUpRecordedAt: null,
      needsReview: false
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      createdAt: "2026-05-20T14:00:00.000Z",
      updatedAt: "2026-05-20T14:00:00.000Z",
      deletedAt: null,
      lastSyncedAt: null,
      baseSyncVersion: 0,
      updateSource: "seed",
      sourceDeviceId: "synthetic-seed",
      updatedByUserId: "synthetic-seed",
      conflict: null
    }
  };
}

const syntheticCases: CDLCaseSyncEnvelope[] = [
  makeCase("00000000-0000-0000-0000-000000000201", "SYN-CASE-201"),
  makeCase("00000000-0000-0000-0000-000000000202", "CN202468-1"),
  makeCase("00000000-0000-0000-0000-000000000203", null)
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// -----------------------------------------------------------------------
// Unit: normalizeScannedCaseNumber
// -----------------------------------------------------------------------

describe("normalizeScannedCaseNumber", () => {
  it("trims whitespace and uppercases", () => {
    expect(normalizeScannedCaseNumber("  syn-case-201  ")).toBe("SYNCASE201");
  });

  it("strips hyphens", () => {
    expect(normalizeScannedCaseNumber("SYN-CASE-201")).toBe("SYNCASE201");
  });

  it("strips spaces", () => {
    expect(normalizeScannedCaseNumber("CN 202 468 1")).toBe("CN2024681");
  });

  it("strips dots", () => {
    expect(normalizeScannedCaseNumber("SYN.CASE.201")).toBe("SYNCASE201");
  });

  it("strips mixed punctuation", () => {
    expect(normalizeScannedCaseNumber("CN202/468-1 ")).toBe("CN2024681");
  });

  it("returns empty string for blank input", () => {
    expect(normalizeScannedCaseNumber("")).toBe("");
    expect(normalizeScannedCaseNumber("   ")).toBe("");
  });

  it("preserves already-normalised values unchanged", () => {
    expect(normalizeScannedCaseNumber("SYNCASE201")).toBe("SYNCASE201");
  });
});

// -----------------------------------------------------------------------
// Unit: findCaseByScannedNumber
// -----------------------------------------------------------------------

describe("findCaseByScannedNumber", () => {
  it("finds an exact match after normalisation", () => {
    const found = findCaseByScannedNumber(syntheticCases, "SYN-CASE-201");
    expect(found?.record.id).toBe("00000000-0000-0000-0000-000000000201");
  });

  it("matches with punctuation stripped from raw value", () => {
    const found = findCaseByScannedNumber(syntheticCases, "syn case 201");
    expect(found?.record.id).toBe("00000000-0000-0000-0000-000000000201");
  });

  it("matches CN-style number with spaces and dashes", () => {
    const found = findCaseByScannedNumber(syntheticCases, "CN 202468 1");
    expect(found?.record.id).toBe("00000000-0000-0000-0000-000000000202");
  });

  it("returns null for an unknown number", () => {
    expect(findCaseByScannedNumber(syntheticCases, "SYN-CASE-999")).toBeNull();
  });

  it("returns null for an empty string", () => {
    expect(findCaseByScannedNumber(syntheticCases, "")).toBeNull();
  });

  it("returns null when the case doctorCaseId is null", () => {
    const noIdCases = [makeCase("00000000-0000-0000-0000-000000000204", null)];
    expect(findCaseByScannedNumber(noIdCases, "anything")).toBeNull();
  });
});

// -----------------------------------------------------------------------
// Unit: hasBarcodeDetector
// -----------------------------------------------------------------------

describe("hasBarcodeDetector", () => {
  it("returns false when BarcodeDetector is absent (jsdom)", () => {
    expect(hasBarcodeDetector()).toBe(false);
  });

  it("returns true when BarcodeDetector is present", () => {
    vi.stubGlobal("BarcodeDetector", class {});
    expect(hasBarcodeDetector()).toBe(true);
  });
});

// -----------------------------------------------------------------------
// Component: ScanReceiveButton (BarcodeDetector absent - jsdom)
// -----------------------------------------------------------------------

describe("ScanReceiveButton (BarcodeDetector absent)", () => {
  it("renders the trigger button", () => {
    const onCaseFound = vi.fn();
    render(<ScanReceiveButton cases={syntheticCases} onCaseFound={onCaseFound} />);
    expect(screen.getByRole("button", { name: "Scan case barcode" })).toBeInTheDocument();
  });

  it("does not show the modal initially", () => {
    render(<ScanReceiveButton cases={syntheticCases} onCaseFound={vi.fn()} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the modal on click and shows manual entry form", () => {
    render(<ScanReceiveButton cases={syntheticCases} onCaseFound={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan case barcode" }));
    expect(screen.getByRole("dialog", { name: "Scan to receive case" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Manual case number entry" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/e.g. SYN-CASE-101/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go" })).toBeInTheDocument();
  });

  it("does NOT offer camera UI when BarcodeDetector is absent", () => {
    render(<ScanReceiveButton cases={syntheticCases} onCaseFound={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan case barcode" }));
    expect(screen.queryByLabelText("Camera barcode scanner preview")).not.toBeInTheDocument();
  });

  it("calls onCaseFound with the matched record id on valid manual entry", () => {
    const onCaseFound = vi.fn();
    render(<ScanReceiveButton cases={syntheticCases} onCaseFound={onCaseFound} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan case barcode" }));

    const input = screen.getByPlaceholderText(/e.g. SYN-CASE-101/i);
    fireEvent.change(input, { target: { value: "SYN-CASE-201" } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));

    expect(onCaseFound).toHaveBeenCalledTimes(1);
    expect(onCaseFound).toHaveBeenCalledWith("00000000-0000-0000-0000-000000000201");
    // Modal should be closed after successful match.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("calls onCaseFound for a normalised punctuation variant", () => {
    const onCaseFound = vi.fn();
    render(<ScanReceiveButton cases={syntheticCases} onCaseFound={onCaseFound} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan case barcode" }));

    fireEvent.change(screen.getByPlaceholderText(/e.g. SYN-CASE-101/i), { target: { value: "syn case 201" } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));

    expect(onCaseFound).toHaveBeenCalledWith("00000000-0000-0000-0000-000000000201");
  });

  it('shows a no-match error message for an unknown case number', () => {
    const onCaseFound = vi.fn();
    render(<ScanReceiveButton cases={syntheticCases} onCaseFound={onCaseFound} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan case barcode" }));

    fireEvent.change(screen.getByPlaceholderText(/e.g. SYN-CASE-101/i), { target: { value: "SYN-CASE-999" } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));

    expect(onCaseFound).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/No case matches/);
    expect(screen.getByRole("alert")).toHaveTextContent("SYNCASE999");
    // Modal stays open.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows a validation error when submitting an empty input", () => {
    render(<ScanReceiveButton cases={syntheticCases} onCaseFound={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan case barcode" }));
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a case number.");
  });

  it("closes the modal when the Close button is clicked", () => {
    render(<ScanReceiveButton cases={syntheticCases} onCaseFound={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan case barcode" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close scan panel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
