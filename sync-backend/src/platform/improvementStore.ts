import { createHmac } from "node:crypto";
import type { AccountScope } from "./accountIsolation";
import type {
  ImprovementCandidateInput,
  ImprovementConfigResponse,
  ImprovementEventInput,
  ImprovementReleaseInput,
  ImprovementRollbackInput,
  ImprovementSafetySignal,
  ImprovementSummary
} from "./improvementContracts";
import type {
  ImprovementAnalysisCandidateRecord,
  ImprovementAnalysisWriteResult,
  ImprovementOpportunitySnapshot
} from "./improvementAnalysisRun";

export type { ImprovementAnalysisWriteResult } from "./improvementAnalysisRun";

export type ImprovementWriteStatus = "created" | "idempotent_existing" | "blocked";

export class ImprovementEventReplayConflictError extends Error {
  constructor() {
    super("An improvement event ID was replayed with different content.");
    this.name = "ImprovementEventReplayConflictError";
  }
}

export interface ImprovementAccountScope extends AccountScope {
  synthetic: boolean;
}

export interface ImprovementEventWriteResult {
  accepted: number;
  duplicates: number;
  expiredPruned: number;
}

export interface ImprovementAdminWriteResult {
  status: ImprovementWriteStatus;
  revision: number | null;
}

export interface ImprovementStore {
  appendEvents(
    scope: ImprovementAccountScope,
    contributorHash: string,
    events: readonly ImprovementEventInput[]
  ): Promise<ImprovementEventWriteResult>;
  getSummary(scope: ImprovementAccountScope): Promise<ImprovementSummary>;
  getConfig(scope: ImprovementAccountScope, contributorHash: string): Promise<ImprovementConfigResponse>;
  createCandidate(scope: ImprovementAccountScope, candidate: ImprovementCandidateInput): Promise<ImprovementAdminWriteResult>;
  createRelease(scope: ImprovementAccountScope, release: ImprovementReleaseInput): Promise<ImprovementAdminWriteResult>;
  createRollback(scope: ImprovementAccountScope, rollback: ImprovementRollbackInput): Promise<ImprovementAdminWriteResult>;
  recordSafetySignal(scope: ImprovementAccountScope, signal: ImprovementSafetySignal): Promise<ImprovementAdminWriteResult>;
  /** Read-only, account-scoped, enum-only per-configuration workflow counts for the analysis run. */
  getOpportunitySnapshot(scope: ImprovementAccountScope): Promise<ImprovementOpportunitySnapshot>;
  /** Writes dataset + receipt + candidate in one transaction; never creates a release. */
  recordAnalysisCandidate(
    scope: ImprovementAccountScope,
    record: ImprovementAnalysisCandidateRecord
  ): Promise<ImprovementAnalysisWriteResult>;
  close?: () => Promise<void>;
}

export function deriveImprovementContributorHash(secret: string, accountId: string, actorId: string): string {
  if (secret.length < 32) {
    throw new Error("IMPROVEMENT_HASH_SECRET must contain at least 32 characters.");
  }
  return createHmac("sha256", secret)
    .update("improvement-v1\0")
    .update(accountId)
    .update("\0")
    .update(actorId)
    .digest("hex");
}
