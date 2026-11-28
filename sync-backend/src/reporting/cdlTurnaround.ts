/**
 * Backend CDL turnaround/overdue layer for reporting.
 *
 * Mirrors the web `cdlTurnaroundPolicy`/`cdlCaseMetrics` rules and the iOS
 * `CDLTurnaroundPolicyService`: a global default of 11 workdays, per
 * case-type overrides, and an effective threshold that lengthens to the
 * ceiling of the observed completed-case average for the case type. All
 * date math runs on clinic-local day keys from `businessDays.ts`, so the
 * UTC server clock never shifts an overdue boundary.
 *
 * Pure computation over `CDLCaseSyncEnvelope` rows; no storage, routes, or
 * feature flags.
 */

import type { CDLCaseRecord, CDLCaseSyncEnvelope } from "../types";
import { DEFAULT_CLINIC_TIME_ZONE, clinicDayKeyFromIso, elapsedBusinessDays } from "./businessDays";

export const DEFAULT_CDL_TURNAROUND_WORKDAYS = 11;
const MIN_TURNAROUND_WORKDAYS = 1;
export const MAX_TURNAROUND_WORKDAYS = 90;

export interface CdlTurnaroundRuleSettings {
  defaultWorkdays: number;
  caseTypeOverrides: Record<string, number>;
}

export interface TurnaroundEvaluationContext {
  timeZone: string;
  settings: CdlTurnaroundRuleSettings;
  effectiveWorkdaysByCaseType: Record<string, number>;
  averageWorkdaysByCaseType: Record<string, number>;
  completedSamplesByCaseType: Record<string, number>;
}

type TurnaroundCaseRecord = Pick<CDLCaseRecord, "caseType"> & Partial<Pick<CDLCaseRecord, "product">>;

const INVALID_CASE_TYPE_KEYS = new Set([
  "at cdl",
  "case",
  "case type",
  "cdl",
  "completed",
  "digital",
  "digital case",
  "incoming",
  "intake",
  "n a",
  "na",
  "new case",
  "none",
  "open",
  "outgoing",
  "product",
  "rework",
  "routine",
  "rush",
  "unknown",
  "unspecified"
]);

const CANONICAL_CASE_TYPES: Record<string, string> = {
  bridge: "Bridge",
  crown: "Crown",
  denture: "Denture",
  "denture rpd combo": "Denture + RPD Combo",
  flipper: "Flipper",
  implant: "Implant",
  model: "Model",
  "night guard": "Night Guard",
  partial: "RPD",
  retainer: "Retainer",
  rpd: "RPD"
};

export function normalizedCaseTypeKey(value: string | null | undefined): string {
  const cleaned = (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "unspecified";
}

export function turnaroundOverrideComparisonKey(value: string | null | undefined): string {
  return normalizedCaseTypeKey(value).replaceAll(" ", "");
}

export function caseTypeDisplayLabel(value: string | null | undefined): string {
  const cleaned = (value ?? "").replace(/\s+/g, " ").trim();
  return cleaned || "Unspecified";
}

function cleanedDisplayValue(value: string | null | undefined): string | null {
  const cleaned = (value ?? "").replace(/\s+/g, " ").trim();
  return cleaned || null;
}

function hasDentureRpdComboSignal(product: string | null | undefined, caseType: string | null | undefined): boolean {
  const key = normalizedCaseTypeKey([caseType, product].filter(Boolean).join(" "));
  const hasPartial = key.includes("rpd") || key.includes("partial") || key.includes("partials");
  const completeDentureSignals = [
    "complete denture",
    "complete dentures",
    "full denture",
    "full dentures",
    "upper denture",
    "lower denture",
    "denture upper",
    "denture lower",
    "maxillary denture",
    "mandibular denture",
    "denture maxillary",
    "denture mandibular",
    "avadent",
    "acrylic setup",
    "setup process"
  ];
  return hasPartial && completeDentureSignals.some((signal) => key.includes(signal));
}

function derivedCaseTypeFromProduct(product: string | null | undefined): string | null {
  const cleaned = cleanedDisplayValue(product);
  if (!cleaned) return null;
  const key = normalizedCaseTypeKey(cleaned);
  if (key.includes("implant")) return "Implant";
  if (key.includes("denture") || key.includes("avadent") || key.includes("acrylic setup") || key.includes("setup process")) return "Denture";
  if (key.includes("crown")) return "Crown";
  if (key.includes("bridge") || key.includes("fpd")) return "Bridge";
  if (key.includes("rpd") || key.includes("partial")) return "RPD";
  if (key.includes("retainer") || key.includes("vacuform") || key.includes("template")) return "Retainer";
  if (key.includes("night guard") || key.includes("nightguard") || key.includes("guard")) return "Night Guard";
  if (key.includes("flipper")) return "Flipper";
  if (key.includes("model")) return "Model";
  return null;
}

/** Match the iPhone's product-aware turnaround classification for report fallbacks. */
export function turnaroundCaseTypeForRecord(record: TurnaroundCaseRecord): string {
  if (hasDentureRpdComboSignal(record.product, record.caseType)) {
    return "Denture + RPD Combo";
  }

  const cleanedCaseType = cleanedDisplayValue(record.caseType);
  if (cleanedCaseType) {
    const key = normalizedCaseTypeKey(cleanedCaseType);
    if (!INVALID_CASE_TYPE_KEYS.has(key)) {
      return CANONICAL_CASE_TYPES[key] ?? cleanedCaseType;
    }
  }

  return derivedCaseTypeFromProduct(record.product) ?? caseTypeDisplayLabel(record.caseType);
}

export function sanitizeTurnaroundWorkdays(value: unknown, fallback = DEFAULT_CDL_TURNAROUND_WORKDAYS): number {
  const numeric = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(MIN_TURNAROUND_WORKDAYS, Math.min(MAX_TURNAROUND_WORKDAYS, Math.round(numeric)));
}

export function sanitizeCdlTurnaroundRuleSettings(value: unknown): CdlTurnaroundRuleSettings {
  const defaults: CdlTurnaroundRuleSettings = {
    defaultWorkdays: DEFAULT_CDL_TURNAROUND_WORKDAYS,
    caseTypeOverrides: {}
  };
  if (typeof value !== "object" || value === null) return defaults;
  const raw = value as Partial<CdlTurnaroundRuleSettings>;
  const caseTypeOverrides: Record<string, number> = {};
  for (const [rawKey, rawDays] of Object.entries(raw.caseTypeOverrides ?? {})) {
    caseTypeOverrides[normalizedCaseTypeKey(rawKey)] = sanitizeTurnaroundWorkdays(rawDays, defaults.defaultWorkdays);
  }
  return {
    defaultWorkdays: sanitizeTurnaroundWorkdays(raw.defaultWorkdays, defaults.defaultWorkdays),
    caseTypeOverrides
  };
}

export function configuredWorkdaysForCaseType(
  caseType: string | null | undefined,
  settings: CdlTurnaroundRuleSettings
): number {
  const comparisonKey = turnaroundOverrideComparisonKey(caseType);
  const override = Object.entries(settings.caseTypeOverrides)
    .find(([key]) => turnaroundOverrideComparisonKey(key) === comparisonKey);
  return override?.[1] ?? settings.defaultWorkdays;
}

function normalizedStatus(item: CDLCaseSyncEnvelope): string {
  return item.record.status.trim().toLowerCase();
}

export function isOpenCdlCase(item: CDLCaseSyncEnvelope): boolean {
  return normalizedStatus(item) !== "completed" && item.sync.deletedAt === null;
}

export function isAtCdlCase(item: CDLCaseSyncEnvelope): boolean {
  const status = normalizedStatus(item);
  return status === "at-cdl" || status === "partial-return";
}

function returnedAtIso(record: CDLCaseRecord): string | null {
  return record.receivedFromCdlAt ?? record.completedAt;
}

/** Observed sent-to-returned turnaround in clinic-local business days, or null. */
export function observedTurnaroundWorkdays(
  record: Pick<CDLCaseRecord, "sentToCdlAt" | "receivedFromCdlAt" | "completedAt">,
  timeZone: string = DEFAULT_CLINIC_TIME_ZONE
): number | null {
  const sentKey = clinicDayKeyFromIso(record.sentToCdlAt, timeZone);
  const returnedKey = clinicDayKeyFromIso(returnedAtIso(record as CDLCaseRecord), timeZone);
  if (!sentKey || !returnedKey || returnedKey < sentKey) return null;
  return elapsedBusinessDays(sentKey, returnedKey);
}

/**
 * Build a single-pass evaluation context: per case type, the effective
 * overdue threshold is the configured rule lengthened to the ceiling of the
 * observed completed-case average when history runs longer.
 */
export function buildTurnaroundContext(
  rows: CDLCaseSyncEnvelope[],
  settings: unknown = undefined,
  timeZone: string = DEFAULT_CLINIC_TIME_ZONE
): TurnaroundEvaluationContext {
  const sanitized = sanitizeCdlTurnaroundRuleSettings(settings);
  const sums = new Map<string, { total: number; count: number }>();
  const keysSeen = new Set<string>(Object.keys(sanitized.caseTypeOverrides));
  const overridesByComparisonKey = new Map(
    Object.entries(sanitized.caseTypeOverrides).map(([key, workdays]) => [turnaroundOverrideComparisonKey(key), workdays])
  );

  for (const item of rows) {
    if (item.sync.deletedAt !== null) continue;
    const key = normalizedCaseTypeKey(turnaroundCaseTypeForRecord(item.record));
    keysSeen.add(key);
    if (item.record.receivedFromCdlAt === null && item.record.completedAt === null) continue;
    const turnaround = observedTurnaroundWorkdays(item.record, timeZone);
    if (turnaround === null) continue;
    const aggregate = sums.get(key) ?? { total: 0, count: 0 };
    aggregate.total += turnaround;
    aggregate.count += 1;
    sums.set(key, aggregate);
  }

  const effectiveWorkdaysByCaseType: Record<string, number> = {};
  const averageWorkdaysByCaseType: Record<string, number> = {};
  const completedSamplesByCaseType: Record<string, number> = {};
  for (const key of keysSeen) {
    const configured = overridesByComparisonKey.get(turnaroundOverrideComparisonKey(key)) ?? sanitized.defaultWorkdays;
    const aggregate = sums.get(key);
    if (aggregate && aggregate.count > 0) {
      const average = aggregate.total / aggregate.count;
      averageWorkdaysByCaseType[key] = average;
      completedSamplesByCaseType[key] = aggregate.count;
      effectiveWorkdaysByCaseType[key] = Math.max(configured, Math.ceil(average));
    } else {
      effectiveWorkdaysByCaseType[key] = configured;
    }
  }

  return {
    timeZone,
    settings: sanitized,
    effectiveWorkdaysByCaseType,
    averageWorkdaysByCaseType,
    completedSamplesByCaseType
  };
}

export function effectiveWorkdaysForCaseType(
  caseType: string | null | undefined,
  context: TurnaroundEvaluationContext
): number {
  const key = normalizedCaseTypeKey(caseType);
  if (Object.hasOwn(context.effectiveWorkdaysByCaseType, key)) return context.effectiveWorkdaysByCaseType[key];
  return configuredWorkdaysForCaseType(caseType, context.settings);
}

function isAwaitingCdlReturn(
  item: CDLCaseSyncEnvelope,
  asOfDayKey: string,
  context: TurnaroundEvaluationContext
): boolean {
  if (item.sync.deletedAt !== null) return false;
  const sentKey = clinicDayKeyFromIso(item.record.sentToCdlAt, context.timeZone);
  if (!sentKey || sentKey > asOfDayKey) return false;
  const receivedKey = clinicDayKeyFromIso(item.record.receivedFromCdlAt, context.timeZone);
  if (receivedKey && receivedKey <= asOfDayKey) return false;

  const status = normalizedStatus(item);
  if (status === "completed") return false;
  if (status.replace(/[^a-z]/g, "") === "atcdl") return true;
  return item.record.direction.trim().toLowerCase() === "outgoing";
}

function elapsedSinceSent(item: CDLCaseSyncEnvelope, asOfDayKey: string, context: TurnaroundEvaluationContext): number | null {
  if (!isAwaitingCdlReturn(item, asOfDayKey, context)) return null;
  const sentKey = clinicDayKeyFromIso(item.record.sentToCdlAt, context.timeZone);
  if (!sentKey) return null;
  return elapsedBusinessDays(sentKey, asOfDayKey);
}

/** Overdue when elapsed clinic-local business days exceed the effective rule. */
export function isOverdueAtCdl(
  item: CDLCaseSyncEnvelope,
  asOfDayKey: string,
  context: TurnaroundEvaluationContext
): boolean {
  const elapsed = elapsedSinceSent(item, asOfDayKey, context);
  if (elapsed === null) return false;
  return elapsed > effectiveWorkdaysForCaseType(turnaroundCaseTypeForRecord(item.record), context);
}

/** Workdays past the effective rule, or null when not late / not awaiting return. */
export function lateBusinessDays(
  item: CDLCaseSyncEnvelope,
  asOfDayKey: string,
  context: TurnaroundEvaluationContext
): number | null {
  const elapsed = elapsedSinceSent(item, asOfDayKey, context);
  if (elapsed === null) return null;
  const late = elapsed - effectiveWorkdaysForCaseType(turnaroundCaseTypeForRecord(item.record), context);
  return late > 0 ? late : null;
}
