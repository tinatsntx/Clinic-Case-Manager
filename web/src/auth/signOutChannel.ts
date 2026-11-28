const SIGN_OUT_TOPIC = "ccm.auth.sign-out";
const SIGNED_OUT_PREFIX = "ccm.auth.signed-out:";
const FIRST_SIGN_OUT_KEY = "ccm.auth.first-sign-out";
export const RESTORED_SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type SignOutMarker = { generation: number; recordedAt?: number };

function parseMarker(raw: string | null): SignOutMarker {
  if (raw === null) return { generation: 0 };
  const marker = JSON.parse(raw);
  // Previous builds stored a wall-clock timestamp at this key.
  if (Number.isFinite(marker)) return { generation: 1, recordedAt: marker };
  if (marker && Number.isSafeInteger(marker.generation) && marker.generation > 0 &&
    (marker.recordedAt === undefined || Number.isFinite(marker.recordedAt))) return marker;
  throw new Error("Invalid sign-out generation");
}

export function signOutGeneration(scope: string): number | undefined {
  try {
    return parseMarker(window.localStorage.getItem(SIGNED_OUT_PREFIX + scope)).generation;
  } catch {
    return undefined;
  }
}

export function restoreWindowElapsed(signedInAt: number): boolean {
  try {
    // Undated records predate the first marker. Keep them eligible during the rollout window.
    const since = signedInAt || Number(window.localStorage.getItem(FIRST_SIGN_OUT_KEY) ?? Date.now());
    return !Number.isFinite(since) || Date.now() - since >= RESTORED_SESSION_MAX_AGE_MS;
  } catch {
    return true;
  }
}

export async function recordSignOut(scope: string): Promise<boolean> {
  const writeMarker = () => {
    const storage = window.localStorage;
    const key = SIGNED_OUT_PREFIX + scope;
    const generation = parseMarker(storage.getItem(key)).generation + 1;
    if (!Number.isSafeInteger(generation)) return false;
    const recordedAt = Date.now();
    storage.setItem(key, JSON.stringify({ generation, recordedAt }));
    if (storage.getItem(FIRST_SIGN_OUT_KEY) === null) storage.setItem(FIRST_SIGN_OUT_KEY, String(recordedAt));

    const cutoff = recordedAt - RESTORED_SESSION_MAX_AGE_MS;
    for (const markerKey of Object.keys(storage)) {
      if (!markerKey.startsWith(SIGNED_OUT_PREFIX) || markerKey === key) continue;
      const marker = parseMarker(storage.getItem(markerKey));
      // Expire the timestamp and retain the generation so a sleeping tab's
      // credentials cannot become valid again after pruning.
      if (marker.recordedAt !== undefined && marker.recordedAt <= cutoff) {
        storage.setItem(markerKey, JSON.stringify({ generation: marker.generation }));
      }
    }
    return true;
  };

  try {
    // Serialize increments and pruning across tabs on browsers with Web Locks.
    return navigator.locks ? await navigator.locks.request(SIGN_OUT_TOPIC, writeMarker) : writeMarker();
  } catch {
    return false;
  }
}

export function createSignOutChannel(receive: (scope: string) => void) {
  let channel: BroadcastChannel | undefined;
  try {
    channel = new window.BroadcastChannel(SIGN_OUT_TOPIC);
  } catch {
    // The storage event also works when BroadcastChannel is unavailable.
  }

  const onMessage = (event: MessageEvent) => {
    if (!Array.isArray(event.data)) return;
    const [scope, version] = event.data;
    if (typeof scope === "string" && Number.isFinite(version)) receive(scope);
  };
  const onStorage = (event: StorageEvent) => {
    if (!event.key?.startsWith(SIGNED_OUT_PREFIX) || !event.newValue) return;
    let marker: SignOutMarker;
    try {
      if (event.storageArea !== window.localStorage) return;
      marker = parseMarker(event.newValue);
    } catch {
      return;
    }
    // A compacted marker only retains the generation of an earlier sign-out.
    if (marker.recordedAt !== undefined) receive(event.key.slice(SIGNED_OUT_PREFIX.length));
  };
  channel?.addEventListener("message", onMessage);
  window.addEventListener("storage", onStorage);

  return {
    publish(scope: string) {
      try {
        channel?.postMessage([scope, 2]);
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
