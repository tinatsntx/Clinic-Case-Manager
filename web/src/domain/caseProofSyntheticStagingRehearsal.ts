export const CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_PACKET_IDS = Object.freeze([
  "SYN-TRIAL-001",
  "SYN-TRIAL-002",
  "SYN-TRIAL-003"
] as const);

export const CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS = Object.freeze([
  Object.freeze({
    id: "confirm_synthetic_workspace_packet",
    label: "Confirm synthetic workspace and packet"
  }),
  Object.freeze({
    id: "inspect_packet_readiness_missing_info",
    label: "Inspect packet readiness and missing information"
  }),
  Object.freeze({
    id: "inspect_route_exchange_blockers",
    label: "Inspect route and exchange blockers"
  }),
  Object.freeze({
    id: "confirm_protected_actions_closed",
    label: "Confirm protected actions are closed"
  })
] as const);

export type CaseProofSyntheticStagingRehearsalPacketId =
  (typeof CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_PACKET_IDS)[number];
export type CaseProofSyntheticStagingRehearsalCheckpointId =
  (typeof CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS)[number]["id"];

export interface CaseProofSyntheticStagingRehearsalScope {
  readonly actorKey: string;
  readonly workspaceId: string;
  readonly packetId: CaseProofSyntheticStagingRehearsalPacketId;
}

export interface CaseProofSyntheticStagingRehearsalState {
  readonly scope: CaseProofSyntheticStagingRehearsalScope;
  readonly completedCheckpointIds: readonly CaseProofSyntheticStagingRehearsalCheckpointId[];
  readonly status: "in_progress" | "complete";
}

const workspaceIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export function createCaseProofSyntheticStagingRehearsal(
  scope: CaseProofSyntheticStagingRehearsalScope
): CaseProofSyntheticStagingRehearsalState {
  assertScope(scope);
  return freezeState(scope, []);
}

export function setCaseProofSyntheticStagingRehearsalCheckpointCompletion(
  state: CaseProofSyntheticStagingRehearsalState,
  checkpointId: CaseProofSyntheticStagingRehearsalCheckpointId,
  completed: boolean
): CaseProofSyntheticStagingRehearsalState {
  assertState(state);
  if (!isCanonicalCheckpointId(checkpointId)) {
    throw new Error("Invalid synthetic staging rehearsal checkpoint id");
  }
  if (typeof completed !== "boolean") {
    throw new Error("Invalid synthetic staging rehearsal checkpoint completion");
  }

  const completedCheckpointIds = completed
    ? state.completedCheckpointIds.includes(checkpointId)
      ? state.completedCheckpointIds
      : [...state.completedCheckpointIds, checkpointId]
    : state.completedCheckpointIds.filter((completedCheckpointId) => completedCheckpointId !== checkpointId);
  return freezeState(state.scope, completedCheckpointIds);
}

export function isCaseProofSyntheticStagingRehearsalInScope(
  state: CaseProofSyntheticStagingRehearsalState,
  scope: CaseProofSyntheticStagingRehearsalScope
): boolean {
  assertState(state);
  assertScope(scope);
  return (
    state.scope.actorKey === scope.actorKey &&
    state.scope.workspaceId === scope.workspaceId &&
    state.scope.packetId === scope.packetId
  );
}

function assertState(state: CaseProofSyntheticStagingRehearsalState): void {
  if (typeof state !== "object" || state === null || Array.isArray(state)) {
    throw new Error("Invalid synthetic staging rehearsal state");
  }
  assertScope(state.scope);
  if (!Array.isArray(state.completedCheckpointIds)) {
    throw new Error("Invalid synthetic staging rehearsal checkpoint state");
  }
  if (
    state.completedCheckpointIds.some((checkpointId) => !isCanonicalCheckpointId(checkpointId)) ||
    new Set(state.completedCheckpointIds).size !== state.completedCheckpointIds.length
  ) {
    throw new Error("Invalid synthetic staging rehearsal checkpoint state");
  }
  const isComplete = state.completedCheckpointIds.length === CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS.length;
  if ((state.status === "complete") !== isComplete) {
    throw new Error("Invalid synthetic staging rehearsal status");
  }
}

function assertScope(scope: CaseProofSyntheticStagingRehearsalScope): void {
  if (
    typeof scope !== "object" ||
    scope === null ||
    !isNonEmptyString(scope.actorKey) ||
    !workspaceIdPattern.test(scope.workspaceId) ||
    !isCanonicalPacketId(scope.packetId)
  ) {
    throw new Error("Invalid synthetic staging rehearsal scope");
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isCanonicalPacketId(value: unknown): value is CaseProofSyntheticStagingRehearsalPacketId {
  return typeof value === "string" && CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_PACKET_IDS.includes(value as CaseProofSyntheticStagingRehearsalPacketId);
}

function isCanonicalCheckpointId(value: unknown): value is CaseProofSyntheticStagingRehearsalCheckpointId {
  return (
    typeof value === "string" &&
    CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS.some((checkpoint) => checkpoint.id === value)
  );
}

function freezeState(
  scope: CaseProofSyntheticStagingRehearsalScope,
  completedCheckpointIds: readonly CaseProofSyntheticStagingRehearsalCheckpointId[]
): CaseProofSyntheticStagingRehearsalState {
  const canonicalCompletedCheckpointIds = CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS.filter((checkpoint) =>
    completedCheckpointIds.includes(checkpoint.id)
  ).map((checkpoint) => checkpoint.id);
  return Object.freeze({
    scope: Object.freeze({ ...scope }),
    completedCheckpointIds: Object.freeze([...canonicalCompletedCheckpointIds]),
    status:
      canonicalCompletedCheckpointIds.length === CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS.length
        ? "complete"
        : "in_progress"
  });
}
