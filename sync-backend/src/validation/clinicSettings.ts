import { z } from "zod";
import { DEFAULT_CDL_TURNAROUND_WORKDAYS, MAX_TURNAROUND_WORKDAYS, normalizedCaseTypeKey, turnaroundOverrideComparisonKey } from "../reporting/cdlTurnaround";

export const clinicSettingsSectionSchema = z.enum(["turnaround_rules", "labs", "pan_colors"]);

// Zod record parsing skips __proto__, so check it before parsing strict maps.
const withoutPrototypeKey = z.unknown().refine(
  (value) => typeof value !== "object" || value === null || !Object.hasOwn(value, "__proto__"),
  "Invalid settings key."
);

const workdays = z.number().int().min(1).max(MAX_TURNAROUND_WORKDAYS);
const caseTypeOverrides = withoutPrototypeKey
  .pipe(z.record(z.string(), workdays))
  .refine((overrides) => Object.keys(overrides).length <= 200, "At most 200 case type overrides are allowed.")
  .transform((overrides, context) => {
    const normalized = new Map<string, number>();
    const comparisonKeys = new Set<string>();
    for (const [rawKey, days] of Object.entries(overrides)) {
      const key = normalizedCaseTypeKey(rawKey);
      const explicitKey = rawKey.trim().toLowerCase();
      if (key === "unspecified" && explicitKey !== "" && explicitKey !== "unspecified") {
        context.issues.push({ code: "custom", input: overrides, message: "Only an empty or explicit unspecified key may normalize to unspecified." });
        return z.NEVER;
      }
      if (key.length > 80) {
        context.issues.push({ code: "custom", input: overrides, message: "Normalized case type exceeds 80 characters." });
        return z.NEVER;
      }
      const comparisonKey = turnaroundOverrideComparisonKey(key);
      if (comparisonKeys.has(comparisonKey)) {
        context.issues.push({ code: "custom", input: overrides, message: "Duplicate normalized case type." });
        return z.NEVER;
      }
      comparisonKeys.add(comparisonKey);
      normalized.set(key, days);
    }
    return Object.fromEntries(normalized);
  });

const turnaroundRules = z.object({
  defaultWorkdays: workdays,
  caseTypeOverrides
}).strict();

const labName = z.string()
  .refine((name) => !/[\x00-\x1f\x7f-\x9f]/u.test(name), "Lab names cannot contain control characters.")
  .pipe(z.string().trim().min(1).max(120));
const labs = z.array(labName).max(100)
  .refine((names) => new Set(names.map((name) => name.toLowerCase())).size === names.length, "Duplicate lab name.");

const panColor = z.string()
  .refine((name) => !/\p{Cc}/u.test(name), "Pan color names cannot contain control characters.")
  .pipe(z.string().trim().min(1).max(40));

const panColors = withoutPrototypeKey
  .pipe(z.record(z.guid(), panColor))
  .refine((colors) => Object.keys(colors).length <= 500, "At most 500 pan color assignments are allowed.")
  .transform((colors, context) => {
    const entries = Object.entries(colors);
    const normalized = new Map(entries.map(([id, color]) => [id.toLowerCase(), color]));
    if (normalized.size !== entries.length) {
      context.issues.push({ code: "custom", input: colors, message: "Duplicate doctor contact ID." });
      return z.NEVER;
    }
    return Object.fromEntries(normalized);
  });

export const clinicSettingsSchema = z.discriminatedUnion("section", [
  z.object({ section: z.literal("turnaround_rules"), value: turnaroundRules }).strict(),
  z.object({ section: z.literal("labs"), value: labs }).strict(),
  z.object({ section: z.literal("pan_colors"), value: panColors }).strict()
]);

export type ClinicSettingsSection = z.infer<typeof clinicSettingsSectionSchema>;
export type ClinicSettingsValue = z.infer<typeof clinicSettingsSchema>;

export function defaultClinicSettings(section: ClinicSettingsSection): ClinicSettingsValue {
  switch (section) {
    case "turnaround_rules":
      return { section, value: { defaultWorkdays: DEFAULT_CDL_TURNAROUND_WORKDAYS, caseTypeOverrides: {} } };
    case "labs":
      return { section, value: [] };
    case "pan_colors":
      return { section, value: {} };
  }
}
