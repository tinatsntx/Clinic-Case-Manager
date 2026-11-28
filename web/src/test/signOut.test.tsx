import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { User, UserManager, type NavigateParams, type UserManagerSettings } from "oidc-client-ts";
import { StrictMode, useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_RETURN_PATH_KEY, AuthProvider, useAuth } from "../auth/AuthContext";
import { confirmSignOut } from "../auth/confirmSignOut";
import { defaultOidcHandlers, type OidcHandlers } from "../auth/oidc";
import { POST_LOGOUT_REDIRECT_KEY, POST_LOGOUT_REDIRECT_MAX_AGE_MS } from "../auth/postLogoutRedirect";
import { recordSignOut, RESTORED_SESSION_MAX_AGE_MS, signOutGeneration } from "../auth/signOutChannel";
import { webConfig } from "../config";
import { outboxScopeKey } from "../offline/outboxScope";
import { LoginPage } from "../pages/LoginPage";
import type { Session } from "../types";

const { navigate, prepare, managerCapture } = vi.hoisted(() => {
  const navigate = vi.fn<(params: NavigateParams) => Promise<{ url: string }>>();
  const prepare = vi.fn(async (_params: unknown) => ({ navigate, close: vi.fn() }));
  const managerCapture: { current?: UserManager } = {};
  return { navigate, prepare, managerCapture };
});

vi.mock(import("oidc-client-ts"), async (importOriginal) => {
  const oidc = await importOriginal();
  return {
    ...oidc,
    UserManager: class extends oidc.UserManager {
      constructor(settings: UserManagerSettings) {
        super({ ...settings, authority: "https://synthetic-idp.example.invalid", client_id: "synthetic-desk" },
          { prepare, callback: vi.fn() });
        managerCapture.current = this;
      }
    }
  };
});

const issuer = "https://synthetic-idp.example.invalid";
const endSessionEndpoint = issuer + "/end-session";
const sessionKey = "clinic-case-manager-web-oidc-session";
const firstAccount: Session = {
  userId: "synthetic-staff-a",
  role: "operator",
  backendVerified: true,
  authMode: "oidc",
  accessToken: "fictional-access-token",
  oidcIdentity: { issuer, subject: "fictional-staff-subject" }
};

function Desk({ capture }: { capture?: (read: () => Session | null) => void }) {
  const { session, getSession, signOut, lockSession, updateSession } = useAuth();
  useEffect(() => { capture?.(getSession); }, [capture, getSession]);
  if (session) {
    return <>
      <p>{session.userId}</p>
      <button onClick={signOut}>Sign out</button>
      <button onClick={() => lockSession(session, "deadline")}>Lock desk</button>
      <button onClick={() => updateSession({ ...session, accessToken: "fictional-renewal" })}>Renew</button>
    </>;
  }
  return <LoginPage authMode="oidc" devAuthEnabled={false} onOidcSignIn={async () => {}} />;
}

class TestChannel extends EventTarget {
  static channels = new Set<TestChannel>();

  constructor(private readonly topic: string) {
    super();
    TestChannel.channels.add(this);
  }

  postMessage(data: unknown) {
    for (const other of TestChannel.channels) {
      if (other !== this && other.topic === this.topic) {
        queueMicrotask(() => other.dispatchEvent(new MessageEvent("message", { data })));
      }
    }
  }

  close() {
    TestChannel.channels.delete(this);
  }
}

describe("clinic desk sign-out", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/");
    sessionStorage.clear();
    localStorage.clear();
    vi.stubGlobal("BroadcastChannel", TestChannel);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function installOidcUser() {
    const signIn = vi.spyOn(UserManager.prototype, "signinRedirect").mockResolvedValue();
    try {
      await defaultOidcHandlers.signIn();
    } finally {
      signIn.mockRestore();
    }
    const manager = managerCapture.current!;
    await manager.storeUser(new User({
      id_token: "fictional-id-token",
      access_token: firstAccount.accessToken!,
      token_type: "Bearer",
      profile: { iss: issuer, sub: firstAccount.oidcIdentity!.subject, aud: "synthetic-desk", exp: 2100000000, iat: 1900000000 }
    }));
    return manager;
  }

  it.each(["default", "configured"] as const)("builds the discovered end-session URL with the %s return URI after revoking local credentials", async (configuration) => {
    const redirectUri = configuration === "default"
      ? window.location.origin + "/signed-out"
      : window.location.origin + "/staff-signed-out";
    const original = webConfig.oidc.postLogoutRedirectUri;
    if (configuration === "configured") webConfig.oidc.postLogoutRedirectUri = redirectUri;
    try {
      const manager = await installOidcUser();
      vi.spyOn(manager.metadataService, "getEndSessionEndpoint").mockResolvedValue(endSessionEndpoint);
      let readCredentials: (() => Session | null) | undefined;
      navigate.mockImplementationOnce(async ({ url }) => {
        expect(readCredentials?.()).toBeNull();
        expect(sessionStorage.getItem(sessionKey)).toBeNull();
        expect(sessionStorage.getItem(AUTH_RETURN_PATH_KEY)).toBeNull();
        expect(window.location.pathname + window.location.search).toBe("/");
        expect(await manager.getUser()).toBeNull();
        expect(JSON.parse(sessionStorage.getItem(POST_LOGOUT_REDIRECT_KEY)!)).toMatchObject({
          redirectUri, recordedAt: expect.any(Number)
        });
        return { url };
      });

      const casePath = "/cases/fictional-case?view=edit";
      window.history.replaceState({}, "", casePath);
      sessionStorage.setItem(sessionKey, JSON.stringify(firstAccount));
      sessionStorage.setItem(AUTH_RETURN_PATH_KEY, casePath);
      render(<AuthProvider authMode="oidc" initialSession={firstAccount} onOidcLogout={defaultOidcHandlers.signOut}>
        <Desk capture={(read) => { readCredentials ??= read; }} />
      </AuthProvider>);
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

      await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled());
      expect(prepare).toHaveBeenCalledWith({ redirectMethod: "replace" });
      expect(navigate).toHaveBeenCalledOnce();
      const url = new URL(navigate.mock.calls[0][0].url);
      expect(url.origin + url.pathname).toBe(endSessionEndpoint);
      expect(url.searchParams.get("id_token_hint")).toBe("fictional-id-token");
      expect(url.searchParams.get("post_logout_redirect_uri")).toBe(redirectUri);
      expect(screen.getByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
      expect(screen.queryByText(/identity provider may still/)).not.toBeInTheDocument();
    } finally {
      webConfig.oidc.postLogoutRedirectUri = original;
    }
  });

  it.each(["missing endpoint", "navigation failure"] as const)("stays signed out and explains the fallback on %s", async (failure) => {
    const manager = await installOidcUser();
    vi.spyOn(manager.metadataService, "getEndSessionEndpoint")
      .mockResolvedValue(failure === "missing endpoint" ? undefined : endSessionEndpoint);
    if (failure === "navigation failure") navigate.mockRejectedValueOnce(new Error("Synthetic redirect failure"));
    sessionStorage.setItem(sessionKey, JSON.stringify(firstAccount));

    render(<AuthProvider authMode="oidc" initialSession={firstAccount} onOidcLogout={defaultOidcHandlers.signOut}>
      <Desk />
    </AuthProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByText("Your identity provider may still have you signed in.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(sessionStorage.getItem(sessionKey)).toBeNull();
    expect(await manager.getUser()).toBeNull();
    expect(sessionStorage.getItem(POST_LOGOUT_REDIRECT_KEY)).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(failure === "missing endpoint" ? 0 : 1);
  });

  it("consumes the provider return marker once, including under Strict Mode", () => {
    window.history.replaceState({}, "", "/signed-out");
    sessionStorage.setItem(POST_LOGOUT_REDIRECT_KEY, JSON.stringify({
      redirectUri: window.location.origin + "/signed-out", recordedAt: Date.now()
    }));
    sessionStorage.setItem(sessionKey, JSON.stringify(firstAccount));
    sessionStorage.setItem(AUTH_RETURN_PATH_KEY, "/cases/fictional-case");

    const returned = render(<StrictMode><AuthProvider authMode="oidc"><Desk /></AuthProvider></StrictMode>);

    expect(screen.getByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
    expect(screen.queryByText(firstAccount.userId)).not.toBeInTheDocument();
    expect(sessionStorage.getItem(sessionKey)).toBeNull();
    expect(sessionStorage.getItem(AUTH_RETURN_PATH_KEY)).toBeNull();
    expect(sessionStorage.getItem(POST_LOGOUT_REDIRECT_KEY)).toBeNull();
    expect(window.location.pathname).toBe("/");

    returned.unmount();
    window.history.replaceState({}, "", "/signed-out");
    sessionStorage.setItem(sessionKey, JSON.stringify(firstAccount));
    render(<AuthProvider authMode="oidc"><Desk /></AuthProvider>);
    expect(screen.getByText(firstAccount.userId)).toBeInTheDocument();
  });

  it("ignores a post-logout marker ten minutes later", () => {
    window.history.replaceState({}, "", "/signed-out");
    sessionStorage.setItem(POST_LOGOUT_REDIRECT_KEY, JSON.stringify({
      redirectUri: window.location.href, recordedAt: Date.now() - POST_LOGOUT_REDIRECT_MAX_AGE_MS
    }));
    sessionStorage.setItem(sessionKey, JSON.stringify(firstAccount));
    render(<AuthProvider authMode="oidc"><Desk /></AuthProvider>);
    expect(screen.getByText(firstAccount.userId)).toBeInTheDocument();
  });

  it("clears a pending post-logout marker when starting a new provider sign-in", async () => {
    sessionStorage.setItem(POST_LOGOUT_REDIRECT_KEY, JSON.stringify({
      redirectUri: window.location.origin + "/signed-out", recordedAt: Date.now()
    }));
    vi.spyOn(UserManager.prototype, "signinRedirect").mockImplementation(async () => {
      expect(sessionStorage.getItem(POST_LOGOUT_REDIRECT_KEY)).toBeNull();
    });
    await defaultOidcHandlers.signIn();
  });

  it("removes the tab's OIDC user after a rejected restore without calling the provider", async () => {
    await installOidcUser();
    const oidcUserKey = `oidc.user:${issuer}:synthetic-desk`;
    expect(sessionStorage.getItem(oidcUserKey)).not.toBeNull();
    await recordSignOut(outboxScopeKey(webConfig.apiBaseUrl, "oidc", firstAccount.userId));
    sessionStorage.setItem(sessionKey, JSON.stringify(firstAccount));
    render(<AuthProvider authMode="oidc" onOidcLogout={defaultOidcHandlers.signOut}><Desk /></AuthProvider>);
    expect(screen.queryByText(firstAccount.userId)).not.toBeInTheDocument();
    expect(sessionStorage.getItem(sessionKey)).toBeNull();
    await waitFor(() => expect(sessionStorage.getItem(oidcUserKey)).toBeNull());
    expect(prepare).not.toHaveBeenCalled();
  });

  it.each(["oidc", "token", "dev"] as const)("blocks an older %s session on restore while allowing a new sign-in", async (mode) => {
    const authMode = mode === "oidc" ? "oidc" : "token";
    const storage = mode === "oidc" ? sessionStorage : localStorage;
    const key = `clinic-case-manager-web-${authMode}-session`;
    const account = { ...firstAccount, authMode: mode };
    const scope = outboxScopeKey(webConfig.apiBaseUrl, mode, account.userId);
    const at = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(at);

    const original = render(<AuthProvider authMode={authMode} initialSession={account}><Desk /></AuthProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled());
    original.unmount();
    expect(signOutGeneration(scope)).toBe(1);

    for (const signOutGeneration of [undefined, 0]) {
      storage.setItem(key, JSON.stringify({ ...account, signedInAt: at, signOutGeneration }));
      const restored = render(<AuthProvider authMode={authMode}><Desk /></AuthProvider>);
      expect(screen.queryByText(account.userId)).not.toBeInTheDocument();
      expect(storage.getItem(key)).toBeNull();
      restored.unmount();
    }

    function SignIn() {
      const { login, session } = useAuth();
      return session ? <p>{session.userId}</p> : <button onClick={() => login(account)}>New sign-in</button>;
    }
    const fresh = render(<AuthProvider authMode={authMode}><SignIn /></AuthProvider>);
    vi.mocked(Date.now).mockReturnValue(at - 60_000);
    sessionStorage.setItem(POST_LOGOUT_REDIRECT_KEY, "fictional-stale-marker");
    fireEvent.click(screen.getByRole("button", { name: "New sign-in" }));
    expect(screen.getByText(account.userId)).toBeInTheDocument();
    expect(JSON.parse(storage.getItem(key)!)).toMatchObject({ signedInAt: at - 60_000, signOutGeneration: 1 });
    expect(signOutGeneration(scope)).toBe(1);
    if (mode === "oidc") expect(sessionStorage.getItem(POST_LOGOUT_REDIRECT_KEY)).toBeNull();
    fresh.unmount();
    render(<AuthProvider authMode={authMode}><Desk /></AuthProvider>);
    expect(screen.getByText(account.userId)).toBeInTheDocument();
  });

  it("restores a different account despite a legacy timestamp marker", () => {
    const at = Date.now();
    const scope = outboxScopeKey(webConfig.apiBaseUrl, "oidc", firstAccount.userId);
    localStorage.setItem(`ccm.auth.signed-out:${scope}`, String(at));
    const other = { ...firstAccount, userId: "synthetic-staff-b", signedInAt: at - 1 };
    sessionStorage.setItem(sessionKey, JSON.stringify(other));
    const restored = render(<AuthProvider authMode="oidc"><Desk /></AuthProvider>);
    expect(screen.getByText(other.userId)).toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).toEqual(other);
    restored.unmount();
    sessionStorage.setItem(sessionKey, JSON.stringify({ ...firstAccount, signedInAt: at - 1 }));
    const blocked = render(<AuthProvider authMode="oidc"><Desk /></AuthProvider>);
    expect(screen.queryByText(firstAccount.userId)).not.toBeInTheDocument();
    blocked.unmount();
  });

  it("prunes expired marker timestamps and retains the generation even after a backward clock step", async () => {
    const now = Date.now();
    const old = now - RESTORED_SESSION_MAX_AGE_MS;
    const scope = outboxScopeKey(webConfig.apiBaseUrl, "oidc", firstAccount.userId);
    const clock = vi.spyOn(Date, "now").mockReturnValue(old);
    await recordSignOut(scope);
    clock.mockReturnValue(now);
    await recordSignOut("fictional-other-scope");
    expect(JSON.parse(localStorage.getItem(`ccm.auth.signed-out:${scope}`)!)).toEqual({ generation: 1 });

    clock.mockReturnValue(old - 5_000);
    for (const signOutGeneration of [undefined, 0]) {
      sessionStorage.setItem(sessionKey, JSON.stringify({ ...firstAccount, signedInAt: old, signOutGeneration }));
      const restored = render(<AuthProvider authMode="oidc"><Desk /></AuthProvider>);
      expect(screen.queryByText(firstAccount.userId)).not.toBeInTheDocument();
      restored.unmount();
    }
    const other = { ...firstAccount, userId: "synthetic-staff-b", signedInAt: old - 1 };
    sessionStorage.setItem(sessionKey, JSON.stringify(other));
    render(<AuthProvider authMode="oidc"><Desk /></AuthProvider>);
    expect(screen.getByText(other.userId)).toBeInTheDocument();
  });

  it("keeps the sign-in time, credential reader and mounted state on renewal", () => {
    function RenewingDesk() {
      const { getSession, updateSession } = useAuth();
      const [initialReader] = useState(() => getSession);
      const [draft, setDraft] = useState("");
      return <>
        <input aria-label="Draft" value={draft} onChange={(event) => setDraft(event.target.value)} />
        <button onClick={() => updateSession({ ...firstAccount, accessToken: "renewed-fictional-token" })}>Renew</button>
        <p>{initialReader()?.accessToken}</p>
      </>;
    }
    const at = Date.now() - 5_000;
    sessionStorage.setItem(sessionKey, JSON.stringify({ ...firstAccount, signedInAt: at, signOutGeneration: 0 }));
    render(<AuthProvider authMode="oidc"><RenewingDesk /></AuthProvider>);
    fireEvent.change(screen.getByRole("textbox", { name: "Draft" }), { target: { value: "Fictional draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Renew" }));
    expect(screen.getByText("renewed-fictional-token")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Draft" })).toHaveValue("Fictional draft");
    expect(JSON.parse(sessionStorage.getItem(sessionKey)!)).toMatchObject({
      signedInAt: at,
      signOutGeneration: 0,
      accessToken: "renewed-fictional-token"
    });
  });

  it("still limits restore age to 30 days with no sign-out marker", () => {
    const signedInAt = Date.now() - RESTORED_SESSION_MAX_AGE_MS;
    sessionStorage.setItem(sessionKey, JSON.stringify({ ...firstAccount, signedInAt, signOutGeneration: 0 }));
    render(<AuthProvider authMode="oidc"><Desk /></AuthProvider>);
    expect(screen.queryByText(firstAccount.userId)).not.toBeInTheDocument();
  });

  it.each(["visibilitychange", "pageshow", "renewal"] as const)("rejects a missed sign-out on %s despite a backward clock step", async (trigger) => {
    let readCredentials: (() => Session | null) | undefined;
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
    render(<AuthProvider authMode="oidc" initialSession={firstAccount}><Desk capture={read => { readCredentials = read; }} /></AuthProvider>);
    clock.mockReturnValue(Date.now() - 60_000);
    await recordSignOut(outboxScopeKey(webConfig.apiBaseUrl, "oidc", firstAccount.userId));
    expect(readCredentials?.()).toBeNull();

    if (trigger === "renewal") fireEvent.click(screen.getByRole("button", { name: "Renew" }));
    else act(() => (trigger === "pageshow" ? window : document).dispatchEvent(new Event(trigger)));
    expect(screen.getByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
  });

  it("fails closed and clears the OIDC user when localStorage cannot be read on a fresh mount", async () => {
    await installOidcUser();
    const oidcUserKey = `oidc.user:${issuer}:synthetic-desk`;
    expect(sessionStorage.getItem(oidcUserKey)).not.toBeNull();
    vi.resetModules();
    const { defaultOidcHandlers: freshHandlers } = await import("../auth/oidc");
    sessionStorage.setItem(sessionKey, JSON.stringify(firstAccount));
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("Storage blocked"); });
    render(<AuthProvider authMode="oidc" onOidcLogout={freshHandlers.signOut}><Desk /></AuthProvider>);
    expect(screen.queryByText(firstAccount.userId)).not.toBeInTheDocument();
    expect(sessionStorage.getItem(sessionKey)).toBeNull();
    await waitFor(() => expect(sessionStorage.getItem(oidcUserKey)).toBeNull());
  });

  it("warns if the generation cannot be saved and still signs out locally", async () => {
    const request = vi.fn<OidcHandlers["signOut"]>().mockResolvedValue(undefined);
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (this === localStorage) throw new Error("Storage blocked");
      setItem.call(this, key, value);
    });
    sessionStorage.setItem(sessionKey, JSON.stringify(firstAccount));
    render(<AuthProvider authMode="oidc" initialSession={firstAccount} onOidcLogout={request}><Desk /></AuthProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText(/Sign-out could not be saved/)).toBeInTheDocument();
    expect(sessionStorage.getItem(sessionKey)).toBeNull();
    expect(request).toHaveBeenCalledWith({ session: firstAccount, endProviderSession: true, signOutCouldNotBeSaved: true });
  });

  it("warns about the known legacy queue when the v2 queue is empty", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const signOut = vi.fn();
    await confirmSignOut(false, {
      scopeKey: "synthetic-scope",
      count: async () => 0,
      enqueue: vi.fn(),
      listQueued: vi.fn(),
      remove: vi.fn()
    }, 1, () => true, signOut);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Your queued cases will stay in this browser"));
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each(["BroadcastChannel", "storage"] as const)("signs out only matching tabs through %s and redirects only the initiating tab", async (transport) => {
    if (transport === "storage") vi.stubGlobal("BroadcastChannel", undefined);
    const request = vi.fn<OidcHandlers["signOut"]>().mockResolvedValue(undefined);
    const peerRequest = vi.fn<OidcHandlers["signOut"]>().mockResolvedValue(undefined);
    const differentRequest = vi.fn<OidcHandlers["signOut"]>().mockResolvedValue(undefined);
    const different = { ...firstAccount, userId: "synthetic-staff-b" };
    let readPeerCredentials: (() => Session | null) | undefined;

    const source = render(<AuthProvider authMode="oidc" initialSession={firstAccount} onOidcLogout={request}><Desk /></AuthProvider>);
    const peer = render(<AuthProvider authMode="oidc" initialSession={firstAccount} onOidcLogout={peerRequest}>
      <Desk capture={(read) => { readPeerCredentials ??= read; }} />
    </AuthProvider>);
    const sameAccountLocked = render(<AuthProvider authMode="oidc" initialSession={firstAccount} onOidcLogout={peerRequest}><Desk /></AuthProvider>);
    const other = render(<AuthProvider authMode="oidc" initialSession={different} onOidcLogout={differentRequest}><Desk /></AuthProvider>);
    expect(readPeerCredentials?.()).toBe(firstAccount);
    fireEvent.click(within(sameAccountLocked.container).getByRole("button", { name: "Lock desk" }));

    const setItem = vi.spyOn(Storage.prototype, "setItem");
    fireEvent.click(within(source.container).getByRole("button", { name: "Sign out" }));
    if (transport === "storage") {
      const [key, newValue] = setItem.mock.calls.find(([key]) => key.startsWith("ccm.auth.signed-out:"))!;
      act(() => window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: localStorage })));
    }

    expect(await within(peer.container).findByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
    expect(within(sameAccountLocked.container).getByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
    expect(readPeerCredentials?.()).toBeNull();
    expect(within(other.container).getByText(different.userId)).toBeInTheDocument();
    expect(request).toHaveBeenCalledExactlyOnceWith({ session: firstAccount, endProviderSession: true });
    expect(peerRequest).toHaveBeenCalledTimes(2);
    expect(peerRequest).toHaveBeenCalledWith({ session: firstAccount, endProviderSession: false });
    expect(differentRequest).not.toHaveBeenCalled();
  });

  it.each(["BroadcastChannel", "storage"] as const)("honors a sign-out signal already in flight on %s after a fresh sign-in", async (transport) => {
    const scope = outboxScopeKey(webConfig.apiBaseUrl, "oidc", firstAccount.userId);
    const key = `ccm.auth.signed-out:${scope}`;
    await recordSignOut(scope);
    render(<AuthProvider authMode="oidc" initialSession={firstAccount}><Desk /></AuthProvider>);
    expect(screen.getByText(firstAccount.userId)).toBeInTheDocument();
    if (transport === "storage") {
      act(() => window.dispatchEvent(new StorageEvent("storage", { key, newValue: localStorage.getItem(key), storageArea: localStorage })));
    } else {
      const sender = new TestChannel("ccm.auth.sign-out");
      sender.postMessage([scope, 2]);
      sender.close();
    }
    expect(await screen.findByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
  });
});
