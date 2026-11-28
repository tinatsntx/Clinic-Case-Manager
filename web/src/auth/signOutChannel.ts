const SIGN_OUT_TOPIC = "ccm.auth.sign-out";
const SIGNED_OUT_PREFIX = "ccm.auth.signed-out:";
const FIRST_SIGN_OUT_KEY = "ccm.auth.first-sign-out";
// A restored desk session must be no older than the marker retention window.
export const RESTORED_SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function signedOutAt(scope: string): number {
  try {
    return Number(window.localStorage.getItem(SIGNED_OUT_PREFIX + scope) ?? -1);
  } catch {
    return -1;
  }
}

export function restoreWindowElapsed(signedInAt: number): boolean {
  try {
    // Undated records predate the first marker. Keep them eligible during the rollout window.
    const since = signedInAt || Number(window.localStorage.getItem(FIRST_SIGN_OUT_KEY) ?? Date.now());
    return Date.now() - since >= RESTORED_SESSION_MAX_AGE_MS;
  } catch {
    return false;
  }
}

export function recordSignOut(scope: string, at: number) {
  try {
    const storage = window.localStorage;
    if (storage.getItem(FIRST_SIGN_OUT_KEY) === null) storage.setItem(FIRST_SIGN_OUT_KEY, String(at));
    const cutoff = Date.now() - RESTORED_SESSION_MAX_AGE_MS;
    for (const key of Object.keys(storage)) {
      if (key.startsWith(SIGNED_OUT_PREFIX) && Number(storage.getItem(key)) <= cutoff) storage.removeItem(key);
    }
    const key = SIGNED_OUT_PREFIX + scope;
    storage.setItem(key, String(Math.max(at, Number(storage.getItem(key)))));
  } catch {
    // Local sign-out and the broadcast still proceed if storage is unavailable.
  }
}

export function createSignOutChannel(receive: (scope: string, at: number) => void) {
  let channel: BroadcastChannel | undefined;
  try {
    channel = new window.BroadcastChannel(SIGN_OUT_TOPIC);
  } catch {
    // The storage event also works when BroadcastChannel is unavailable.
  }

  const receiveSignal = (signal: unknown) => {
    if (!Array.isArray(signal)) return;
    const [scope, at] = signal;
    if (typeof scope === "string" && Number.isFinite(at)) receive(scope, at);
  };
  const onMessage = (event: MessageEvent) => receiveSignal(event.data);
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea === window.localStorage && event.key?.startsWith(SIGNED_OUT_PREFIX) && event.newValue) {
      receiveSignal([event.key.slice(SIGNED_OUT_PREFIX.length), Number(event.newValue)]);
    }
  };
  channel?.addEventListener("message", onMessage);
  window.addEventListener("storage", onStorage);

  return {
    publish(scope: string, at: number) {
      try {
        channel?.postMessage([scope, at]);
      } catch {
        // The durable marker's storage event still carries the signal.
      }
    },
    close() {
      channel?.close();
      window.removeEventListener("storage", onStorage);
    }
  };
}
