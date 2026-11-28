const SIGN_OUT_KEY = "ccm.auth.sign-out";

export function createSignOutChannel(receive: (scope: string) => void) {
  let channel: BroadcastChannel | undefined;
  try {
    channel = new window.BroadcastChannel(SIGN_OUT_KEY);
  } catch {
    // The storage event also works when BroadcastChannel is unavailable.
  }

  const onMessage = (event: MessageEvent) => {
    if (typeof event.data === "string") receive(event.data);
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === SIGN_OUT_KEY && event.newValue) receive(event.newValue);
  };
  channel?.addEventListener("message", onMessage);
  window.addEventListener("storage", onStorage);

  return {
    publish(scope: string) {
      try {
        channel?.postMessage(scope);
      } catch {
        // The storage event still carries the signal.
      }
      // Also reach tabs that could not open a channel. Remove the key so
      // signing out the same account again still produces a storage event.
      try {
        window.localStorage.setItem(SIGN_OUT_KEY, scope);
        window.localStorage.removeItem(SIGN_OUT_KEY);
      } catch {
        // Local sign-out is already complete if storage is unavailable.
      }
    },
    close() {
      channel?.close();
      window.removeEventListener("storage", onStorage);
    }
  };
}
