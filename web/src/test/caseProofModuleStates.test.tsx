import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CaseProofModulePage } from "../pages/caseproof/CaseProofModulePage";
import type { CaseProofRuntimePosture } from "../types";

const disabledPosture: CaseProofRuntimePosture = {
  contractVersion: 1,
  environment: "production_closed",
  dataBoundary: "production_closed",
  auth: { mode: "oidc", mfa: "not_configured" },
  gates: {
    accountsEnabled: false,
    labDirectoryEnabled: false,
    externalExchangeEnabled: false,
    syntheticTrialWorkspaceEnabled: false,
    syntheticCaseSummariesEnabled: false,
    syntheticTrialReviewProgressEnabled: false,
    syntheticTrialHandoffRehearsalEnabled: false,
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

function renderModule(
  overrides: Partial<React.ComponentProps<typeof CaseProofModulePage>> = {}
) {
  const props: React.ComponentProps<typeof CaseProofModulePage> = {
    view: "home",
    onNavigate: vi.fn(),
    backendConnected: true,
    backendService: "test",
    accountScopes: null,
    labDirectoryEntries: null,
    labDirectoryError: false,
    runtimePosture: disabledPosture,
    lastRefreshedAt: null,
    webBuildLabel: "test",
    onOpenSettings: vi.fn(),
    onRefreshReadiness: vi.fn().mockResolvedValue(undefined),
    ...overrides
  };
  return { ...render(<CaseProofModulePage {...props} />), props };
}

describe("CaseProof module states", () => {
  it("shows one disabled state with one next action and no technical jargon", () => {
    renderModule();
    const status = screen.getByRole("region", { name: "CaseProof status" });
    expect(within(status).getByRole("heading", { name: "CaseProof is not turned on in this workspace yet" })).toBeInTheDocument();
    expect(within(status).getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText(/fail closed|runtime posture|actor-scoped|lifecycle/iu)).not.toBeInTheDocument();
  });

  it("shows a single retry action when the backend is unavailable", async () => {
    const retry = vi.fn().mockResolvedValue(undefined);
    renderModule({ backendConnected: false, onRefreshReadiness: retry });
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("renders a benefit-first home when packet readiness is enabled", () => {
    renderModule({
      runtimePosture: {
        ...disabledPosture,
        environment: "local_development",
        dataBoundary: "local_configuration",
        gates: { ...disabledPosture.gates, packetReadinessEnabled: true }
      }
    });
    expect(screen.getByRole("heading", { name: "Catch missing lab-case information before handoff" })).toBeInTheDocument();
    expect(screen.getByText("The readiness checklist appears on each supported case.")).toBeInTheDocument();
  });

  it("keeps the reference library to six clinic-facing cards", () => {
    renderModule({
      view: "reference",
      runtimePosture: {
        ...disabledPosture,
        environment: "local_development",
        dataBoundary: "local_configuration",
        gates: { ...disabledPosture.gates, packetReadinessEnabled: true }
      }
    });
    expect(within(screen.getByRole("region", { name: "CaseProof reference" })).getAllByRole("article")).toHaveLength(6);
  });
});
