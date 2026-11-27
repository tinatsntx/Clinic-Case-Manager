const POLL_INTERVAL_MS = 5_000;

function openChannel(scopeKey: string): BroadcastChannel | null {
  try {
    return new window.BroadcastChannel("ccm-case-outbox-changes-" + scopeKey);
  } catch {
    return null;
  }
}

// Each app has a local notifier. Other tabs get an invalidation only, then
// reread their own scope's queue and legacy review counts from IndexedDB.
export function createCaseQueueChanges() {
  const local = new EventTarget();
  return {
    subscribe(scopeKey: string, refresh: () => void) {
      const channel = openChannel(scopeKey);
      const timer = channel ? undefined : window.setInterval(refresh, POLL_INTERVAL_MS);
      channel?.addEventListener("message", refresh);
      local.addEventListener(scopeKey, refresh);
      window.addEventListener("focus", refresh);
      return () => {
        channel?.close();
        window.clearInterval(timer);
        local.removeEventListener(scopeKey, refresh);
        window.removeEventListener("focus", refresh);
      };
    },
    publish(scopeKey: string) {
      local.dispatchEvent(new Event(scopeKey));
      const channel = openChannel(scopeKey);
      try {
        channel?.postMessage("changed");
      } catch {
        // The queue write already committed. A focus refresh can catch up.
      } finally {
        channel?.close();
      }
    }
  };
}
