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

export function useClinicSettings(api: ApiClient, canManage: () => boolean, ownsScope: () => boolean) {
  const [state, setState] = useState<SettingsState>(() =>
    api.listClinicSettings ? { source: "loading", settings: null } : { source: "local", settings: null }
  );
  const latestRead = useRef(0);

  const refresh = useCallback(async () => {
    if (!ownsScope() || !api.listClinicSettings) return;
    const read = ++latestRead.current;
    const isCurrent = () => ownsScope() && latestRead.current === read;
    try {
      const settings = await api.listClinicSettings();
      if (!isCurrent()) return;
      void cacheClinicSettings(webConfig.apiBaseUrl, settings, ownsScope);
      if (!settings) setState({ source: "local", settings: null });
      else setState({ source: "server", settings });
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof ApiError && error.status === 404) {
        void cacheClinicSettings(webConfig.apiBaseUrl, null, ownsScope);
        setState({ source: "local", settings: null });
        return;
      }
      const mayUseCache = !(error instanceof ApiError) || error.status >= 500;
      const cached = mayUseCache ? readClinicSettingsCache(webConfig.apiBaseUrl) : null;
      setState((current) => {
        const previous = mayUseCache ? current.settings : null;
        const settings = previous && cached ? mergeClinicSettings(previous, cached) : previous ?? cached;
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

  const acceptSection = (entry: ClinicSetting) => {
    if (!ownsScope()) throw new Error("The clinic session changed.");
    latestRead.current += 1;
    void cacheClinicSettings(webConfig.apiBaseUrl, entry, ownsScope);
    setState((current) => {
      if (!current.settings || current.settings[entry.section].version > entry.version) return current;
      return { ...current, settings: { ...current.settings, [entry.section]: entry } };
    });
    return entry;
  };

  const updateSection = async (request: () => Promise<ClinicSetting>): Promise<ClinicSetting> => {
    if (!canManage()) throw new Error("Clinic settings editing requires an admin.");
    try {
      return acceptSection(await request());
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) void refresh();
      throw error;
    }
  };

  const reload = (section: ClinicSettingsSection) => updateSection(() => {
    if (!api.getClinicSetting) throw new Error("Clinic settings are unavailable.");
    return api.getClinicSetting(section);
  });
  const save = (input: ClinicSettingInput, version: number) => updateSection(() => {
    if (!api.saveClinicSetting) throw new Error("Clinic settings are unavailable.");
    return api.saveClinicSetting(input, version);
  });

  return { ...state, refresh, reload, save };
}
