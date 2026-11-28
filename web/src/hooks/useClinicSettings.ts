import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, type ApiClient } from "../api/client";
import { webConfig } from "../config";
import {
  cacheClinicSettings,
  mergeClinicSettings,
  readClinicSettingsCache,
  type ClinicSetting,
  type ClinicSettingInput,
  type ClinicSettings,
  type ClinicSettingsSection
} from "../domain/clinicSettings";

type SettingsState =
  | { source: "loading" | "local" | "unavailable"; settings: null }
  | { source: "server" | "offline"; settings: ClinicSettings };

const SETTINGS_RETRY_MS = 5_000;
const MAX_SETTINGS_RETRY_MS = 30_000;

export function useClinicSettings(api: ApiClient, canManage: () => boolean, ownsScope: () => boolean) {
  const [state, setState] = useState<SettingsState>(() =>
    api.listClinicSettings ? { source: "loading", settings: null } : { source: "local", settings: null }
  );
  const latestRead = useRef(0);
  const pendingCacheWrite = useRef<Promise<void>>();
  const retryDelay = useRef(SETTINGS_RETRY_MS);

  const refresh = useCallback(async () => {
    if (!ownsScope() || !api.listClinicSettings) return;
    const read = ++latestRead.current;
    const isCurrent = () => ownsScope() && latestRead.current === read;
    try {
      const settings = await api.listClinicSettings().catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      });
      if (!isCurrent()) return;
      pendingCacheWrite.current = cacheClinicSettings(webConfig.apiBaseUrl, settings ?? "feature-off", ownsScope);
      if (!settings) setState({ source: "local", settings: null });
      else setState({ source: "server", settings });
      return settings;
    } catch (error) {
      const mayUseCache = !(error instanceof ApiError) || error.status >= 500;
      if (mayUseCache) await pendingCacheWrite.current;
      if (!isCurrent()) return;
      const cached = mayUseCache ? readClinicSettingsCache(webConfig.apiBaseUrl) : null;
      setState((current) => {
        if (cached === "feature-off" || (mayUseCache && !cached && current.source === "local")) {
          return { source: "local", settings: null };
        }
        const settings = cached ?? (mayUseCache ? current.settings : null);
        return settings ? { source: "offline", settings } : { source: "unavailable", settings: null };
      });
    }
  }, [api, ownsScope]);

  useEffect(() => {
    void refresh();
    const onOnline = () => void refresh();
    window.addEventListener("online", onOnline);
    return () => {
      latestRead.current += 1;
      window.removeEventListener("online", onOnline);
    };
  }, [refresh]);

  useEffect(() => {
    if (state.source !== "unavailable") {
      retryDelay.current = SETTINGS_RETRY_MS;
      return;
    }
    const timer = window.setTimeout(() => {
      retryDelay.current = Math.min(retryDelay.current * 2, MAX_SETTINGS_RETRY_MS);
      void refresh();
    }, retryDelay.current);
    return () => window.clearTimeout(timer);
  }, [state, refresh]);

  const reload = async (section: ClinicSettingsSection): Promise<ClinicSetting> => {
    if (!canManage()) throw new Error("Clinic settings editing requires an admin.");
    const settings = await refresh();
    if (!settings) throw new Error("Clinic settings are unavailable.");
    return settings[section];
  };

  const save = async (input: ClinicSettingInput, version: number): Promise<ClinicSetting> => {
    if (!canManage()) throw new Error("Clinic settings editing requires an admin.");
    if (!api.saveClinicSetting) throw new Error("Clinic settings are unavailable.");
    try {
      const entry = await api.saveClinicSetting(input, version);
      if (!ownsScope()) throw new Error("The clinic session changed.");
      // A full read already in flight can contain an older value for this section.
      latestRead.current += 1;
      pendingCacheWrite.current = cacheClinicSettings(webConfig.apiBaseUrl, entry, ownsScope);
      setState((current) => {
        if (!current.settings) return current;
        const settings = mergeClinicSettings(current.settings, entry);
        return settings === current.settings ? current : { ...current, settings };
      });
      return entry;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) void refresh();
      throw error;
    }
  };

  return { ...state, refresh, reload, save };
}
