import { describe, expect, it, vi } from "vitest";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { PostgresCaseStore } from "../src/db/postgres";
import { clinicSettingsSchema, type ClinicSettingsValue } from "../src/validation/clinicSettings";

const actor = { id: "synthetic-admin", role: "admin" } as const;
const contactId = "aa2f99bf-c075-4380-a471-e29827a00912";
const labs = { section: "labs", value: ["Fictional Lab"] } satisfies ClinicSettingsValue;
const rules = { section: "turnaround_rules", value: { defaultWorkdays: 90, caseTypeOverrides: { crown: 1 } } };
const palette = ["Metal", "Red", "Orange", "Yellow", "Green", "Blue", "Purple", "Pink", "Black", "White"];

describe("clinic settings validation", () => {
  it("accepts 1 and 90 workdays and trims bounded lab names", () => {
    expect(clinicSettingsSchema.parse(rules)).toEqual(rules);
    expect(clinicSettingsSchema.parse({ ...labs, value: ["  Fictional Lab  "] })).toEqual(labs);
    const distinctLabs = Array.from({ length: 100 }, (_, index) => String(index).padStart(120, "x"));
    expect(clinicSettingsSchema.parse({ ...labs, value: distinctLabs }).value).toEqual(distinctLabs);
  });

  it("normalizes arbitrary case types and accepts the entry and key length limits", () => {
    const longestKey = "x".repeat(80);
    const overrides = Object.fromEntries(Array.from({ length: 197 }, (_, index) => [`fixture ${index}`, 12]));
    const value = {
      defaultWorkdays: 90,
      caseTypeOverrides: { ...overrides, "  Hybrid / Bar--2!!  ": 7, Unspecified: 8, [longestKey]: 9 }
    };
    expect(clinicSettingsSchema.parse({ section: "turnaround_rules", value })).toEqual({
      section: "turnaround_rules",
      value: { ...value, caseTypeOverrides: { ...overrides, "hybrid bar 2": 7, unspecified: 8, [longestKey]: 9 } }
    });
    expect(clinicSettingsSchema.safeParse({
      section: "turnaround_rules",
      value: { ...value, caseTypeOverrides: { ...value.caseTypeOverrides, extra: 10 } }
    }).success).toBe(false);
  });

  it("trims free-text pan colors and allows no more than 500 contacts", () => {
    const colors = Object.fromEntries(Array.from({ length: 501 }, (_, index) => [
      `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, "  Blue / Silver  "
    ]));
    expect(clinicSettingsSchema.safeParse({ section: "pan_colors", value: colors }).success).toBe(false);
    delete colors["00000000-0000-4000-8000-000000000500"];
    expect(clinicSettingsSchema.parse({ section: "pan_colors", value: colors }).value).toEqual(
      Object.fromEntries(Object.keys(colors).map((id) => [id, "Blue / Silver"]))
    );
    const longestName = "x".repeat(40);
    expect(clinicSettingsSchema.parse({ section: "pan_colors", value: { [contactId]: ` ${longestName} ` } }).value)
      .toEqual({ [contactId]: longestName });
  });

  it.each([
    { "Night Guard": 5, nightguard: 6 },
    { "Custom--Type": 10, "custom type": 11 },
    { "": 5, Unspecified: 6 }
  ])("rejects overrides that share a comparison key (%#)", (caseTypeOverrides) => {
    const result = clinicSettingsSchema.safeParse({
      ...rules, value: { ...rules.value, caseTypeOverrides }
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ message: "Duplicate normalized case type." })
    ]);
  });

  it.each(["夜間用", "---", "unspecified!"])("rejects an implicit unspecified override from %j", (key) => {
    const result = clinicSettingsSchema.safeParse({
      ...rules, value: { ...rules.value, caseTypeOverrides: { [key]: 5 } }
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ message: "Only an empty or explicit unspecified key may normalize to unspecified." })
    ]);
  });

  it.each(["", "   ", " Unspecified "])("normalizes a valid unspecified override from %j", (key) => {
    expect(clinicSettingsSchema.parse({
      ...rules, value: { ...rules.value, caseTypeOverrides: { [key]: 5 } }
    }).value).toEqual({ ...rules.value, caseTypeOverrides: { unspecified: 5 } });
  });

  it("normalizes doctor contact IDs to lowercase", () => {
    expect(clinicSettingsSchema.parse({ section: "pan_colors", value: { [contactId.toUpperCase()]: "Blue" } }))
      .toEqual({ section: "pan_colors", value: { [contactId]: "Blue" } });
  });

  it.each(palette)("accepts the iPhone %s family for a doctor contact ID", (color) => {
    expect(clinicSettingsSchema.safeParse({ section: "pan_colors", value: { [contactId]: color } }).success).toBe(true);
  });

  it.each([
    { ...labs, memo: "fictional memo" },
    { ...labs, value: Array.from({ length: 101 }, (_, index) => `Fictional Lab ${index}`) },
    { ...labs, value: ["Fictional Lab", " fictional LAB "] },
    { ...labs, value: ["x".repeat(121)] },
    { ...labs, value: ["   "] },
    { ...labs, value: ["Fictional\nLab"] },
    { ...labs, value: [{ name: "Fictional Lab" }] },
    { ...rules, value: { ...rules.value, defaultWorkdays: 0 } },
    { ...rules, value: { ...rules.value, defaultWorkdays: 91 } },
    { ...rules, value: { ...rules.value, defaultWorkdays: "90" } },
    { ...rules, value: { ...rules.value, defaultWorkdays: 1.5 } },
    { ...rules, value: { ...rules.value, caseTypeOverrides: { crown: 91 } } },
    { ...rules, value: { ...rules.value, caseTypeOverrides: { ["x".repeat(81)]: 10 } } },
    { ...rules, value: { ...rules.value, caseTypeOverrides: JSON.parse('{"__proto__":10}') } },
    { ...rules, value: { ...rules.value, labOverrides: { "Fictional Lab": 10 } } },
    { section: "pan_colors", value: { "Fictional Doctor": "Blue" } },
    { section: "pan_colors", value: { [contactId]: "Blue", [contactId.toUpperCase()]: "Red" } },
    { section: "pan_colors", value: { [contactId]: "  " } },
    { section: "pan_colors", value: { [contactId]: "x".repeat(41) } },
    { section: "pan_colors", value: { [contactId]: "Blue\n" } },
    { section: "pan_colors", value: { [contactId]: "Blue\u0085Green" } },
    { section: "pan_colors", value: JSON.parse('{"__proto__":"Blue"}') },
    { section: "diagnostics", value: {} }
  ])("rejects out-of-contract values %#", (settings) => {
    expect(clinicSettingsSchema.safeParse(settings).success).toBe(false);
  });
});

describe("memory clinic settings store", () => {
  it("fills defaults for missing sections and isolates mutable values", async () => {
    const store = new MemoryCaseStore();
    const defaults = await store.getClinicSettings();
    expect(defaults).toEqual([
      { section: "turnaround_rules", value: { defaultWorkdays: 11, caseTypeOverrides: {} }, version: 0, updatedAt: null, updatedBy: null },
      { section: "labs", value: [], version: 0, updatedAt: null, updatedBy: null },
      { section: "pan_colors", value: {}, version: 0, updatedAt: null, updatedBy: null }
    ]);

    const input = { ...labs, value: [...labs.value] };
    const saved = await store.saveClinicSettings(input, 0, actor);
    input.value.push("Other Fictional Lab");
    if (saved?.section === "labs") saved.value.push("Third Fictional Lab");

    const stored = await store.getClinicSettings("labs");
    expect(stored).toMatchObject({ ...labs, version: 1, updatedBy: actor.id });
    expect(await store.getClinicSettings()).toEqual([defaults[0], stored, defaults[2]]);
  });

  it("applies one save per version and audits only successful saves", async () => {
    const store = new MemoryCaseStore();
    expect(await store.saveClinicSettings(labs, 1, actor)).toBeNull();
    expect(await store.listAuditEvents()).toEqual([]);
    const results = await Promise.all([
      store.saveClinicSettings(labs, 0, actor),
      store.saveClinicSettings({ ...labs, value: ["Other Fictional Lab"] }, 0, actor)
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await store.saveClinicSettings(labs, 0, actor)).toBeNull();
    expect(await store.saveClinicSettings({ ...labs, value: [] }, 1, actor)).toMatchObject({ version: 2 });

    const audit = await store.listAuditEvents(undefined, { action: "clinic_settings_update" });
    expect(audit).toHaveLength(2);
    expect(audit.map((event) => event.recordId)).toEqual([audit[0].recordId, audit[0].recordId]);
    for (const event of audit) {
      expect(event).toMatchObject({ actorId: actor.id, role: actor.role, sourceClient: "web", changedFields: ["value"] });
      expect(JSON.stringify(event)).not.toContain("Fictional Lab");
    }
  });
});

describe("PostgreSQL clinic settings store query contract", () => {
  const row = {
    section: "labs",
    value: labs.value,
    version: 1,
    updated_at: new Date("2026-11-28T00:00:00Z"),
    updated_by: actor.id
  };

  it("loads all sections or binds a single section by name", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [row] }).mockResolvedValueOnce({ rows: [] });
    const store = new PostgresCaseStore("unused", { query, end: vi.fn() });
    const sections = await store.getClinicSettings();
    expect(sections[1]).toEqual({ ...labs, version: 1, updatedAt: row.updated_at.toISOString(), updatedBy: actor.id });
    expect(await store.getClinicSettings("pan_colors")).toMatchObject({ section: "pan_colors", value: {}, version: 0 });
    expect(query).toHaveBeenNthCalledWith(1, "SELECT * FROM clinic_settings");
    expect(query).toHaveBeenNthCalledWith(2, "SELECT * FROM clinic_settings WHERE section = $1", ["pan_colors"]);
  });

  it("binds a JSON array and metadata and gets a stale result from a single statement", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const store = new PostgresCaseStore("unused", { query, end: vi.fn() });
    expect(await store.saveClinicSettings(labs, 1, actor)).toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
    const [[sql, values]] = query.mock.calls;
    expect(sql).toContain("WHERE section = $1 AND version = $3 AND $3 > 0");
    expect(sql).toContain("ON CONFLICT (section) DO NOTHING");
    expect(sql).toContain("FROM saved");
    expect(values).toEqual([
      "labs", JSON.stringify(labs.value), 1, expect.any(String), actor.id,
      expect.any(String), "admin", "clinic_settings_update", expect.any(String), "web", ["value"]
    ]);
  });
});
