import { useCallback, useEffect, useRef } from "react";

export interface UseLiveCdlRefreshOptions {
  enabled: boolean;
  intervalMs: number;
  onRefresh: () => Promise<void>;
}

export function useLiveCdlRefresh({ enabled, intervalMs, onRefresh }: UseLiveCdlRefreshOptions) {
  const inFlight = useRef(false);
  const pollEnabled = enabled && intervalMs > 0;

  const runRefresh = useCallback(
    async ({ force = false }: { force?: boolean } = {}) => {
      if (!enabled || inFlight.current) {
        return;
      }
      if (!force) {
        if (!pollEnabled || (typeof document !== "undefined" && document.visibilityState !== "visible")) {
          return;
        }
      }

      inFlight.current = true;
      try {
        await onRefresh();
      } finally {
        inFlight.current = false;
      }
    },
    [enabled, onRefresh, pollEnabled]
  );

  useEffect(() => {
    if (!pollEnabled) {
      return;
    }

    const intervalId = window.setInterval(() => {
      void runRefresh();
    }, intervalMs);
    return () => window.clearInterval(intervalId);
  }, [intervalMs, pollEnabled, runRefresh]);

  useEffect(() => {
    if (!pollEnabled) {
      return;
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void runRefresh();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [pollEnabled, runRefresh]);

  return {
    pollingEnabled: pollEnabled,
    refreshNow: () => runRefresh({ force: true })
  };
}
