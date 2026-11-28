import { MAX_CDL_TURNAROUND_WORKDAYS, type CdlTurnaroundRuleSettings } from "./cdlTurnaroundPolicy";

type ClinicTurnaroundRules = Pick<CdlTurnaroundRuleSettings, "defaultWorkdays" | "caseTypeOverrides">;

export type ClinicSettingInput =
  | { section: "turnaround_rules"; value: ClinicTurnaroundRules }
  | { section: "labs"; value: string[] }
  | { section: "pan_colors"; value: Record<string, string> };

export type ClinicSettingsSection = ClinicSettingInput["section"];
export type ClinicSetting = ClinicSettingInput & { version: number };

export interface ClinicSettings {
  turnaround_rules: ClinicSetting & { section: "turnaround_rules" };
  labs: ClinicSetting & { section: "labs" };
  pan_colors: ClinicSetting & { section: "pan_colors" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isClinicWorkdays(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_CDL_TURNAROUND_WORKDAYS;
}

export function parseClinicSetting(entry: unknown): ClinicSetting {
  if (isRecord(entry) && typeof entry.version === "number" && Number.isSafeInteger(entry.version) && entry.version >= 0) {
    const { section, value, version } = entry;
    if (section === "labs" && Array.isArray(value) && value.every((name) => typeof name === "string")) {
      return { section, value, version };
    }
    if (section === "pan_colors" && isRecord(value) && Object.values(value).every((name) => typeof name === "string")) {
      return { section, value: value as Record<string, string>, version };
    }
    if (section === "turnaround_rules" && isRecord(value) && isClinicWorkdays(value.defaultWorkdays) &&
      isRecord(value.caseTypeOverrides) && Object.values(value.caseTypeOverrides).every(isClinicWorkdays)) {
      return {
        section, version,
        value: { defaultWorkdays: value.defaultWorkdays, caseTypeOverrides: value.caseTypeOverrides as Record<string, number> }
      };
    }
  }
  throw new Error("Invalid clinic setting response.");
}

export function parseClinicSettings(body: unknown): ClinicSettings {
  const sections = isRecord(body) && Array.isArray(body.sections) ? body.sections.map(parseClinicSetting) : [];
  const turnaround_rules = sections.find((entry) => entry.section === "turnaround_rules");
  const labs = sections.find((entry) => entry.section === "labs");
  const pan_colors = sections.find((entry) => entry.section === "pan_colors");
  if (!turnaround_rules || !labs || !pan_colors) throw new Error("Incomplete clinic settings response.");
  return { turnaround_rules, labs, pan_colors };
}

function cacheKey(baseUrl: string): string {
  return "ccm.clinic-settings-v1:" + baseUrl.replace(/\/+$/u, "");
}

export function readClinicSettingsCache(baseUrl: string): ClinicSettings | null {
  try {
    const cached = window.localStorage.getItem(cacheKey(baseUrl));
    return cached ? parseClinicSettings(JSON.parse(cached)) : null;
  } catch {
    return null;
  }
}

export function cacheClinicSettings(baseUrl: string, settings: ClinicSettings | null): void {
  try {
    const key = cacheKey(baseUrl);
    if (settings) window.localStorage.setItem(key, JSON.stringify({ sections: Object.values(settings) }));
    else window.localStorage.removeItem(key);
  } catch {
    // The server response remains usable for this desk session.
  }
}

export function caseFormLabs(labs: string[]): string[] {
  return ["CDL", ...labs.filter((lab) => lab.toLowerCase() !== "cdl")];
}

export function clinicTurnaroundSettings(rules: ClinicTurnaroundRules): CdlTurnaroundRuleSettings {
  return { ...rules, caseTypeLabels: {}, compareClinicOverrideKeys: true };
}
