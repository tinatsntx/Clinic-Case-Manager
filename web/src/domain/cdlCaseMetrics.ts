import type { CDLCaseSyncEnvelope } from "../types";
import { elapsedBusinessDays, nextBusinessDayAfter, nextBusinessDayOnOrAfter } from "./businessDays";
import {
  defaultCdlTurnaroundRuleSettings,
  effectiveTurnaroundWorkdaysForCase,
  effectiveTurnaroundWorkdaysWithContext,
  type CdlTurnaroundRuleSettings,
  type TurnaroundEvaluationContext
} from "./cdlTurnaroundPolicy";
import { clinicDayKey, parseDate, startOfClinicDay } from "./clinicTime";

export function normalizedStatus(item: CDLCaseSyncEnvelope): string {
  return item.record.status.trim().toLowerCase();
}

export function statusDisplayLabel(status: string | null | undefined): string {
  const normalized = (status ?? "").trim().toLowerCase();
  const labels: Record<string, string> = {
    intake: "Intake",
    "at-cdl": "At CDL",
    completed: "Completed",
    rework: "Rework",
    "partial-return": "Partial return"
  };
  return labels[normalized] ?? (status?.trim() || "Not set");
}

export function isOpenCdlCase(item: CDLCaseSyncEnvelope): boolean {
  return normalizedStatus(item) !== "completed" && !item.sync.deletedAt;
}

export function isAtCdlCase(item: CDLCaseSyncEnvelope): boolean {
  const status = normalizedStatus(item);
  return status === "at-cdl" || status === "partial-return";
}

export function isAwaitingCdlReturn(item: CDLCaseSyncEnvelope, asOf: Date): boolean {
  if (item.sync.deletedAt) return false;
  const sent = parseDate(item.record.sentToCdlAt);
  if (!sent || sent.getTime() > asOf.getTime()) return false;

  const received = parseDate(item.record.receivedFromCdlAt);
  if (received && received.getTime() <= asOf.getTime()) return false;

  const status = normalizedStatus(item);
  if (status === "completed") return false;
  const compactStatus = status.replace(/[^a-z]/g, "");
  if (compactStatus === "atcdl") return true;

  return item.record.direction.trim().toLowerCase() === "outgoing";
}

export function isOverdueAtCdl(
  item: CDLCaseSyncEnvelope,
  now: Date = new Date(),
  settings: CdlTurnaroundRuleSettings = defaultCdlTurnaroundRuleSettings(),
  comparisonCases: CDLCaseSyncEnvelope[] = [],
  evaluationContext?: TurnaroundEvaluationContext,
  nowDayKey?: string
): boolean {
  if (item.sync.deletedAt || !isAwaitingCdlReturn(item, now)) {
    return false;
  }
  const sent = parseDate(item.record.sentToCdlAt);
  const effectiveWorkdays = evaluationContext
    ? effectiveTurnaroundWorkdaysWithContext(item.record, evaluationContext)
    : effectiveTurnaroundWorkdaysForCase(item.record, settings, comparisonCases).effectiveWorkdays;
  return sent ? elapsedBusinessDays(clinicDayKey(sent), nowDayKey ?? clinicDayKey(now)) > effectiveWorkdays : false;
}

export function nextCdlFollowUpEligibleDate(item: CDLCaseSyncEnvelope): Date | null {
  if (item.record.cdlFollowUpAfterDate) {
    const followUpAfter = clinicDayKey(item.record.cdlFollowUpAfterDate);
    return followUpAfter ? startOfClinicDay(nextBusinessDayOnOrAfter(followUpAfter)) : null;
  }

  if (item.record.cdlPromisedReturnDate) {
    const promisedReturn = clinicDayKey(item.record.cdlPromisedReturnDate);
    return promisedReturn ? startOfClinicDay(nextBusinessDayAfter(promisedReturn)) : null;
  }

  return null;
}

export function isCdlFollowUpOnHold(item: CDLCaseSyncEnvelope, now: Date = new Date()): boolean {
  const eligibleDate = nextCdlFollowUpEligibleDate(item);
  if (!eligibleDate) {
    return false;
  }
  const today = clinicDayKey(now);
  return Boolean(today && today < clinicDayKey(eligibleDate));
}

export function isLateCdlFollowUpEligible(
  item: CDLCaseSyncEnvelope,
  now: Date = new Date(),
  settings: CdlTurnaroundRuleSettings = defaultCdlTurnaroundRuleSettings(),
  comparisonCases: CDLCaseSyncEnvelope[] = []
): boolean {
  return isOverdueAtCdl(item, now, settings, comparisonCases) && !isCdlFollowUpOnHold(item, now);
}

export function hasCdlQualityIssues(item: CDLCaseSyncEnvelope): boolean {
  if (item.record.needsReview) {
    return true;
  }

  const patientIdentifier = normalized(item.record.patientIdentifier);
  const providerName = normalized(item.record.providerName);
  const doctorCaseId = normalized(item.record.doctorCaseId);
  const product = normalized(item.record.product);
  const caseType = normalized(item.record.caseType);
  const direction = normalized(item.record.direction).toLowerCase();
  const queuedWalkover = isQueuedWalkover(item);

  if (!patientIdentifier) return true;
  if (patientIdentifier.toUpperCase().startsWith("LAST,") || patientIdentifier.toUpperCase().includes("UNKNOWN")) return true;
  if (!providerName || providerName.toUpperCase() === "DR") return true;
  if (!doctorCaseId) return true;
  if (!product && !caseType) return true;
  if (item.record.requestedReturnDate === null) return true;

  if (direction === "outgoing" && item.record.sentToCdlAt === null && !queuedWalkover) return true;
  if (direction === "incoming" && item.record.receivedFromCdlAt === null) return true;

  const sent = item.record.sentToCdlAt ? parseDate(item.record.sentToCdlAt) : null;
  const requestedDay = clinicDayKey(item.record.requestedReturnDate);
  const received = item.record.receivedFromCdlAt ? parseDate(item.record.receivedFromCdlAt) : null;

  // Requested return is a clinic calendar day (stored as clinic noon), so compare days, not instants.
  if (sent && requestedDay && requestedDay < clinicDayKey(sent)) return true;
  if (sent && received && received.getTime() < sent.getTime()) return true;

  return false;
}

function normalized(value: string | null): string {
  return (value ?? "").trim();
}

export function isQueuedWalkover(item: CDLCaseSyncEnvelope): boolean {
  return (
    isWalkoverDeliveryMode(item.record.deliveryMode) &&
    item.record.nextWalkoverDate !== null &&
    item.record.sentToCdlAt === null &&
    item.record.receivedFromCdlAt === null
  );
}

function isWalkoverDeliveryMode(value: string | null): boolean {
  const normalizedMode = normalized(value).toLowerCase();
  return (
    normalizedMode === "walk-over" ||
    normalizedMode === "walkover" ||
    normalizedMode === "walk over" ||
    normalizedMode === "hand-carry" ||
    normalizedMode === "hand carry"
  );
}
