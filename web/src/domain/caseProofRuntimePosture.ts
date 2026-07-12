import type { CaseProofRuntimePosture } from "../types";

export type CaseProofRuntimePostureState = CaseProofRuntimePosture | null | undefined;

export interface CaseProofRuntimePostureSignal {
  label: "Runtime posture";
  status: string;
  detail: string;
  tone: "neutral" | "good" | "warn" | "danger";
}

const environmentLabels: Record<CaseProofRuntimePosture["environment"], string> = {
  local_development: "Local development",
  test: "Test",
  synthetic_staging: "Synthetic staging",
  production_closed: "Production closed"
};

const dataBoundaryLabels: Record<CaseProofRuntimePosture["dataBoundary"], string> = {
  local_configuration: "Local configuration",
  synthetic_only: "Synthetic-only",
  production_closed: "Production closed"
};

const authModeLabels: Record<CaseProofRuntimePosture["auth"]["mode"], string> = {
  dev: "Dev auth",
  token: "Token auth",
  oidc: "OIDC"
};

const mfaLabels: Record<CaseProofRuntimePosture["auth"]["mfa"], string> = {
  verified: "MFA verified",
  not_configured: "MFA not configured",
  not_applicable: "MFA not applicable"
};

export function summarizeCaseProofRuntimePosture(
  posture: CaseProofRuntimePostureState
): CaseProofRuntimePostureSignal {
  if (posture === undefined) {
    return {
      label: "Runtime posture",
      status: "Loading",
      tone: "neutral",
      detail: "Runtime posture is loading. Sending, uploads, AI, production, and workspace reset remain treated as closed."
    };
  }

  if (posture === null) {
    return {
      label: "Runtime posture",
      status: "Unavailable",
      tone: "danger",
      detail: "Runtime posture is unavailable. Sending, uploads, AI, production, and workspace reset remain treated as closed."
    };
  }

  const authLabel =
    posture.auth.mode === "oidc" && posture.auth.mfa === "verified"
      ? "OIDC/MFA verified"
      : `${authModeLabels[posture.auth.mode]}; ${mfaLabels[posture.auth.mfa]}`;
  const resetLabel = posture.actions.workspaceResetAvailable
    ? "Workspace reset available."
    : "Workspace reset closed.";
  const tone =
    posture.environment === "synthetic_staging" &&
    posture.dataBoundary === "synthetic_only" &&
    posture.auth.mode === "oidc" &&
    posture.auth.mfa === "verified"
      ? "good"
      : posture.environment === "production_closed"
        ? "warn"
        : "neutral";

  return {
    label: "Runtime posture",
    status: environmentLabels[posture.environment],
    tone,
    detail: `${dataBoundaryLabels[posture.dataBoundary]}; ${authLabel}. Sending closed; uploads closed; AI closed; production closed. ${resetLabel}`
  };
}
