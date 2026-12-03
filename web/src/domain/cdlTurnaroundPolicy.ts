import type { CDLCaseRecord, CDLCaseSyncEnvelope } from "../types";
import { addBusinessDays, elapsedBusinessDays } from "./businessDays";
import { clinicDayKey, parseDate, startOfClinicDay } from "./clinicTime";

export const DEFAULT_CDL_TURNAROUND_WORKDAYS = 11;
export const MAX_CDL_TURNAROUND_WORKDAYS = 90;
export const CDL_TURNAROUND_SETTINGS_STORAGE_KEY = "clinic-case-manager-cdl-turnaround-settings-v1";

export interface CdlTurnaroundRuleSettings {
  defaultWorkdays: number;
  caseTypeOverrides: Record<string, number>;
  caseTypeLabels: Record<string, string>;
  compareClinicOverrideKeys?: true;
}

export interface CaseTypeTurnaroundStats {
  caseType: string;
  caseTypeKey: string;
  completedCases: number;
  averageWorkdays: number | null;
  configuredWorkdays: number;
  effectiveWorkdays: number;
  hasOverride: boolean;
}

export interface RequestedReturnFeasibility {
  feasible: boolean;
  caseType: string;
  caseTypeKey: string;
  requestedReturnDate: Date;
  earliestFeasibleDate: Date;
  startDate: Date;
  configuredWorkdays: number;
  effectiveWorkdays: number;
  averageWorkdays: number | null;
  completedCases: number;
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

export function defaultCdlTurnaroundRuleSettings(): CdlTurnaroundRuleSettings {
  return {
    defaultWorkdays: DEFAULT_CDL_TURNAROUND_WORKDAYS,
    caseTypeOverrides: {},
    caseTypeLabels: {}
  };
}

export function normalizedCaseTypeKey(value: string | null | undefined): string {
  const cleaned = (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "unspecified";
}

export function caseTypeDisplayLabel(value: string | null | undefined): string {
  const cleaned = (value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Unspecified";
}

export function sanitizeTurnaroundWorkdays(value: unknown, fallback = DEFAULT_CDL_TURNAROUND_WORKDAYS): number {
  const numeric = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(1, Math.min(MAX_CDL_TURNAROUND_WORKDAYS, Math.round(numeric)));
}

export function sanitizeCdlTurnaroundRuleSettings(value: unknown): CdlTurnaroundRuleSettings {
  const defaults = defaultCdlTurnaroundRuleSettings();
  if (typeof value !== "object" || value === null) return defaults;
  const raw = value as Partial<CdlTurnaroundRuleSettings>;
  const caseTypeOverrides: Record<string, number> = {};
  const caseTypeLabels: Record<string, string> = {};
  for (const [rawKey, rawDays] of Object.entries(raw.caseTypeOverrides ?? {})) {
    const key = normalizedCaseTypeKey(rawKey);
    caseTypeOverrides[key] = sanitizeTurnaroundWorkdays(rawDays, defaults.defaultWorkdays);
  }
  for (const [rawKey, rawLabel] of Object.entries(raw.caseTypeLabels ?? {})) {
    const key = normalizedCaseTypeKey(rawKey);
    const label = caseTypeDisplayLabel(String(rawLabel ?? ""));
    if (label !== "Unspecified") {
      caseTypeLabels[key] = label;
    }
  }
  return {
    defaultWorkdays: sanitizeTurnaroundWorkdays(raw.defaultWorkdays, defaults.defaultWorkdays),
    caseTypeOverrides,
    caseTypeLabels,
    ...(raw.compareClinicOverrideKeys === true && { compareClinicOverrideKeys: true })
  };
}

export function loadCdlTurnaroundRuleSettings(storage: Storage | null = browserStorage()): CdlTurnaroundRuleSettings {
  if (!storage) return defaultCdlTurnaroundRuleSettings();
  try {
    const raw = storage.getItem(CDL_TURNAROUND_SETTINGS_STORAGE_KEY);
    return raw ? sanitizeCdlTurnaroundRuleSettings(JSON.parse(raw)) : defaultCdlTurnaroundRuleSettings();
  } catch {
    return defaultCdlTurnaroundRuleSettings();
  }
}

export function saveCdlTurnaroundRuleSettings(settings: CdlTurnaroundRuleSettings, storage: Storage | null = browserStorage()): void {
  if (!storage) return;
  storage.setItem(CDL_TURNAROUND_SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeCdlTurnaroundRuleSettings(settings)));
}

function configuredOverride(key: string, settings: CdlTurnaroundRuleSettings): number | undefined {
  if (!settings.compareClinicOverrideKeys) return settings.caseTypeOverrides[key];
  const comparisonKey = key.replaceAll(" ", "");
  return Object.entries(settings.caseTypeOverrides).find(([override]) => override.replaceAll(" ", "") === comparisonKey)?.[1];
}

export function turnaroundWorkdaysForCaseType(
  caseType: string | null | undefined,
  settings: CdlTurnaroundRuleSettings = defaultCdlTurnaroundRuleSettings()
): number {
  const sanitized = sanitizeCdlTurnaroundRuleSettings(settings);
  const key = normalizedCaseTypeKey(caseType);
  return configuredOverride(key, sanitized) ?? sanitized.defaultWorkdays;
}

export function observedTurnaroundForCase(item: CDLCaseSyncEnvelope): number | null {
  const sent = parseDate(item.record.sentToCdlAt);
  const returned = parseDate(item.record.receivedFromCdlAt ?? item.record.completedAt);
  if (!sent || !returned || returned.getTime() < sent.getTime()) return null;
  return elapsedBusinessDays(clinicDayKey(sent), clinicDayKey(returned));
}

export function averageTurnaroundForCaseType(
  caseType: string | null | undefined,
  cases: CDLCaseSyncEnvelope[]
): { averageWorkdays: number | null; completedCases: number } {
  const key = normalizedCaseTypeKey(caseType);
  const values = cases
    .filter((item) => normalizedCaseTypeKey(turnaroundCaseTypeForRecord(item.record)) === key && item.sync.deletedAt === null)
    .map(observedTurnaroundForCase)
    .filter((value): value is number => value !== null);
  if (!values.length) {
    return { averageWorkdays: null, completedCases: 0 };
  }
  return {
    averageWorkdays: values.reduce((sum, value) => sum + value, 0) / values.length,
    completedCases: values.length
  };
}

export interface TurnaroundEvaluationContext {
  sanitizedSettings: CdlTurnaroundRuleSettings;
  effectiveWorkdaysByCaseTypeKey: ReadonlyMap<string, number>;
}

export function buildTurnaroundEvaluationContext(
  cases: CDLCaseSyncEnvelope[],
  settings: CdlTurnaroundRuleSettings = defaultCdlTurnaroundRuleSettings()
): TurnaroundEvaluationContext {
  const sanitizedSettings = sanitizeCdlTurnaroundRuleSettings(settings);
  const sumsByKey = new Map<string, { sum: number; count: number }>();

  for (const item of cases) {
    if (item.sync.deletedAt !== null) continue;
    const observed = observedTurnaroundForCase(item);
    if (observed === null) continue;
    const key = normalizedCaseTypeKey(turnaroundCaseTypeForRecord(item.record));
    const bucket = sumsByKey.get(key);
    if (bucket) {
      bucket.sum += observed;
      bucket.count += 1;
    } else {
      sumsByKey.set(key, { sum: observed, count: 1 });
    }
  }

  const effectiveWorkdaysByCaseTypeKey = new Map<string, number>();
  for (const [key, bucket] of sumsByKey) {
    const configured = configuredOverride(key, sanitizedSettings) ?? sanitizedSettings.defaultWorkdays;
    const averageCeiling = Math.ceil(bucket.sum / bucket.count);
    effectiveWorkdaysByCaseTypeKey.set(key, Math.max(configured, averageCeiling));
  }

  return { sanitizedSettings, effectiveWorkdaysByCaseTypeKey };
}

export function effectiveTurnaroundWorkdaysWithContext(
  record: TurnaroundCaseRecord,
  context: TurnaroundEvaluationContext
): number {
  const key = normalizedCaseTypeKey(turnaroundCaseTypeForRecord(record));
  const cached = context.effectiveWorkdaysByCaseTypeKey.get(key);
  if (cached !== undefined) return cached;
  return configuredOverride(key, context.sanitizedSettings) ?? context.sanitizedSettings.defaultWorkdays;
}

export function effectiveTurnaroundWorkdaysForCase(
  record: TurnaroundCaseRecord,
  settings: CdlTurnaroundRuleSettings,
  cases: CDLCaseSyncEnvelope[]
): { configuredWorkdays: number; effectiveWorkdays: number; averageWorkdays: number | null; completedCases: number } {
  const turnaroundCaseType = turnaroundCaseTypeForRecord(record);
  const configuredWorkdays = turnaroundWorkdaysForCaseType(turnaroundCaseType, settings);
  const average = averageTurnaroundForCaseType(turnaroundCaseType, cases);
  const averageCeiling = average.averageWorkdays === null ? configuredWorkdays : Math.ceil(average.averageWorkdays);
  return {
    configuredWorkdays,
    effectiveWorkdays: Math.max(configuredWorkdays, averageCeiling),
    averageWorkdays: average.averageWorkdays,
    completedCases: average.completedCases
  };
}

export function earliestFeasibleReturnDate(
  record: Pick<CDLCaseRecord, "caseDate" | "sentToCdlAt" | "caseType"> & Partial<Pick<CDLCaseRecord, "product">>,
  settings: CdlTurnaroundRuleSettings,
  cases: CDLCaseSyncEnvelope[]
): Date | null {
  const startDay = clinicDayKey(record.sentToCdlAt ?? record.caseDate);
  if (!startDay) return null;
  const timing = effectiveTurnaroundWorkdaysForCase(record, settings, cases);
  return startOfClinicDay(addBusinessDays(startDay, timing.effectiveWorkdays));
}

export function requestedReturnFeasibility(
  record: Pick<CDLCaseRecord, "caseDate" | "sentToCdlAt" | "requestedReturnDate" | "caseType"> & Partial<Pick<CDLCaseRecord, "product">>,
  settings: CdlTurnaroundRuleSettings,
  cases: CDLCaseSyncEnvelope[]
): RequestedReturnFeasibility | null {
  const requestedReturnDate = parseDate(record.requestedReturnDate);
  const startDate = parseDate(record.sentToCdlAt ?? record.caseDate);
  if (!requestedReturnDate || !startDate) return null;
  const timing = effectiveTurnaroundWorkdaysForCase(record, settings, cases);
  const earliestFeasibleDay = addBusinessDays(clinicDayKey(startDate), timing.effectiveWorkdays);
  const earliestFeasibleDate = startOfClinicDay(earliestFeasibleDay);
  return {
    feasible: clinicDayKey(requestedReturnDate) >= earliestFeasibleDay,
    caseType: turnaroundCaseTypeForRecord(record),
    caseTypeKey: normalizedCaseTypeKey(turnaroundCaseTypeForRecord(record)),
    requestedReturnDate,
    earliestFeasibleDate,
    startDate,
    ...timing
  };
}

export function caseTypeTurnaroundStats(
  cases: CDLCaseSyncEnvelope[],
  settings: CdlTurnaroundRuleSettings
): CaseTypeTurnaroundStats[] {
  const sanitized = sanitizeCdlTurnaroundRuleSettings(settings);
  const labels = new Map<string, string>();
  for (const item of cases) {
    const turnaroundCaseType = turnaroundCaseTypeForRecord(item.record);
    const key = normalizedCaseTypeKey(turnaroundCaseType);
    labels.set(key, turnaroundCaseType);
  }
  for (const [key, label] of Object.entries(sanitized.caseTypeLabels)) {
    labels.set(key, label);
  }
  for (const key of Object.keys(sanitized.caseTypeOverrides)) {
    labels.set(key, labels.get(key) ?? titleFromKey(key));
  }
  if (!labels.size) {
    labels.set("unspecified", "Unspecified");
  }

  return [...labels.entries()]
    .map(([caseTypeKey, caseType]) => {
      const average = averageTurnaroundForCaseType(caseType, cases);
      const override = configuredOverride(caseTypeKey, sanitized);
      const configuredWorkdays = override ?? sanitized.defaultWorkdays;
      const averageCeiling = average.averageWorkdays === null ? configuredWorkdays : Math.ceil(average.averageWorkdays);
      return {
        caseType,
        caseTypeKey,
        completedCases: average.completedCases,
        averageWorkdays: average.averageWorkdays,
        configuredWorkdays,
        effectiveWorkdays: Math.max(configuredWorkdays, averageCeiling),
        hasOverride: override !== undefined
      };
    })
    .sort((a, b) => a.caseType.localeCompare(b.caseType));
}

function browserStorage(): Storage | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

function titleFromKey(key: string): string {
  if (key === "unspecified") return "Unspecified";
  return key.replace(/\b\w/g, (letter) => letter.toUpperCase());
}
