import { afterEach, describe, expect, it, vi } from "vitest";
import { watchIdleLock } from "../auth/idleLock";
import { idleLockMinutesFromEnv } from "../config";

describe("clinic desk idle lock", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("bounds the configured timeout and defaults to ten minutes", () => {
    expect(idleLockMinutesFromEnv(undefined)).toBe(10);
    expect(idleLockMinutesFromEnv("0")).toBe(1);
    expect(idleLockMinutesFromEnv("900")).toBe(60);
  });

  it("extends the deadline for pointer and same-account tab activity and locks at the new deadline", () => {
    const channel = new EventTarget();
    vi.stubGlobal("BroadcastChannel", class {
      addEventListener = channel.addEventListener.bind(channel);
      postMessage = vi.fn();
      close = vi.fn();
    });
    vi.useFakeTimers();
    const onLock = vi.fn();
    const stop = watchIdleLock("fictional-scope", Date.now(), 600_000, onLock);
    const sendActivity = (scope: string) => channel.dispatchEvent(new MessageEvent("message", {
      data: [scope, { activityAt: Date.now(), lockedAt: 0 }]
    }));
    try {
      vi.advanceTimersByTime(500_000);
      window.dispatchEvent(new Event("pointerdown"));
      vi.advanceTimersByTime(500_000);
      sendActivity("fictional-scope");
      vi.advanceTimersByTime(599_999);
      sendActivity("another-scope");
      expect(onLock).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onLock).toHaveBeenCalledOnce();
    } finally {
      stop();
    }
  });

  it("honors a lock recorded by another tab on return from suspension", () => {
    vi.useFakeTimers();
    const signedInAt = Date.now();
    const onLock = vi.fn();
    const stop = watchIdleLock("fictional-scope", signedInAt, 600_000, onLock);
    try {
      vi.setSystemTime(signedInAt + 610_000);
      localStorage.setItem("ccm.auth.idle:fictional-scope", JSON.stringify({
        activityAt: Date.now(), lockedAt: signedInAt + 600_000
      }));
      window.dispatchEvent(new Event("pageshow"));
      expect(onLock).toHaveBeenCalledOnce();
    } finally {
      stop();
    }
  });
});
