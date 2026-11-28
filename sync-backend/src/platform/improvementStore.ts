import { createHmac } from "node:crypto";
import type { AccountScope } from "./accountIsolation";
import type {
  ImprovementCandidateInput,
  ImprovementConfigResponse,
  ImprovementEventInput,
  ImprovementFrictionDigest,
  ImprovementFrictionDigestWindow,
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

/**
 * One analysis run's view of the store, bound to the single transaction that holds the account's
 * analysis-run lock. Valid only inside withExclusiveAnalysisRun; it records at most one candidate.
 */
export interface ImprovementAnalysisSession {
  getOpportunitySnapshot(): Promise<ImprovementOpportunitySnapshot>;
  recordAnalysisCandidate(record: ImprovementAnalysisCandidateRecord): Promise<ImprovementAnalysisWriteResult>;
}

export interface ImprovementStore {
  /**
   * Receives every schema-valid, not-in-future event of a batch (the route never pre-filters by
   * capture age). The implementation reads its clock once at the start and makes the single
   * capture-age decision against it (partitionImprovementEventsByCaptureAge); age-rejected events
   * are not stored, get no replay key, and are counted in `duplicates`.
   */
  appendEvents(
    scope: ImprovementAccountScope,
    contributorHash: string,
    events: readonly ImprovementEventInput[]
  ): Promise<ImprovementEventWriteResult>;
  getSummary(scope: ImprovementAccountScope): Promise<ImprovementSummary>;
  getConfig(scope: ImprovementAccountScope, contributorHash: string, readOnly?: boolean): Promise<ImprovementConfigResponse>;
  /** Read-only, aggregate-only friction digest for the scoped account and a pre-validated window. */
  getFrictionDigest(
    scope: ImprovementAccountScope,
    window: ImprovementFrictionDigestWindow
  ): Promise<ImprovementFrictionDigest>;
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
  /**
   * Serializes analysis runs for exactly one account. The account-scoped analysis-run lock is taken
   * BEFORE the snapshot read and held through the candidate write, on one transaction, so a run
   * that read older evidence can never write after a run that read newer evidence. The analysis
   * run (runImprovementAnalysis) reads and writes ONLY through this session.
   */
  withExclusiveAnalysisRun<T>(
    scope: ImprovementAccountScope,
    operation: (session: ImprovementAnalysisSession) => Promise<T>
  ): Promise<T>;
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
