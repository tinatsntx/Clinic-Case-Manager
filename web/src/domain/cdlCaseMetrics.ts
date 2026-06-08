import type { CDLCaseSyncEnvelope } from "../types";

export function normalizedStatus(item: CDLCaseSyncEnvelope): string {
  return item.record.status.trim().toLowerCase();
}

export function statusDisplayLabel(status: string | null | undefined): string {
  const normalized = (status ?? "").trim().toLowerCase();
  const labels: Record<string, string> = {
    intake: "Intake",
    "at-cdl": "At CDL",
    completed: "Completed",
    rework: "Rework"
  };
  return labels[normalized] ?? (status?.trim() || "Not set");
}

export function isOpenCdlCase(item: CDLCaseSyncEnvelope): boolean {
  return normalizedStatus(item) !== "completed" && !item.sync.deletedAt;
}

export function isAtCdlCase(item: CDLCaseSyncEnvelope): boolean {
  return normalizedStatus(item) === "at-cdl";
}

export function isOverdueAtCdl(item: CDLCaseSyncEnvelope, now: Date = new Date()): boolean {
  if (!isAtCdlCase(item) || item.sync.deletedAt || item.record.receivedFromCdlAt !== null) {
    return false;
  }

  if (item.record.requestedReturnDate !== null) {
    const requested = parseDate(item.record.requestedReturnDate);
    if (!requested) return false;
    return startOfLocalDay(now).getTime() > nextBusinessDayOnOrAfter(requested).getTime();
  }

  if (item.record.sentToCdlAt === null) {
    return false;
  }
  const sent = parseDate(item.record.sentToCdlAt);
  return sent ? elapsedBusinessDays(sent, now) > 7 : false;
}

export function nextCdlFollowUpEligibleDate(item: CDLCaseSyncEnvelope): Date | null {
  if (item.record.cdlFollowUpAfterDate) {
    const followUpAfter = parseDate(item.record.cdlFollowUpAfterDate);
    return followUpAfter ? nextBusinessDayOnOrAfter(followUpAfter) : null;
  }

  if (item.record.cdlPromisedReturnDate) {
    const promisedReturn = parseDate(item.record.cdlPromisedReturnDate);
    return promisedReturn ? nextBusinessDayAfter(promisedReturn) : null;
  }

  return null;
}

export function isCdlFollowUpOnHold(item: CDLCaseSyncEnvelope, now: Date = new Date()): boolean {
  const eligibleDate = nextCdlFollowUpEligibleDate(item);
  if (!eligibleDate) {
    return false;
  }
  return startOfLocalDay(now).getTime() < eligibleDate.getTime();
}

export function isLateCdlFollowUpEligible(item: CDLCaseSyncEnvelope, now: Date = new Date()): boolean {
  return isOverdueAtCdl(item, now) && !isCdlFollowUpOnHold(item, now);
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
  const requested = item.record.requestedReturnDate ? parseDate(item.record.requestedReturnDate) : null;
  const received = item.record.receivedFromCdlAt ? parseDate(item.record.receivedFromCdlAt) : null;

  if (sent && requested && requested.getTime() < sent.getTime()) return true;
  if (sent && received && received.getTime() < sent.getTime()) return true;

  return false;
}

function normalized(value: string | null): string {
  return (value ?? "").trim();
}

function isQueuedWalkover(item: CDLCaseSyncEnvelope): boolean {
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

function parseDate(value: string): Date | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function nextBusinessDayOnOrAfter(date: Date): Date {
  let cursor = startOfLocalDay(date);
  while (!isBusinessDay(cursor)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

function nextBusinessDayAfter(date: Date): Date {
  let cursor = addDays(startOfLocalDay(date), 1);
  while (!isBusinessDay(cursor)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

function elapsedBusinessDays(start: Date, end: Date): number {
  const startDay = startOfLocalDay(start);
  const endDay = startOfLocalDay(end);
  if (endDay.getTime() <= startDay.getTime()) {
    return 0;
  }

  let count = 0;
  let cursor = startDay;
  while (true) {
    cursor = addDays(cursor, 1);
    if (cursor.getTime() > endDay.getTime()) break;
    if (isBusinessDay(cursor)) count += 1;
  }
  return count;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function isBusinessDay(date: Date): boolean {
  const day = date.getDay();
  if (day === 0 || day === 6) return false;
  return !holidaysAround(date.getFullYear()).has(dayKey(date));
}

function holidaysAround(year: number): Set<string> {
  return new Set([year - 1, year, year + 1].flatMap((candidate) => holidays(candidate).map(dayKey)));
}

function holidays(year: number): Date[] {
  const fixed = [
    observedFixedHoliday(year, 0, 1),
    observedFixedHoliday(year, 5, 19),
    observedFixedHoliday(year, 6, 4),
    observedFixedHoliday(year, 10, 11),
    observedFixedHoliday(year, 11, 25)
  ];

  const variable = [
    nthWeekday(year, 0, 1, 3),
    nthWeekday(year, 1, 1, 3),
    lastWeekday(year, 4, 1),
    nthWeekday(year, 8, 1, 1),
    nthWeekday(year, 9, 1, 2),
    nthWeekday(year, 10, 4, 4)
  ];

  const nextNewYearObserved = observedFixedHoliday(year + 1, 0, 1);
  return [...fixed, ...variable, nextNewYearObserved].filter((date): date is Date => date !== null);
}

function observedFixedHoliday(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month, day);
  if (date.getDay() === 6) return addDays(date, -1);
  if (date.getDay() === 0) return addDays(date, 1);
  return date;
}

function nthWeekday(year: number, month: number, weekday: number, ordinal: number): Date {
  const first = new Date(year, month, 1);
  const delta = (weekday - first.getDay() + 7) % 7;
  return new Date(year, month, 1 + delta + (ordinal - 1) * 7);
}

function lastWeekday(year: number, month: number, weekday: number): Date {
  const last = new Date(year, month + 1, 0);
  const delta = (last.getDay() - weekday + 7) % 7;
  return addDays(last, -delta);
}

function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
