const IDLE_TOPIC = "ccm.auth.idle";
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "touchstart", "wheel"] as const;

interface IdleState {
  activityAt: number;
  lockedAt: number;
}

function parseState(value: unknown): IdleState | undefined {
  if (!value || typeof value !== "object") return;
  const state = value as IdleState;
  if (Number.isFinite(state.activityAt) && Number.isFinite(state.lockedAt)) return state;
}

export function watchIdleLock(scope: string, signedInAt: number | undefined, timeoutMs: number, onLock: () => void, restored = false) {
  const key = IDLE_TOPIC + ":" + scope;
  let state: IdleState = { activityAt: 0, lockedAt: 0 };
  let timer: number | undefined;
  let stopped = false;
  let locked = false;
  let lastPointerMove = -Infinity;
  let channel: BroadcastChannel | undefined;
  const signIn = signedInAt ?? 0;
  // An undated legacy session may have no shared activity yet. Its local grace
  // period must never advance the shared deadline or supersede a recorded lock.
  const fallbackActivity = signedInAt ?? Date.now();
  try {
    channel = new window.BroadcastChannel(IDLE_TOPIC);
  } catch {
    // Storage events still relay changes.
  }

  function merge(incoming?: IdleState) {
    if (!incoming) return;
    state = {
      activityAt: Math.max(state.activityAt, incoming.activityAt),
      lockedAt: Math.max(state.lockedAt, incoming.lockedAt)
    };
  }

  function readSharedState() {
    try {
      merge(parseState(JSON.parse(window.localStorage.getItem(key) ?? "null")));
    } catch {
      // Keep the local deadline when storage is unavailable.
    }
  }

  function publish() {
    try {
      window.localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // BroadcastChannel can still relay the update.
    }
    try {
      channel?.postMessage([scope, state]);
    } catch {
      // The storage event can still relay the update.
    }
  }

  function checkDeadline() {
    window.clearTimeout(timer);
    if (stopped || locked) return false;
    readSharedState();
    const activityAt = restored ? state.activityAt || fallbackActivity : Math.max(state.activityAt, fallbackActivity);
    const deadline = activityAt + timeoutMs;
    if (state.lockedAt > signIn || Date.now() >= deadline) {
      locked = true;
      if (state.lockedAt < deadline && Date.now() >= deadline) {
        state.lockedAt = deadline;
        publish();
      }
      onLock();
      return false;
    }
    timer = window.setTimeout(checkDeadline, deadline - Date.now());
    return true;
  }

  function recordActivity(event: Event) {
    if (document.visibilityState === "hidden") return;
    const now = Date.now();
    if (event.type === "pointermove") {
      if (now - lastPointerMove < 250) return;
      lastPointerMove = now;
    }
    if (!checkDeadline()) {
      // After resuming a throttled tab, stop the triggering input reaching the desk.
      event.stopPropagation();
      if (event.cancelable) event.preventDefault();
      return;
    }
    if (now > state.activityAt) {
      state.activityAt = now;
      publish();
      checkDeadline();
    }
  }

  function receive(event: MessageEvent) {
    if (!Array.isArray(event.data) || event.data[0] !== scope) return;
    merge(parseState(event.data[1]));
    checkDeadline();
  }

  function onStorage(event: StorageEvent) {
    if (event.key === key) checkDeadline();
  }

  channel?.addEventListener("message", receive);
  window.addEventListener("storage", onStorage);
  for (const event of ACTIVITY_EVENTS) window.addEventListener(event, recordActivity, true);
  document.addEventListener("visibilitychange", checkDeadline);
  window.addEventListener("pageshow", checkDeadline);

  readSharedState();
  if (!restored && state.activityAt > 0 && state.activityAt + timeoutMs <= signIn) {
    // A new sign-in can start after an idle deadline while another tab is still asleep.
    state.lockedAt = Math.max(state.lockedAt, state.activityAt + timeoutMs);
  }
  if (checkDeadline() && !restored && state.activityAt < signIn) {
    state.activityAt = signIn;
    publish();
  }

  return () => {
    stopped = true;
    window.clearTimeout(timer);
    channel?.close();
    window.removeEventListener("storage", onStorage);
    for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, recordActivity, true);
    document.removeEventListener("visibilitychange", checkDeadline);
    window.removeEventListener("pageshow", checkDeadline);
  };
}
