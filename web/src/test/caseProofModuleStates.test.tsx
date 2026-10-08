import { render, screen, waitFor, within } from "@testing-library/react";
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
    syntheticTrialMissingInformationResolutionEnabled: false,
    syntheticTrialProductionHoldChoiceEnabled: false,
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
    accountScopesActorKey: null,
    accountScopesLoaded: true,
    actorRole: "admin",
    trialWorkspaceAccess: { actorKey: null, status: "unavailable" },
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

function postureWithGates(
  gates: Partial<CaseProofRuntimePosture["gates"]>
): CaseProofRuntimePosture {
  return {
    ...disabledPosture,
    environment: "local_development",
    dataBoundary: "local_configuration",
    gates: { ...disabledPosture.gates, ...gates }
  };
}

function trialClient(
  workspace: {
    workspaceId: string;
    accountKind: "demo";
    environment: "demo";
    synthetic: true;
    membershipRole: "owner" | "operator";
  } | null,
  reject = false
) {
  const getCaseProofSyntheticTrialWorkspace = reject
    ? vi.fn().mockRejectedValue(new Error("unavailable"))
    : vi.fn().mockResolvedValue({ available: true, workspace });
  return {
    getCaseProofSyntheticTrialWorkspace,
    acceptCaseProofSyntheticTrialInvitation: vi.fn(),
    createCaseProofSyntheticTrialWorkspace: vi.fn(),
    resetCaseProofSyntheticTrialWorkspace: vi.fn()
  } as React.ComponentProps<typeof CaseProofModulePage>["trialWorkspaceClient"];
}

describe("CaseProof module states", () => {
  it("does not redirect a trial deep link before runtime availability is known", () => {
    const onNavigate = vi.fn();
    renderModule({ runtimePosture: undefined, view: "trial", onNavigate });

    expect(
      screen.getByRole("heading", { name: "Checking CaseProof availability" })
    ).toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
  });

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
      runtimePosture: postureWithGates({ packetReadinessEnabled: true })
    });
    expect(screen.getByRole("heading", { name: "Catch missing lab-case information before handoff" })).toBeInTheDocument();
    expect(screen.getByText("The readiness checklist appears on each supported case.")).toBeInTheDocument();
  });

  it("keeps the reference library to six clinic-facing cards", () => {
    renderModule({
      view: "reference",
      runtimePosture: postureWithGates({ packetReadinessEnabled: true })
    });
    expect(within(screen.getByRole("region", { name: "CaseProof reference" })).getAllByRole("article")).toHaveLength(6);
  });

  it.each(["viewer", "operator"] as const)(
    "keeps a clinic %s on reference when Trial is off",
    async (actorRole) => {
      const onNavigate = vi.fn();
      renderModule({ actorRole, onNavigate });

      expect(screen.getByRole("heading", { name: "CaseProof reference" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Trial" })).not.toBeInTheDocument();
      expect(screen.queryByText(/workspace/iu)).not.toBeInTheDocument();
      await waitFor(() =>
        expect(onNavigate).toHaveBeenCalledWith("reference", { replace: true })
      );
    }
  );

  it.each(["viewer", "operator"] as const)(
    "keeps a clinic %s out of a trial deep link without active membership",
    async (actorRole) => {
      const onNavigate = vi.fn();
      const client = trialClient(null);
      renderModule({
        actorRole,
        view: "trial",
        onNavigate,
        runtimePosture: postureWithGates({
          packetReadinessEnabled: true,
          syntheticTrialWorkspaceEnabled: true
        }),
        trialWorkspaceActorKey: `${actorRole}-user`,
        trialWorkspaceAccess: { actorKey: `${actorRole}-user`, status: "none" },
        trialWorkspaceClient: client
      });

      expect(screen.getByRole("heading", { name: "CaseProof" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Trial" })).not.toBeInTheDocument();
      expect(screen.queryByText(/workspace/iu)).not.toBeInTheDocument();
      await waitFor(() =>
        expect(onNavigate).toHaveBeenCalledWith("home", { replace: true })
      );
    }
  );

  it("keeps Trial available to an admin without loading membership", () => {
    const client = trialClient(null);
    renderModule({
      actorRole: "admin",
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      trialWorkspaceActorKey: "admin-user",
      trialWorkspaceAccess: { actorKey: "admin-user", status: "none" },
      trialWorkspaceClient: client
    });

    expect(screen.getByRole("button", { name: "Trial" })).toBeInTheDocument();
    expect(client?.getCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
  });

  it("opens the explicitly enabled production-closed Trial as a browser-only guided demo", async () => {
    const client = trialClient(null);
    renderModule({
      actorRole: "admin",
      view: "trial",
      runtimePosture: {
        ...disabledPosture
      },
      browserDemoEnabled: true,
      trialWorkspaceActorKey: "admin-user",
      trialWorkspaceAccess: { actorKey: "admin-user", status: "unavailable" },
      trialWorkspaceClient: client
    });

    const trialHome = await screen.findByRole("region", { name: "CaseProof Trial Home" });
    expect(
      within(trialHome).getByRole("heading", { name: "Start guided onboarding" })
    ).toBeInTheDocument();
    expect(
      within(trialHome).getByRole("button", { name: "Start guided onboarding" })
    ).toBeEnabled();
    expect(client?.getCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();

    await userEvent.click(
      within(trialHome).getByRole("button", { name: "Start guided onboarding" })
    );
    expect(
      screen.getByRole("region", { name: "CaseProof guided onboarding section" })
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Continue to sample packet" }));
    expect(
      screen.getByRole("region", { name: "Guided synthetic packet review" })
    ).toBeInTheDocument();
    expect(client?.getCaseProofSyntheticTrialWorkspace).not.toHaveBeenCalled();
  });

  it.each(["trial", "internal-test"] as const)(
    "replaces the production-closed workspace shell with the admin synthetic vision workflow at %s",
    async (view) => {
      const syntheticVisionClient = {
        checkReadiness: vi.fn().mockResolvedValue({
          schemaVersion: "caseproof.syntheticVisionRuntimeReadiness.v1" as const,
          status: "ready" as const,
          syntheticOnly: true as const,
          providerCallMade: false as const
        }),
        listFixtures: vi.fn().mockResolvedValue({
          fixtures: ["01", "02", "03"].map((suffix) => ({
            fixtureId: `synthetic-evidence-case-${suffix}-v2`,
            packetLabel: `Packet ${Number(suffix)}`,
            assetVersion: `synthetic-evidence-assets-${suffix}-v2`,
            assets: [
              { assetId: "source-01", sourceLabel: "Source image 1", evidenceId: "evidence:source-01", mediaType: "image/png" as const }
            ]
          }))
        }),
        reviewFixture: vi.fn(),
        loadAsset: vi.fn()
      };
      renderModule({
        actorRole: "admin",
        view,
        runtimePosture: disabledPosture,
        browserDemoEnabled: true,
        syntheticVisionDemoEnabled: true,
        syntheticVisionClient
      });

      expect(
        await screen.findByRole("button", { name: "Retry sources" })
      ).toBeEnabled();
      expect(screen.queryByText(/workspace unavailable/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/start guided onboarding/i)).not.toBeInTheDocument();
    }
  );

  it("keeps the Internal Synthetic Test on its workspace flow for an admin when the vision review is also enabled", async () => {
    const checkReadiness = vi.fn().mockRejectedValue(new Error("vision runtime unavailable"));
    const syntheticVisionClient = {
      checkReadiness,
      listFixtures: vi.fn(),
      reviewFixture: vi.fn(),
      loadAsset: vi.fn()
    };
    renderModule({
      actorRole: "admin",
      view: "internal-test",
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      syntheticVisionDemoEnabled: true,
      syntheticVisionClient,
      canManageTrialWorkspace: true,
      trialWorkspaceActorKey: "admin-user",
      trialWorkspaceAccess: { actorKey: "admin-user", status: "none" },
      trialWorkspaceClient: trialClient(null)
    });

    expect(
      await screen.findByRole("heading", { name: "Prepare an Internal Synthetic Test" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Vision runtime unavailable" })
    ).not.toBeInTheDocument();
    expect(checkReadiness).not.toHaveBeenCalled();
  });

  it("lets an admin leave the Trial vision review when its runtime is unavailable", async () => {
    const onNavigate = vi.fn();
    renderModule({
      actorRole: "admin",
      view: "trial",
      onNavigate,
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      syntheticVisionDemoEnabled: true,
      syntheticVisionClient: {
        checkReadiness: vi.fn().mockRejectedValue(new Error("vision runtime unavailable")),
        listFixtures: vi.fn(),
        reviewFixture: vi.fn(),
        loadAsset: vi.fn()
      },
      trialWorkspaceActorKey: "admin-user",
      trialWorkspaceAccess: { actorKey: "admin-user", status: "none" },
      trialWorkspaceClient: trialClient(null)
    });

    expect(
      await screen.findByRole("heading", { name: "Vision runtime unavailable" })
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back to CaseProof" }));
    expect(onNavigate).toHaveBeenCalledWith("home");
  });

  it("opens the dedicated Internal Synthetic Test from the CaseProof home", async () => {
    const onNavigate = vi.fn();
    renderModule({
      actorRole: "admin",
      onNavigate,
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      trialWorkspaceActorKey: "admin-user",
      trialWorkspaceAccess: { actorKey: "admin-user", status: "none" },
      trialWorkspaceClient: trialClient(null)
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Run Internal Synthetic Test" })
    );
    expect(onNavigate).toHaveBeenCalledWith("internal-test");
  });

  it("keeps Trial available to an account owner", () => {
    renderModule({
      accountScopesActorKey: "owner-user",
      actorRole: "operator",
      accountScopes: [
        {
          accountId: "account-1",
          accountKind: "doctor_office",
          userId: "owner-user",
          membershipRole: "owner"
        }
      ],
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      trialWorkspaceActorKey: "owner-user",
      trialWorkspaceAccess: { actorKey: "owner-user", status: "none" },
      trialWorkspaceClient: trialClient(null)
    });

    expect(screen.getByRole("button", { name: "Trial" })).toBeInTheDocument();
  });

  it("keeps the non-production pre-join Trial entry available to an unscoped operator", () => {
    renderModule({
      accountScopesActorKey: "trial-operator",
      actorRole: "operator",
      accountScopes: [],
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      trialWorkspaceActorKey: "trial-operator",
      trialWorkspaceAccess: { actorKey: "trial-operator", status: "none" },
      trialWorkspaceClient: trialClient(null)
    });

    expect(screen.getByRole("button", { name: "Trial" })).toBeInTheDocument();
  });

  it("does not treat a non-clinic account scope as unscoped Trial entry", async () => {
    const onNavigate = vi.fn();
    renderModule({
      accountScopesActorKey: "lab-operator",
      actorRole: "operator",
      accountScopes: [
        {
          accountId: "lab-account",
          accountKind: "dental_lab",
          userId: "lab-operator",
          membershipRole: "member"
        }
      ],
      view: "trial",
      onNavigate,
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      trialWorkspaceActorKey: "lab-operator",
      trialWorkspaceAccess: { actorKey: "lab-operator", status: "none" },
      trialWorkspaceClient: trialClient(null)
    });

    expect(screen.queryByRole("button", { name: "Trial" })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(onNavigate).toHaveBeenCalledWith("home", { replace: true })
    );
  });

  it("does not redirect while owner scope authorization is still loading", () => {
    const onNavigate = vi.fn();
    const { rerender, props } = renderModule({
      accountScopesLoaded: false,
      actorRole: "operator",
      view: "trial",
      onNavigate,
      accountScopes: null,
      runtimePosture: postureWithGates({
        syntheticTrialWorkspaceEnabled: true
      }),
      trialWorkspaceActorKey: "owner-user",
      trialWorkspaceAccess: { actorKey: "owner-user", status: "none" },
      trialWorkspaceClient: trialClient(null)
    });

    expect(onNavigate).not.toHaveBeenCalled();
    rerender(
      <CaseProofModulePage
        {...props}
        accountScopesActorKey="owner-user"
        accountScopesLoaded
        accountScopes={[
          {
            accountId: "account-1",
            accountKind: "doctor_office",
            userId: "owner-user",
            membershipRole: "owner"
          }
        ]}
      />
    );
    expect(onNavigate).not.toHaveBeenCalledWith("reference", { replace: true });
  });

  it("does not redirect an owner deep link while gate-off scope authorization loads", () => {
    const onNavigate = vi.fn();
    const { rerender, props } = renderModule({
      accountScopesActorKey: "owner-user",
      accountScopesLoaded: false,
      actorRole: "operator",
      view: "trial",
      onNavigate,
      accountScopes: null,
      runtimePosture: disabledPosture,
      trialWorkspaceActorKey: "owner-user",
      trialWorkspaceAccess: { actorKey: "owner-user", status: "loading" },
      trialWorkspaceClient: trialClient(null)
    });

    expect(onNavigate).not.toHaveBeenCalled();
    rerender(
      <CaseProofModulePage
        {...props}
        accountScopesLoaded
        accountScopes={[
          {
            accountId: "account-1",
            accountKind: "doctor_office",
            userId: "owner-user",
            membershipRole: "owner"
          }
        ]}
        trialWorkspaceAccess={{ actorKey: "owner-user", status: "unavailable" }}
      />
    );

    expect(
      screen.getByRole("heading", { name: "CaseProof is not turned on in this workspace yet" })
    ).toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("keeps Trial available to a participant with an active workspace", async () => {
    renderModule({
      actorRole: "viewer",
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      trialWorkspaceActorKey: "participant-user",
      trialWorkspaceAccess: {
        actorKey: "participant-user",
        status: "active",
        membershipRole: "operator"
      },
      trialWorkspaceClient: trialClient({
        workspaceId: "workspace-1",
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "operator"
      })
    });

    expect(await screen.findByRole("button", { name: "Trial" })).toBeInTheDocument();
  });

  it("does not reuse another actor's loaded scopes during an identity switch", () => {
    const onNavigate = vi.fn();
    const { rerender, props } = renderModule({
      accountScopesActorKey: "operator-a",
      accountScopesLoaded: true,
      actorRole: "operator",
      view: "home",
      onNavigate,
      accountScopes: [],
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      trialWorkspaceActorKey: "operator-a",
      trialWorkspaceAccess: { actorKey: "operator-a", status: "none" },
      trialWorkspaceClient: trialClient(null)
    });

    expect(screen.getByRole("button", { name: "Trial" })).toBeInTheDocument();
    rerender(
      <CaseProofModulePage
        {...props}
        accountScopesActorKey="operator-a"
        accountScopesLoaded={false}
        accountScopes={null}
        view="trial"
        trialWorkspaceActorKey="operator-b"
        trialWorkspaceAccess={{ actorKey: "operator-b", status: "loading" }}
      />
    );

    expect(screen.queryByRole("button", { name: "Trial" })).not.toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalledWith("home", { replace: true });
  });

  it("fails closed to clinic content when membership cannot be checked", async () => {
    renderModule({
      actorRole: "operator",
      runtimePosture: postureWithGates({
        packetReadinessEnabled: true,
        syntheticTrialWorkspaceEnabled: true
      }),
      trialWorkspaceActorKey: "operator-user",
      trialWorkspaceAccess: { actorKey: "operator-user", status: "unavailable" },
      trialWorkspaceClient: trialClient(null, true)
    });

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Trial" })).not.toBeInTheDocument()
    );
    expect(screen.getByRole("heading", { name: "CaseProof" })).toBeInTheDocument();
    expect(screen.queryByText(/workspace/iu)).not.toBeInTheDocument();
  });
});
