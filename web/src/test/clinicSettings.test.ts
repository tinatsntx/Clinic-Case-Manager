import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ApiClient } from "../api/client";
import { webConfig } from "../config";
import { readClinicSettingsCache, type ClinicSettings } from "../domain/clinicSettings";
import { useClinicSettings } from "../hooks/useClinicSettings";

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

const baseline: ClinicSettings = {
  turnaround_rules: { section: "turnaround_rules", version: 1, value: { defaultWorkdays: 10, caseTypeOverrides: {} } },
  labs: { section: "labs", version: 1, value: ["Fictional Lab"] },
  pan_colors: { section: "pan_colors", version: 1, value: {} }
};
const owns = () => true;

it("keeps independent admin saves and drops a full refresh that predates a same-tab save", async () => {
  const turnaround = { ...baseline.turnaround_rules, version: 2, value: { defaultWorkdays: 15, caseTypeOverrides: {} } };
  const labs = { ...baseline.labs, version: 2, value: ["Fictional Alternate Lab"] };
  const listClinicSettings = vi.fn().mockResolvedValue(baseline);
  const mountAdmin = (entry: typeof turnaround | typeof labs, list = listClinicSettings) => {
    const api = {
      listClinicSettings: list,
      saveClinicSetting: vi.fn().mockResolvedValue(entry)
    } as Partial<ApiClient> as ApiClient;
    return renderHook(() => useClinicSettings(api, owns, owns));
  };
  const first = mountAdmin(turnaround, vi.fn().mockResolvedValue(baseline));
  const second = mountAdmin(labs);
  await waitFor(() => {
    expect(first.result.current.source).toBe("server");
    expect(second.result.current.source).toBe("server");
  });

  let finishRead!: (settings: ClinicSettings) => void;
  listClinicSettings.mockReturnValueOnce(new Promise<ClinicSettings>((resolve) => { finishRead = resolve; }));
  const pending = second.result.current.refresh();
  await act(async () => { await first.result.current.save(turnaround, 1); });
  await act(async () => { await second.result.current.save(labs, 1); });
  await act(async () => { finishRead(baseline); await pending; });
  expect(second.result.current.settings?.labs).toEqual(labs);
  expect(readClinicSettingsCache(webConfig.apiBaseUrl)).toEqual({ ...baseline, turnaround_rules: turnaround, labs });
});

it("replaces higher cached versions on full refresh after a server rollback and uses that snapshot during an outage", async () => {
  const newer = {
    ...baseline,
    labs: { ...baseline.labs, version: 3, value: ["Fictional Pre-Restore Lab"] }
  };
  const listClinicSettings = vi.fn().mockResolvedValueOnce(newer).mockResolvedValueOnce(baseline)
    .mockRejectedValue(new TypeError("Fictional network outage"));
  const api = { listClinicSettings } as Partial<ApiClient> as ApiClient;
  const first = renderHook(() => useClinicSettings(api, owns, owns));
  await waitFor(() => expect(first.result.current.settings).toEqual(newer));
  await act(async () => { expect(await first.result.current.reload("labs")).toEqual(baseline.labs); });
  expect(first.result.current.settings).toEqual(baseline);
  expect(readClinicSettingsCache(webConfig.apiBaseUrl)).toEqual(baseline);
  first.unmount();

  const second = renderHook(() => useClinicSettings(api, owns, owns));
  await waitFor(() => expect(second.result.current).toMatchObject({ source: "offline", settings: baseline }));
});

it("backs off repeated unavailable reads and stops after settings recover", async () => {
  vi.useFakeTimers();
  const listClinicSettings = vi.fn()
    .mockRejectedValueOnce(new TypeError("Fictional network outage"))
    .mockRejectedValueOnce(new TypeError("Fictional network outage"))
    .mockResolvedValue(baseline);
  const api = { listClinicSettings } as Partial<ApiClient> as ApiClient;
  const { result } = renderHook(() => useClinicSettings(api, owns, owns));
  await act(async () => {});
  expect(result.current.source).toBe("unavailable");
  await act(() => vi.advanceTimersByTimeAsync(5_000));
  expect(listClinicSettings).toHaveBeenCalledTimes(2);
  await act(() => vi.advanceTimersByTimeAsync(9_999));
  expect(listClinicSettings).toHaveBeenCalledTimes(2);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(result.current).toMatchObject({ source: "server", settings: baseline });
  await act(() => vi.advanceTimersByTimeAsync(30_000));
  expect(listClinicSettings).toHaveBeenCalledTimes(3);
});
