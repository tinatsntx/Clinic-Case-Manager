import type { CDLCaseRecord, CDLCaseSyncEnvelope } from "../types";
import { addBusinessDays, elapsedBusinessDays, parseDate, startOfLocalDay } from "./businessDays";

export const DEFAULT_CDL_TURNAROUND_WORKDAYS = 11;
export const CDL_TURNAROUND_SETTINGS_STORAGE_KEY = "clinic-case-manager-cdl-turnaround-settings-v1";

export interface CdlTurnaroundRuleSettings {
  defaultWorkdays: number;
  caseTypeOverrides: Record<string, number>;
  caseTypeLabels: Record<string, string>;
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
  return Math.max(1, Math.min(60, Math.round(numeric)));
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
    caseTypeLabels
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

export function turnaroundWorkdaysForCaseType(
  caseType: string | null | undefined,
  settings: CdlTurnaroundRuleSettings = defaultCdlTurnaroundRuleSettings()
): number {
  const sanitized = sanitizeCdlTurnaroundRuleSettings(settings);
  const key = normalizedCaseTypeKey(caseType);
  return sanitized.caseTypeOverrides[key] ?? sanitized.defaultWorkdays;
}

export function observedTurnaroundForCase(item: CDLCaseSyncEnvelope): number | null {
  const sent = parseDate(item.record.sentToCdlAt);
  const returned = parseDate(item.record.receivedFromCdlAt ?? item.record.completedAt);
  if (!sent || !returned || returned.getTime() < sent.getTime()) return null;
  return elapsedBusinessDays(sent, returned);
}

export function averageTurnaroundForCaseType(
  caseType: string | null | undefined,
  cases: CDLCaseSyncEnvelope[]
): { averageWorkdays: number | null; completedCases: number } {
  const key = normalizedCaseTypeKey(caseType);
  const values = cases
    .filter((item) => normalizedCaseTypeKey(item.record.caseType) === key && item.sync.deletedAt === null)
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

export function effectiveTurnaroundWorkdaysForCase(
  record: Pick<CDLCaseRecord, "caseType">,
  settings: CdlTurnaroundRuleSettings,
  cases: CDLCaseSyncEnvelope[]
): { configuredWorkdays: number; effectiveWorkdays: number; averageWorkdays: number | null; completedCases: number } {
  const configuredWorkdays = turnaroundWorkdaysForCaseType(record.caseType, settings);
  const average = averageTurnaroundForCaseType(record.caseType, cases);
  const averageCeiling = average.averageWorkdays === null ? configuredWorkdays : Math.ceil(average.averageWorkdays);
  return {
    configuredWorkdays,
    effectiveWorkdays: Math.max(configuredWorkdays, averageCeiling),
    averageWorkdays: average.averageWorkdays,
    completedCases: average.completedCases
  };
}

export function earliestFeasibleReturnDate(
  record: Pick<CDLCaseRecord, "caseDate" | "sentToCdlAt" | "caseType">,
  settings: CdlTurnaroundRuleSettings,
  cases: CDLCaseSyncEnvelope[]
): Date | null {
  const start = parseDate(record.sentToCdlAt ?? record.caseDate);
  if (!start) return null;
  const timing = effectiveTurnaroundWorkdaysForCase(record, settings, cases);
  return addBusinessDays(start, timing.effectiveWorkdays);
}

export function requestedReturnFeasibility(
  record: Pick<CDLCaseRecord, "caseDate" | "sentToCdlAt" | "requestedReturnDate" | "caseType">,
  settings: CdlTurnaroundRuleSettings,
  cases: CDLCaseSyncEnvelope[]
): RequestedReturnFeasibility | null {
  const requestedReturnDate = parseDate(record.requestedReturnDate);
  const startDate = parseDate(record.sentToCdlAt ?? record.caseDate);
  if (!requestedReturnDate || !startDate) return null;
  const timing = effectiveTurnaroundWorkdaysForCase(record, settings, cases);
  const earliestFeasibleDate = addBusinessDays(startDate, timing.effectiveWorkdays);
  return {
    feasible: startOfLocalDay(requestedReturnDate).getTime() >= startOfLocalDay(earliestFeasibleDate).getTime(),
    caseType: caseTypeDisplayLabel(record.caseType),
    caseTypeKey: normalizedCaseTypeKey(record.caseType),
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
    const key = normalizedCaseTypeKey(item.record.caseType);
    labels.set(key, caseTypeDisplayLabel(item.record.caseType));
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
      const configuredWorkdays = sanitized.caseTypeOverrides[caseTypeKey] ?? sanitized.defaultWorkdays;
      const averageCeiling = average.averageWorkdays === null ? configuredWorkdays : Math.ceil(average.averageWorkdays);
      return {
        caseType,
        caseTypeKey,
        completedCases: average.completedCases,
        averageWorkdays: average.averageWorkdays,
        configuredWorkdays,
        effectiveWorkdays: Math.max(configuredWorkdays, averageCeiling),
        hasOverride: sanitized.caseTypeOverrides[caseTypeKey] !== undefined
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
