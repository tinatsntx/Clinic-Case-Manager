import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "../auth/AuthContext";
import type { Session } from "../types";

const session: Session = { userId: "synthetic-operator", role: "operator", authMode: "oidc", accessToken: "synthetic-token", backendVerified: true };
const key = "clinic-case-manager-web-oidc-session";
const signal = `${key}-logout-generation`;
type Auth = ReturnType<typeof useAuth>;

function Probe({ capture, label = "session" }: { capture: (auth: Auth) => void; label?: string }) {
  const auth = useAuth();
  capture(auth);
  return <div data-testid={label}>{auth.session?.userId ?? "signed-out"}</div>;
}

describe("browser session logout boundary", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it("invalidates another tab, clears OIDC state without a broadcast loop, and permits fresh login", async () => {
    let first!: Auth;
    let second!: Auth;
    const firstSignOut = vi.fn().mockResolvedValue(undefined);
    const secondSignOut = vi.fn().mockResolvedValue(undefined);
    render(<AuthProvider authMode="oidc" initialSession={session} onOidcLogout={firstSignOut}><Probe capture={(value) => { first = value; }} label="first" /></AuthProvider>);
    render(<AuthProvider authMode="oidc" initialSession={session} onOidcLogout={secondSignOut}><Probe capture={(value) => { second = value; }} label="second" /></AuthProvider>);
    const stale = second;
    act(() => first.logout());
    const epoch = localStorage.getItem(signal);
    expect(epoch).toBeTruthy();
    expect(localStorage.getItem(signal)).not.toContain("synthetic-token");
    // Another tab rejects work even before its storage event is delivered.
    expect(stale.isCurrentSession()).toBe(false);
    await act(async () => window.dispatchEvent(new StorageEvent("storage", { key: signal })));
    expect(screen.getByTestId("second")).toHaveTextContent("signed-out");
    expect(secondSignOut).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(signal)).toBe(epoch);
    act(() => { stale.login(session); stale.updateSession(session); });
    expect(screen.getByTestId("second")).toHaveTextContent("signed-out");
    act(() => second.login(session));
    expect(screen.getByTestId("second")).toHaveTextContent("synthetic-operator");
    // An old delayed event reads current shared state rather than its old payload.
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: signal, newValue: "old" })));
    expect(second.isCurrentSession()).toBe(true);
  });

  it("rejects persisted pre-logout credentials on reload and checks missed events on resume", () => {
    sessionStorage.setItem(key, JSON.stringify(session));
    localStorage.setItem(signal, "new-generation");
    let auth!: Auth;
    render(<AuthProvider authMode="oidc"><Probe capture={(value) => { auth = value; }} /></AuthProvider>);
    expect(screen.getByTestId("session")).toHaveTextContent("signed-out");
    act(() => auth.login(session));
    expect(auth.isCurrentSession()).toBe(true);
    localStorage.setItem(signal, "later-generation");
    act(() => window.dispatchEvent(new Event("pageshow")));
    expect(screen.getByTestId("session")).toHaveTextContent("signed-out");
  });

  it("clears memory and calls OIDC cleanup even when session storage removal fails", async () => {
    let auth!: Auth;
    const signOut = vi.fn().mockRejectedValue(new Error("synthetic signout failure"));
    render(<AuthProvider authMode="oidc" initialSession={session} onOidcLogout={signOut}><Probe capture={(value) => { auth = value; }} /></AuthProvider>);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new Error("synthetic storage failure"); });
    await act(async () => auth.logout());
    expect(screen.getByTestId("session")).toHaveTextContent("signed-out");
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("invalidates old actor permissions and expired sessions", () => {
    let auth!: Auth;
    render(<AuthProvider authMode="oidc" initialSession={session}><Probe capture={(value) => { auth = value; }} /></AuthProvider>);
    const old = auth;
    act(() => auth.login({ ...session, userId: "synthetic-other" }));
    expect(old.isCurrentSession()).toBe(false);
    act(() => auth.updateSession({ ...session, expiresAt: 1 }));
    expect(auth.isCurrentSession()).toBe(false);
  });

  it("removes clinical children automatically on expiry", async () => {
    vi.useFakeTimers();
    let auth!: Auth;
    render(<AuthProvider authMode="oidc" initialSession={{ ...session, expiresAt: (Date.now() + 1_000) / 1000 }}><Probe capture={(value) => { auth = value; }} /></AuthProvider>);
    const old = auth;
    await act(async () => { await vi.advanceTimersByTimeAsync(1_001); });
    expect(screen.getByTestId("session")).toHaveTextContent("signed-out");
    expect(old.isCurrentAuthBoundary()).toBe(false);
  });

  it("remounts clinical state for same-user role replacement and rejects the captured request boundary", () => {
    let auth!: Auth;
    let instances = 0;
    function ClinicalState() {
      const [instance] = useState(() => ++instances);
      return <div data-testid="instance">{instance}</div>;
    }
    render(<AuthProvider authMode="oidc" initialSession={session}><Probe capture={(value) => { auth = value; }} /><ClinicalState /></AuthProvider>);
    const old = auth;
    const initial = screen.getByTestId("instance").textContent;
    act(() => auth.updateSession({ ...session, role: "viewer" }));
    expect(screen.getByTestId("instance").textContent).not.toBe(initial);
    expect(old.isCurrentAuthBoundary()).toBe(false);
    expect(auth.canEdit).toBe(false);
  });
});
