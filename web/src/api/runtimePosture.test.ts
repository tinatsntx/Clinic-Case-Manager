import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CaseProofRuntimePosture } from "../types";
import { createApiClient } from "./client";

const path = "http://test.local/v1/internal/caseproof/runtime-posture";

const localPosture: CaseProofRuntimePosture = {
  contractVersion: 1,
  environment: "local_development",
  dataBoundary: "local_configuration",
  auth: { mode: "dev", mfa: "not_applicable" },
  gates: {
    accountsEnabled: true,
    labDirectoryEnabled: true,
    externalExchangeEnabled: false,
    syntheticTrialWorkspaceEnabled: true,
    syntheticCaseSummariesEnabled: true,
    syntheticTrialReviewProgressEnabled: true,
    syntheticTrialMissingInformationResolutionEnabled: true,
    syntheticTrialProductionHoldChoiceEnabled: false,
    syntheticTrialHandoffRehearsalEnabled: true,
    packetReadinessEnabled: false,
    productionEnabled: false
  },
  actions: {
    workspaceResetAvailable: false,
    sendingAvailable: false,
    uploadsAvailable: false,
    aiAvailable: false
  }
};

const syntheticStagingPosture: CaseProofRuntimePosture = {
  ...localPosture,
  environment: "synthetic_staging",
  dataBoundary: "synthetic_only",
  auth: { mode: "oidc", mfa: "verified" },
  actions: { ...localPosture.actions, workspaceResetAvailable: true }
};

const testPosture: CaseProofRuntimePosture = {
  ...localPosture,
  environment: "test",
  dataBoundary: "local_configuration",
  auth: { mode: "token", mfa: "not_configured" }
};

const productionClosedPosture: CaseProofRuntimePosture = {
  ...localPosture,
  environment: "production_closed",
  dataBoundary: "production_closed",
  auth: { mode: "oidc", mfa: "not_configured" },
  gates: {
    ...localPosture.gates,
    accountsEnabled: false,
    labDirectoryEnabled: false,
    syntheticTrialWorkspaceEnabled: false,
    syntheticCaseSummariesEnabled: false,
    syntheticTrialReviewProgressEnabled: false,
    syntheticTrialMissingInformationResolutionEnabled: false,
    syntheticTrialProductionHoldChoiceEnabled: false,
    syntheticTrialHandoffRehearsalEnabled: false
  }
};

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body))
  };
}

function makeClient() {
  return createApiClient({
    baseUrl: "http://test.local",
    getSession: () => ({ userId: "synthetic-viewer", role: "viewer", authMode: "dev" }),
    devAuthEnabled: true,
    authMode: "token"
  });
}

describe("ApiClient CaseProof runtime posture", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["local development", localPosture],
    ["test", testPosture],
    ["synthetic staging with verified MFA", syntheticStagingPosture],
    ["production closed", productionClosedPosture]
  ])("loads and minimizes %s posture", async (_label, posture) => {
    fetchMock.mockResolvedValue(
      response(200, {
        ...posture,
        internalId: "forbidden-runtime-id",
        endpointUrl: "https://forbidden.example/runtime",
        token: "forbidden-runtime-token",
        capturedAt: "2026-07-10T12:00:00.000Z",
        serverMessage: "forbidden arbitrary server text",
        auth: { ...posture.auth, token: "forbidden-nested-token" },
        gates: { ...posture.gates, endpointUrl: "https://forbidden.example/gate" },
        actions: { ...posture.actions, timestamp: "2026-07-10T12:00:00.000Z" }
      })
    );

    await expect(makeClient().getCaseProofRuntimePosture()).resolves.toEqual(posture);
    expect(fetchMock).toHaveBeenCalledWith(path, expect.objectContaining({ credentials: "omit" }));
    const request = fetchMock.mock.lastCall?.[1] as RequestInit;
    expect((request.headers as Headers).get("X-Dev-User")).toBe("synthetic-viewer");
  });

  it("rejects contract drift that would open a protected capability", async () => {
    fetchMock
      .mockResolvedValueOnce(
        response(200, {
          ...syntheticStagingPosture,
          actions: { ...syntheticStagingPosture.actions, sendingAvailable: true }
        })
      )
      .mockResolvedValueOnce(
        response(200, {
          ...syntheticStagingPosture,
          gates: { ...syntheticStagingPosture.gates, productionEnabled: true }
        })
      );

    await expect(makeClient().getCaseProofRuntimePosture()).rejects.toThrow(
      "Malformed CaseProof runtime posture response"
    );
    await expect(makeClient().getCaseProofRuntimePosture()).rejects.toThrow(
      "Malformed CaseProof runtime posture response"
    );
  });

  it("rejects posture that omits the synthetic handoff rehearsal gate", async () => {
    const { syntheticTrialHandoffRehearsalEnabled: _omitted, ...gates } =
      syntheticStagingPosture.gates;
    fetchMock.mockResolvedValue(response(200, { ...syntheticStagingPosture, gates }));

    await expect(makeClient().getCaseProofRuntimePosture()).rejects.toThrow(
      "Malformed CaseProof runtime posture response"
    );
  });
});
