import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "./client";

const path = "http://test.local/v1/caseproof/synthetic-trial-workspace";
const workspace = {
  workspaceId: "11111111-1111-4111-8111-111111111111",
  accountKind: "demo",
  environment: "demo",
  synthetic: true,
  membershipRole: "owner"
} as const;

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(body === undefined ? "" : JSON.stringify(body))
  };
}

function makeClient() {
  return createApiClient({
    baseUrl: "http://test.local",
    getSession: () => ({ userId: "synthetic-owner", role: "admin", authMode: "dev" }),
    devAuthEnabled: true,
    authMode: "token"
  });
}

describe("ApiClient synthetic trial workspace lifecycle", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gets an enabled workspace and minimizes the response", async () => {
    fetchMock.mockResolvedValue(response(200, { workspace: { ...workspace, actorId: "hidden" } }));

    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      available: true,
      workspace
    });
    expect(fetchMock).toHaveBeenCalledWith(path, expect.objectContaining({ credentials: "omit" }));
  });

  it("distinguishes a disabled 404 from an enabled empty workspace", async () => {
    fetchMock.mockResolvedValueOnce(response(404, { error: "not found" }));
    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      available: false,
      workspace: null
    });

    fetchMock.mockResolvedValueOnce(response(200, { workspace: null }));
    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      available: true,
      workspace: null
    });
  });

  it("creates a valid workspace and rejects malformed responses", async () => {
    fetchMock.mockResolvedValueOnce(response(201, {
      workspace: { ...workspace, actorId: "hidden" },
      created: true
    }));
    await expect(makeClient().createCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      workspace,
      created: true
    });
    expect(fetchMock).toHaveBeenLastCalledWith(path, expect.objectContaining({ method: "POST" }));
    expect(fetchMock.mock.lastCall?.[1]).not.toHaveProperty("body");

    fetchMock.mockResolvedValueOnce(response(200, { workspace, created: false }));
    await expect(makeClient().createCaseProofSyntheticTrialWorkspace()).resolves.toEqual({
      workspace,
      created: false
    });

    fetchMock.mockResolvedValueOnce(response(200, {
      workspace: { ...workspace, synthetic: false },
      created: false
    }));
    await expect(makeClient().createCaseProofSyntheticTrialWorkspace()).rejects.toThrow(
      "Malformed synthetic trial workspace response"
    );

    fetchMock.mockResolvedValueOnce(response(200, { workspace }));
    await expect(makeClient().createCaseProofSyntheticTrialWorkspace()).rejects.toThrow(
      "Malformed synthetic trial workspace response"
    );
  });

  it("resets with a quoted If-Match value and no body", async () => {
    fetchMock.mockResolvedValue(response(204, undefined));

    await expect(makeClient().resetCaseProofSyntheticTrialWorkspace(workspace.workspaceId)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(path, expect.objectContaining({ method: "DELETE" }));
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect(request.body).toBeUndefined();
    expect((request.headers as Headers).get("If-Match")).toBe('"11111111-1111-4111-8111-111111111111"');
  });

  it("rejects an invalid reset id before making a request", async () => {
    await expect(makeClient().resetCaseProofSyntheticTrialWorkspace("not-a-uuid")).rejects.toThrow(
      "Invalid synthetic trial workspace id"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("propagates non-404 failures", async () => {
    fetchMock.mockResolvedValue(response(503, { error: "unavailable" }));
    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).rejects.toEqual(
      expect.objectContaining({ status: 503 })
    );
    await expect(makeClient().getCaseProofSyntheticTrialWorkspace()).rejects.toBeInstanceOf(ApiError);
  });
});
