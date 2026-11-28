import { z } from "zod";
import { DEFAULT_CDL_TURNAROUND_WORKDAYS } from "../reporting/cdlTurnaround";

export const clinicSettingsSectionSchema = z.enum(["turnaround_rules", "labs", "pan_colors"]);

// Zod record parsing skips __proto__, so check it before parsing strict maps.
const withoutPrototypeKey = z.unknown().refine(
  (value) => typeof value !== "object" || value === null || !Object.hasOwn(value, "__proto__"),
  "Invalid settings key."
);

const workdays = z.number().int().min(1).max(90);
const caseType = z.enum([
  "bridge", "crown", "denture", "denture rpd combo", "flipper", "implant",
  "model", "night guard", "retainer", "rpd"
]);

const turnaroundRules = z.object({
  defaultWorkdays: workdays,
  caseTypeOverrides: withoutPrototypeKey.pipe(z.partialRecord(caseType, workdays))
}).strict();

const labName = z.string()
  .refine((name) => !/[\x00-\x1f\x7f-\x9f]/u.test(name), "Lab names cannot contain control characters.")
  .pipe(z.string().trim().min(1).max(120));
const labs = z.array(labName).max(100);

// Match the built-in raw values in the iPhone's LabCasePanColorFamily.
const panColor = z.enum(["Metal", "Red", "Orange", "Yellow", "Green", "Blue", "Purple", "Pink", "Black", "White"]);
const panColors = withoutPrototypeKey.pipe(z.record(z.guid(), panColor)).transform((colors, context) => {
  const normalized = Object.entries(colors).map(([id, color]) => [id.toLowerCase(), color] as const);
  if (new Set(normalized.map(([id]) => id)).size !== normalized.length) {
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
