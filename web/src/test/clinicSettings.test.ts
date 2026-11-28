import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ApiClient } from "../api/client";
import { webConfig } from "../config";
import { readClinicSettingsCache, type ClinicSettings } from "../domain/clinicSettings";
import { useClinicSettings } from "../hooks/useClinicSettings";

afterEach(() => localStorage.clear());

it("keeps the latest versions in the offline cache after independent admin saves and a stale refresh", async () => {
  const baseline: ClinicSettings = {
    turnaround_rules: { section: "turnaround_rules", version: 1, value: { defaultWorkdays: 10, caseTypeOverrides: {} } },
    labs: { section: "labs", version: 1, value: ["Fictional Lab"] },
    pan_colors: { section: "pan_colors", version: 1, value: {} }
  };
  const turnaround = { ...baseline.turnaround_rules, version: 2, value: { defaultWorkdays: 15, caseTypeOverrides: {} } };
  const labs = { ...baseline.labs, version: 2, value: ["Fictional Alternate Lab"] };
  const owns = () => true;
  const mountAdmin = (entry: typeof turnaround | typeof labs) => {
    const api = {
      listClinicSettings: vi.fn().mockResolvedValue(baseline),
      saveClinicSetting: vi.fn().mockResolvedValue(entry)
    } as Partial<ApiClient> as ApiClient;
    return renderHook(() => useClinicSettings(api, owns, owns));
  };
  const first = mountAdmin(turnaround);
  const second = mountAdmin(labs);
  await waitFor(() => {
    expect(first.result.current.source).toBe("server");
    expect(second.result.current.source).toBe("server");
  });

  await act(async () => { await first.result.current.save(turnaround, 1); });
  await act(async () => { await second.result.current.save(labs, 1); });
  await act(async () => { await second.result.current.refresh(); });
  expect(readClinicSettingsCache(webConfig.apiBaseUrl)).toEqual({ ...baseline, turnaround_rules: turnaround, labs });
});
