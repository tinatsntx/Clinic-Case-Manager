/**
 * Tests for the AI scan-and-fill case extraction feature.
 *
 * Covers:
 *   1. client.ts: extractCaseFields returns null on 404/403, resolves on 200.
 *   2. client.ts: aiExtractAvailable probe (400 => true, 404/403 => false).
 *   3. downscaleImageToBase64: falls back to raw base64 when canvas unavailable.
 *   4. CaseSlipPhotoAid: "Scan & fill" button visibility and interaction.
 *   5. CaseFormPage: fill-only-empty, user-value-preserved, revert link,
 *      low-confidence hint.
 */

import { cleanup, fireEvent, render, screen, act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "../api/client";
import { CaseSlipPhotoAid, downscaleImageToBase64 } from "../components/CaseSlipPhotoAid";
import { CaseFormPage } from "../pages/CaseFormPage";
import type { ExtractCasePayload, ExtractResponse, Session } from "../types";
import { AuthProvider } from "../auth/AuthContext";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const syntheticSession: Session = {
  userId: "synthetic-operator",
  role: "operator",
  authMode: "dev",
  backendVerified: true
};

function makeTurnaroundSettings() {
  return {
    rules: [],
    defaultWorkdays: 5,
    useHistoricalAverage: false
  };
}

function syntheticImageFile(name = "slip.jpg") {
  return new File(["synthetic-image-bytes"], name, { type: "image/jpeg" });
}

function makeExtractResponse(overrides: Partial<ExtractResponse> = {}): ExtractResponse {
  return {
    values: {
      patient_id: "SMITH, J1234",
      doctor: "Dr. Jones",
      case_type: "Crown",
      product: "Zirconia",
      tooth: "14",
      shade: "A2"
    },
    confidence_by_field: {
      patient_id: 0.95,
      doctor: 0.90,
      case_type: 0.88,
      product: 0.80, // < 0.85 — should show review hint
      tooth: 0.92,
      shade: 0.70 // < 0.85 — should show review hint
    },
    ...overrides
  };
}

/** Minimal ApiClient mock. Only implements methods needed for these tests. */
function makeApiClient(overrides: Partial<ReturnType<typeof createApiClient>> = {}) {
  return {
    health: vi.fn().mockResolvedValue({ ok: true, service: "test", time: "" }),
    me: vi.fn().mockResolvedValue({ id: "synthetic-operator", role: "operator", authMode: "dev" }),
    listCases: vi.fn().mockResolvedValue([]),
    getCase: vi.fn().mockResolvedValue(null),
    createCase: vi.fn().mockImplementation((p: unknown) => Promise.resolve(p)),
    updateCase: vi.fn().mockResolvedValue(null),
    deleteCase: vi.fn().mockResolvedValue(null),
    unarchiveCase: vi.fn().mockResolvedValue(null),
    syncSince: vi.fn().mockResolvedValue([]),
    auditForCase: vi.fn().mockResolvedValue({ data: [] }),
    listSyncConflictAudit: vi.fn().mockResolvedValue({ data: [] }),
    getIphoneDashboardSnapshot: vi.fn().mockResolvedValue(null),
    listDoctorContacts: vi.fn().mockResolvedValue(null),
    listPendingReviews: vi.fn().mockResolvedValue(null),
    listPatients: vi.fn().mockResolvedValue(null),
    listTaskItems: vi.fn().mockResolvedValue(null),
    listOperationalAssets: vi.fn().mockResolvedValue(null),
    listCaseProofAccountScopes: vi.fn().mockResolvedValue(null),
    listCaseProofLabDirectoryEntries: vi.fn().mockResolvedValue(null),
    dryRunIphoneBackup: vi.fn().mockResolvedValue(null),
    commitIphoneBackup: vi.fn().mockResolvedValue(null),
    createIphoneImportSession: vi.fn().mockResolvedValue(null),
    getIphoneImportSession: vi.fn().mockResolvedValue(null),
    cancelIphoneImportSession: vi.fn().mockResolvedValue(null),
    exportBackendData: vi.fn().mockRejectedValue(new Error("disabled")),
    extractCaseFields: vi.fn().mockResolvedValue(makeExtractResponse()),
    aiExtractAvailable: vi.fn().mockResolvedValue(true),
    ...overrides
  };
}

/** Render CaseFormPage wrapped in the AuthProvider. */
function renderFormPage(
  props: Partial<Parameters<typeof CaseFormPage>[0]> & {
    initialSession?: Session;
  } = {}
) {
  const { initialSession = syntheticSession, ...rest } = props;
  return render(
    <AuthProvider initialSession={initialSession} authMode="token">
      <CaseFormPage
        cases={[]}
        turnaroundSettings={makeTurnaroundSettings() as never}
        conflict={null}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
        onCancel={vi.fn()}
        extractAvailable={true}
        apiClient={makeApiClient() as never}
        {...rest}
      />
    </AuthProvider>
  );
}

// ---------------------------------------------------------------------------
// 1. client.ts: extractCaseFields
// ---------------------------------------------------------------------------

describe("ApiClient.extractCaseFields", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeResponse(status: number, body: unknown) {
    const text = JSON.stringify(body);
    return {
      ok: status >= 200 && status < 300,
      status,
      text: () => Promise.resolve(text)
    };
  }

  function makeClient() {
    return createApiClient({
      baseUrl: "http://test.local",
      getSession: () => ({ userId: "u1", role: "operator", authMode: "dev" }),
      devAuthEnabled: true,
      authMode: "token"
    });
  }

  it("normalizes the proxy's top-level field shape into ExtractResponse", async () => {
    // Real shape captured from the live AI proxy: extracted fields sit at the
    // TOP LEVEL alongside confidence_by_field / source_by_field - there is no
    // "values" wrapper.
    fetchMock.mockResolvedValue(
      makeResponse(200, {
        patient_id: "SYNTHETIC, S0000",
        doctor: "Dr Synthetic",
        product: "",
        confidence_by_field: { patient_id: 0.93, doctor: 0.7 },
        source_by_field: { patient_id: "ai", doctor: "ai" },
        request_id: "synthetic-request"
      })
    );
    const client = makeClient();
    const result = await client.extractCaseFields({ image_base64: "abc" });
    expect(result).toEqual({
      values: { patient_id: "SYNTHETIC, S0000", doctor: "Dr Synthetic" },
      field_sources: { patient_id: "ai", doctor: "ai" },
      confidence_by_field: { patient_id: 0.93, doctor: 0.7 }
    });
  });

  it("returns empty values when the proxy extracts nothing", async () => {
    fetchMock.mockResolvedValue(makeResponse(200, { confidence_by_field: {}, source_by_field: {} }));
    const client = makeClient();
    const result = await client.extractCaseFields({ image_base64: "abc" });
    expect(result).toEqual({ values: {}, field_sources: {}, confidence_by_field: {} });
  });

  it("returns null on 404", async () => {
    fetchMock.mockResolvedValue(makeResponse(404, { error: "not found" }));
    const client = makeClient();
    const result = await client.extractCaseFields({ image_base64: "abc" });
    expect(result).toBeNull();
  });

  it("returns null on 403", async () => {
    fetchMock.mockResolvedValue(makeResponse(403, { error: "forbidden" }));
    const client = makeClient();
    const result = await client.extractCaseFields({ image_base64: "abc" });
    expect(result).toBeNull();
  });

  it("throws for non-404/403 errors (e.g. 500)", async () => {
    fetchMock.mockResolvedValue(makeResponse(500, { error: "server error" }));
    const client = makeClient();
    await expect(client.extractCaseFields({ image_base64: "abc" })).rejects.toBeInstanceOf(ApiError);
  });
});

// ---------------------------------------------------------------------------
// 2. client.ts: aiExtractAvailable
// ---------------------------------------------------------------------------

describe("ApiClient.aiExtractAvailable", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeResponse(status: number, body: unknown) {
    const text = JSON.stringify(body);
    return {
      ok: status >= 200 && status < 300,
      status,
      text: () => Promise.resolve(text)
    };
  }

  function makeClient() {
    return createApiClient({
      baseUrl: "http://test.local",
      getSession: () => ({ userId: "u1", role: "operator", authMode: "dev" }),
      devAuthEnabled: true,
      authMode: "token"
    });
  }

  it("returns true when backend replies 400 (route exists, body invalid)", async () => {
    fetchMock.mockResolvedValue(makeResponse(400, { error: "bad request" }));
    const client = makeClient();
    expect(await client.aiExtractAvailable()).toBe(true);
  });

  it("returns true when backend replies 200 (feature enabled + accepts empty probe)", async () => {
    fetchMock.mockResolvedValue(makeResponse(200, { values: {} }));
    const client = makeClient();
    expect(await client.aiExtractAvailable()).toBe(true);
  });

  it("returns false when backend replies 404 (route not registered)", async () => {
    fetchMock.mockResolvedValue(makeResponse(404, { error: "not found" }));
    const client = makeClient();
    expect(await client.aiExtractAvailable()).toBe(false);
  });

  it("returns false when backend replies 403 (forbidden)", async () => {
    fetchMock.mockResolvedValue(makeResponse(403, { error: "forbidden" }));
    const client = makeClient();
    expect(await client.aiExtractAvailable()).toBe(false);
  });

  it("returns false on network error", async () => {
    fetchMock.mockRejectedValue(new TypeError("network failure"));
    const client = makeClient();
    expect(await client.aiExtractAvailable()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 3. downscaleImageToBase64: canvas unavailable fallback
// ---------------------------------------------------------------------------

describe("downscaleImageToBase64 canvas fallback", () => {
  let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    // Save and stub out getContext so the canvas path is blocked.
    originalGetContext = HTMLCanvasElement.prototype.getContext;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    HTMLCanvasElement.prototype.getContext = () => null as any;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    cleanup();
  });

  it("returns a non-empty base64 string via the FileReader fallback", async () => {
    const file = syntheticImageFile();
    const result = await downscaleImageToBase64(file);
    // Should be a non-empty base64-looking string (no data: prefix).
    expect(typeof result).toBe("string");
    expect(result.length).toBeGreaterThan(0);
    expect(result).not.toContain("data:");
  });
});

// ---------------------------------------------------------------------------
// 4. CaseSlipPhotoAid: Scan & fill button
// ---------------------------------------------------------------------------

describe("CaseSlipPhotoAid Scan & fill", () => {
  let mockCreate: ReturnType<typeof vi.fn>;
  let mockRevoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockCreate = vi.fn().mockReturnValue("blob:synthetic/fake-url");
    mockRevoke = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: mockCreate,
      revokeObjectURL: mockRevoke
    });
    // Stub createImageBitmap so the canvas path in downscaleImageToBase64 does
    // not fail in jsdom (which doesn't implement canvas drawing).
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({
      width: 100,
      height: 100,
      close: vi.fn()
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("does not show Scan & fill before a photo is selected", () => {
    render(
      <CaseSlipPhotoAid
        extractAvailable={true}
        onExtract={vi.fn()}
        onExtracted={vi.fn()}
      />
    );
    expect(screen.queryByRole("button", { name: /scan photo and fill/i })).not.toBeInTheDocument();
  });

  it("does not show Scan & fill when extractAvailable is false even with photo", () => {
    render(
      <CaseSlipPhotoAid
        extractAvailable={false}
        onExtract={vi.fn()}
        onExtracted={vi.fn()}
      />
    );
    const input = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(input, { target: { files: [syntheticImageFile()] } });
    expect(screen.queryByRole("button", { name: /scan photo and fill/i })).not.toBeInTheDocument();
  });

  /**
   * Real client over a stubbed fetch. New Case sends an empty availability
   * probe POST ("{}") to the same route, so image-bearing extraction requests
   * are identified by an image_base64 body rather than by URL alone.
   */
  function makeFetchingClient() {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ doctor: "Dr. Synthetic" })) })
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = createApiClient({
      baseUrl: "http://test.local",
      getSession: () => ({ userId: "u1", role: "operator", authMode: "dev" }),
      devAuthEnabled: true,
      authMode: "token"
    });
    const imageRequests = () =>
      fetchMock.mock.calls
        .map(([, init]) => (init as RequestInit | undefined)?.body)
        .filter((body): body is string => typeof body === "string" && body.includes("image_base64"))
        .map((body) => JSON.parse(body) as ExtractCasePayload);
    return { fetchMock, client, imageRequests };
  }

  it("attach and replace show local previews with zero image requests", async () => {
    const { fetchMock, client, imageRequests } = makeFetchingClient();
    expect(await client.aiExtractAvailable()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0][1] as RequestInit).body).toBe("{}");
    const onExtracted = vi.fn();
    render(<CaseSlipPhotoAid extractAvailable onExtract={client.extractCaseFields} onExtracted={onExtracted} />);

    fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
    expect(screen.getByAltText("Case slip reference photo")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Replace case slip photo"), {
      target: { files: [new File(["synthetic-replacement-bytes"], "replacement.jpg", { type: "image/jpeg" })] }
    });
    expect(screen.getByAltText("Case slip reference photo")).toBeInTheDocument();
    expect(mockCreate).toHaveBeenCalledTimes(2);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)); });

    expect(imageRequests()).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onExtracted).not.toHaveBeenCalled();
    expect(screen.getByText(/sends the photo and current form values/i)).toHaveTextContent(/OpenAI/i);
    expect(screen.getByRole("button", { name: /scan photo and fill.*AI/i })).toHaveTextContent("Scan & fill with AI");
  });

  it("one click extracts the current photo", async () => {
    const { client, imageRequests } = makeFetchingClient();
    const onExtracted = vi.fn();
    render(
      <CaseSlipPhotoAid
        extractAvailable
        onExtract={client.extractCaseFields}
        onExtracted={onExtracted}
        currentDraftFields={{ shade: "A2" }}
      />
    );
    fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
    fireEvent.change(screen.getByLabelText("Replace case slip photo"), {
      target: { files: [new File(["synthetic-replacement-bytes"], "replacement.jpg", { type: "image/jpeg" })] }
    });
    const button = screen.getByRole("button", { name: /scan photo and fill.*AI/i });
    // Both clicks land before React re-renders, so the second one reaches the
    // in-flight guard while the button is still attached.
    act(() => {
      button.click();
      button.click();
    });

    await waitFor(() => expect(onExtracted).toHaveBeenCalledTimes(1));
    expect(onExtracted).toHaveBeenCalledWith({ doctor: "Dr. Synthetic" }, undefined);
    const requests = imageRequests();
    expect(requests).toHaveLength(1);
    expect(requests[0].image_base64).toBe(btoa("synthetic-replacement-bytes"));
    expect(requests[0].draft_fields).toEqual({ shade: "A2" });
  });

  it("calls onExtract and onExtracted with extracted values", async () => {
    const mockResponse = makeExtractResponse();
    const onExtract = vi.fn().mockResolvedValue(mockResponse);
    const onExtracted = vi.fn();

    render(
      <CaseSlipPhotoAid
        extractAvailable={true}
        onExtract={onExtract}
        onExtracted={onExtracted}
      />
    );

    const input = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(input, { target: { files: [syntheticImageFile()] } });

    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
    await waitFor(() => expect(onExtracted).toHaveBeenCalled());

    expect(onExtract).toHaveBeenCalledTimes(1);
    const payload: ExtractCasePayload = onExtract.mock.calls[0][0];
    expect(payload.required_fields).toContain("patient_id");
    expect(payload.required_fields).toContain("doctor");

    expect(onExtracted).toHaveBeenCalledWith(
      mockResponse.values,
      mockResponse.confidence_by_field
    );
  });

  it("shows error message when onExtract returns null", async () => {
    const onExtract = vi.fn().mockResolvedValue(null);

    render(
      <CaseSlipPhotoAid
        extractAvailable={true}
        onExtract={onExtract}
        onExtracted={vi.fn()}
      />
    );

    const input = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(input, { target: { files: [syntheticImageFile()] } });

    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());

    expect(screen.getByRole("alert")).toHaveTextContent(/scan unavailable/i);
  });

  it("retries once for a fast transient scan failure", async () => {
    const onExtract = vi.fn().mockRejectedValue(new TypeError("network failure"));

    render(
      <CaseSlipPhotoAid
        extractAvailable={true}
        onExtract={onExtract}
        onExtracted={vi.fn()}
      />
    );

    const input = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(input, { target: { files: [syntheticImageFile()] } });

    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
    // First failure shows the warming-up retry notice; the retry (about 4s
    // later) also fails and the final error lands. Two attempts total.
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/warming up/i);

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/scan failed/i), {
      timeout: 8000
    });
    expect(onExtract).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-retryable invalid-image failures", async () => {
    const onExtract = vi.fn().mockRejectedValue(new ApiError(422, { error: "invalid_image" }));

    render(
      <CaseSlipPhotoAid
        extractAvailable={true}
        onExtract={onExtract}
        onExtracted={vi.fn()}
      />
    );

    const input = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(input, { target: { files: [syntheticImageFile()] } });
    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/could not read that image/i);
    expect(screen.getByRole("alert")).not.toHaveTextContent(/warming up/i);
    expect(onExtract).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// 5. CaseFormPage: fill behaviour
// ---------------------------------------------------------------------------

describe("CaseFormPage scan-and-fill behaviour", () => {
  let mockCreate: ReturnType<typeof vi.fn>;
  let mockRevoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockCreate = vi.fn().mockReturnValue("blob:synthetic/fake-url");
    mockRevoke = vi.fn();
    vi.stubGlobal("URL", Object.assign(class extends URL {}, {
      createObjectURL: mockCreate,
      revokeObjectURL: mockRevoke
    }));
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({
      width: 200,
      height: 100,
      close: vi.fn()
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function triggerScan(extractResponse: ExtractResponse) {
    const apiClient = makeApiClient({
      extractCaseFields: vi.fn().mockResolvedValue(extractResponse)
    });

    renderFormPage({ apiClient: apiClient as never });

    // Select a photo.
    const photoInput = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(photoInput, { target: { files: [syntheticImageFile()] } });

    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
    await waitFor(() => expect(apiClient.extractCaseFields).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: /scan photo and fill/i })).toBeInTheDocument());
  }

  it("fills empty fields after a successful scan", async () => {
    await triggerScan(makeExtractResponse());

    // patientIdentifier should be filled (was empty before).
    const patientInput = screen.getByLabelText(/Patient identifier/i) as HTMLInputElement;
    expect(patientInput.value).toBe("SMITH, J1234");

    // Provider (mapped from doctor) should be filled.
    const providerInput = screen.getByLabelText(/Provider/i) as HTMLInputElement;
    expect(providerInput.value).toBe("Dr. Jones");
  });

  it("preserves manual edits made while an authorized scan is outstanding", async () => {
    let resolve!: (value: ExtractResponse) => void;
    const extractCaseFields = vi.fn().mockImplementation(() => new Promise((done) => { resolve = done; }));
    renderFormPage({ apiClient: makeApiClient({ extractCaseFields }) as never });
    fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
    await waitFor(() => expect(extractCaseFields).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText(/Patient identifier/i), { target: { value: "MANUAL, M0001" } });
    // A field typed into and then cleared while the scan is pending stays blank.
    fireEvent.change(screen.getByLabelText(/Provider/i), { target: { value: "Manual Synthetic Doctor" } });
    fireEvent.change(screen.getByLabelText(/Provider/i), { target: { value: "" } });
    await act(async () => { resolve(makeExtractResponse()); });
    expect(screen.getByLabelText(/Patient identifier/i)).toHaveValue("MANUAL, M0001");
    expect(screen.getByLabelText(/Provider/i)).toHaveValue("");
    expect(screen.getByLabelText(/^Product/i)).toHaveValue("Zirconia");
  });

  it("discarded scans cannot retry or fill fields", async () => {
    // Pending: removing the photo while the request is outstanding drops the result.
    let resolve!: (value: ExtractResponse) => void;
    const pendingExtract = vi.fn().mockImplementation(() => new Promise((done) => { resolve = done; }));
    const pendingView = renderFormPage({ apiClient: makeApiClient({ extractCaseFields: pendingExtract }) as never });
    fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
    await waitFor(() => expect(pendingExtract).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    await act(async () => { resolve(makeExtractResponse()); });
    expect(screen.getByLabelText(/Provider/i)).toHaveValue("");
    expect(screen.getByLabelText(/^Product/i)).toHaveValue("");
    expect(screen.queryByText(/filled from the scan/i)).not.toBeInTheDocument();
    expect(pendingExtract).toHaveBeenCalledTimes(1);
    pendingView.unmount();

    // Retrying: a fast transient failure schedules one retry; replacing the photo cancels it.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const failingExtract = vi.fn().mockRejectedValue(new TypeError("synthetic transient failure"));
      renderFormPage({ apiClient: makeApiClient({ extractCaseFields: failingExtract }) as never });
      fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
      fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/warming up/i));
      fireEvent.change(screen.getByLabelText("Replace case slip photo"), { target: { files: [syntheticImageFile("replacement.jpg")] } });
      await act(async () => { await vi.advanceTimersByTimeAsync(4_001); });
      expect(failingExtract).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByLabelText(/Provider/i)).toHaveValue("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("manual Save omits image bytes", async () => {
    const apiClient = makeApiClient();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderFormPage({ apiClient: apiClient as never, onSubmit });
    fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
    fireEvent.change(screen.getByLabelText(/Provider/i), { target: { value: "Synthetic Doctor" } });
    fireEvent.change(screen.getByLabelText(/Patient identifier/i), { target: { value: "SYNTHETIC, S0000" } });
    fireEvent.change(screen.getByLabelText(/Case type/i), { target: { value: "Crown" } });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].record).toMatchObject({ providerName: "Synthetic Doctor", patientIdentifier: "SYNTHETIC, S0000" });
    expect(JSON.stringify(onSubmit.mock.calls[0][0])).not.toMatch(/image_base64|synthetic-image-bytes|blob:synthetic/);
    expect(apiClient.extractCaseFields).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByAltText("Case slip reference photo")).not.toBeInTheDocument());
  });

  it("cancel clears a local preview without extracting or saving", async () => {
    const apiClient = makeApiClient();
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    renderFormPage({ apiClient: apiClient as never, onSubmit, onCancel });
    fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(apiClient.extractCaseFields).not.toHaveBeenCalled();
    expect(screen.queryByAltText("Case slip reference photo")).not.toBeInTheDocument();
  });

  it("does NOT overwrite a pre-existing user-typed value", async () => {
    const apiClient = makeApiClient({
      extractCaseFields: vi.fn().mockResolvedValue(
        makeExtractResponse({ values: { doctor: "AI Doctor", product: "AI Product" } })
      )
    });

    renderFormPage({ apiClient: apiClient as never });

    // Pre-fill the provider field.
    const providerInput = screen.getByLabelText(/Provider/i) as HTMLInputElement;
    fireEvent.change(providerInput, { target: { value: "Original Doctor" } });

    // Select a photo and scan.
    const photoInput = screen.getByLabelText("Add case slip photo (reference only)");
    fireEvent.change(photoInput, { target: { files: [syntheticImageFile()] } });

    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
    await waitFor(() => expect(apiClient.extractCaseFields).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: /scan photo and fill/i })).toBeInTheDocument());

    // Provider should NOT be overwritten.
    expect(providerInput.value).toBe("Original Doctor");
    // Product was empty so it should be filled.
    const productInput = screen.getByLabelText(/^Product/i) as HTMLInputElement;
    expect(productInput.value).toBe("AI Product");
  });

  it("shows the AI-fill banner and 'Clear scan fills' link after a scan", async () => {
    await triggerScan(makeExtractResponse());
    expect(screen.getByRole("status")).toHaveTextContent(/filled from the scan/i);
    expect(screen.getByRole("button", { name: /clear scan fills/i })).toBeInTheDocument();
  });

  it("reverts AI-filled fields when 'Clear scan fills' is clicked", async () => {
    await triggerScan(makeExtractResponse());

    const patientInput = screen.getByLabelText(/Patient identifier/i) as HTMLInputElement;
    expect(patientInput.value).toBe("SMITH, J1234");

    fireEvent.click(screen.getByRole("button", { name: /clear scan fills/i }));

    // After revert, patient field should be empty again.
    expect(patientInput.value).toBe("");
    // Banner should be gone.
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("'Clear scan fills' discards a scan still in flight", async () => {
    let resolveSecond!: (value: ExtractResponse) => void;
    const extractCaseFields = vi.fn()
      .mockResolvedValueOnce(makeExtractResponse())
      .mockImplementationOnce(() => new Promise((done) => { resolveSecond = done; }));
    renderFormPage({ apiClient: makeApiClient({ extractCaseFields }) as never });
    fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
    await waitFor(() => expect(screen.getByLabelText(/Provider/i)).toHaveValue("Dr. Jones"));

    fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
    await waitFor(() => expect(extractCaseFields).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: /clear scan fills/i }));
    expect(screen.getByLabelText(/Provider/i)).toHaveValue("");
    await act(async () => { resolveSecond(makeExtractResponse()); });

    expect(screen.getByLabelText(/Provider/i)).toHaveValue("");
    expect(screen.getByLabelText(/Patient identifier/i)).toHaveValue("");
    expect(screen.queryByRole("button", { name: /clear scan fills/i })).not.toBeInTheDocument();
    // The photo stays and can be scanned again.
    expect(screen.getByRole("button", { name: /scan photo and fill/i })).toBeEnabled();
  });

  it("'Clear scan fills' during a retry notice cancels the retry and clears the notice", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const extractCaseFields = vi.fn()
        .mockResolvedValueOnce(makeExtractResponse())
        .mockRejectedValue(new TypeError("synthetic transient failure"));
      renderFormPage({ apiClient: makeApiClient({ extractCaseFields }) as never });
      fireEvent.change(screen.getByLabelText("Add case slip photo (reference only)"), { target: { files: [syntheticImageFile()] } });
      fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
      await waitFor(() => expect(screen.getByLabelText(/Provider/i)).toHaveValue("Dr. Jones"));

      fireEvent.click(screen.getByRole("button", { name: /scan photo and fill/i }));
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/warming up/i));
      fireEvent.click(screen.getByRole("button", { name: /clear scan fills/i }));
      await act(async () => { await vi.advanceTimersByTimeAsync(4_001); });

      expect(extractCaseFields).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByLabelText(/Provider/i)).toHaveValue("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows 'please review' hint on low-confidence (< 0.85) fields", async () => {
    await triggerScan(
      makeExtractResponse({
        confidence_by_field: {
          shade: 0.70 // below threshold
        }
      })
    );
    // shade tag should include "please review"
    const tags = screen.getAllByText(/from scan/i);
    const shadeTag = tags.find((el) => el.textContent?.includes("please review"));
    expect(shadeTag).toBeTruthy();
  });

  it("does not show 'please review' hint when confidence is >= 0.85", async () => {
    await triggerScan(
      makeExtractResponse({
        confidence_by_field: {
          patient_id: 0.90,
          doctor: 0.95,
          case_type: 0.88,
          product: 0.85,
          tooth: 0.92,
          shade: 0.86
        }
      })
    );
    expect(screen.queryByText(/please review/i)).not.toBeInTheDocument();
  });

  it("updates the ai-fill map correctly after user edits a filled field", async () => {
    await triggerScan(makeExtractResponse());

    // Confirm product was filled.
    const productInput = screen.getByLabelText(/^Product/i) as HTMLInputElement;
    expect(productInput.value).toBe("Zirconia");

    // User edits the product field.
    fireEvent.change(productInput, { target: { value: "Custom Value" } });

    // "Clear scan fills" should still be present (other AI-filled fields remain).
    expect(screen.getByRole("button", { name: /clear scan fills/i })).toBeInTheDocument();
  });
});
