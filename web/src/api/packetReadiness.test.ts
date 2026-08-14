import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "./client";

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body))
  };
}

function client() {
  return createApiClient({
    baseUrl: "http://test.local",
    getSession: () => ({ userId: "viewer", role: "viewer", authMode: "dev" }),
    devAuthEnabled: true,
    authMode: "token"
  });
}

const readiness = {
  contractVersion: 1,
  caseId: "00000000-0000-4000-8000-000000000001",
  templateKey: "single_crown",
  templateLabel: "Single Crown",
  status: "incomplete",
  ready: false,
  counts: { required: 10, present: 8, missing: 2, unverified: 0, recommendedMissing: 1 },
  items: [
    {
      key: "shade",
      label: "Shade",
      importance: "required",
      evidenceKind: "scalar_field",
      status: "missing",
      blocking: true
    }
  ]
};

describe("ApiClient packet readiness", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("loads minimized checklist metadata", async () => {
    fetchMock.mockResolvedValue(response(200, readiness));
    await expect(client().getCaseProofPacketReadiness?.(readiness.caseId)).resolves.toEqual(readiness);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `http://test.local/v1/caseproof/cases/${readiness.caseId}/readiness`
    );
  });

  it("accepts an unverified checklist without dropping the whole section", async () => {
    // A rejected response silently hides packet readiness, so the parser must
    // accept every status the backend can emit.
    const needsConfirmation = {
      ...readiness,
      status: "needs_confirmation",
      ready: true,
      counts: { required: 10, present: 8, missing: 0, unverified: 2, recommendedMissing: 0 },
      items: [{ ...readiness.items[0], status: "unverified", blocking: false }]
    };
    fetchMock.mockResolvedValue(response(200, needsConfirmation));

    await expect(client().getCaseProofPacketReadiness?.(readiness.caseId)).resolves.toEqual(
      needsConfirmation
    );
  });

  it("treats a disabled route as an absent UI section", async () => {
    fetchMock.mockResolvedValue(response(404, { error: "not_found" }));
    await expect(client().getCaseProofPacketReadiness?.(readiness.caseId)).resolves.toBeNull();
  });

  it("rejects raw-field drift in place of checklist metadata", async () => {
    fetchMock.mockResolvedValue(
      response(200, {
        ...readiness,
        items: [{ ...readiness.items[0], status: "A1" }]
      })
    );
    await expect(client().getCaseProofPacketReadiness?.(readiness.caseId)).rejects.toThrow(
      "Malformed CaseProof packet-readiness response"
    );
  });
});
