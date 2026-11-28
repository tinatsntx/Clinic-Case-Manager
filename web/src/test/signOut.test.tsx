import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { User, UserManager, type NavigateParams, type UserManagerSettings } from "oidc-client-ts";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_RETURN_PATH_KEY, AuthProvider, useAuth } from "../auth/AuthContext";
import { defaultOidcHandlers, type OidcHandlers } from "../auth/oidc";
import { webConfig } from "../config";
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
  const { session, getSession, signOut, lockSession } = useAuth();
  useEffect(() => { capture?.(getSession); }, [capture, getSession]);
  if (session) {
    return <>
      <p>{session.userId}</p>
      <button onClick={signOut}>Sign out</button>
      <button onClick={() => lockSession(session, "deadline")}>Lock desk</button>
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
    expect(navigate).toHaveBeenCalledTimes(failure === "missing endpoint" ? 0 : 1);
  });

  it("renders the provider return screen without restoring a previous desk session", () => {
    window.history.replaceState({}, "", "/signed-out");
    sessionStorage.setItem(sessionKey, JSON.stringify(firstAccount));
    sessionStorage.setItem(AUTH_RETURN_PATH_KEY, "/cases/fictional-case");

    render(<AuthProvider authMode="oidc"><Desk /></AuthProvider>);

    expect(screen.getByRole("heading", { name: "You are signed out" })).toBeInTheDocument();
    expect(screen.queryByText(firstAccount.userId)).not.toBeInTheDocument();
    expect(sessionStorage.getItem(sessionKey)).toBeNull();
    expect(sessionStorage.getItem(AUTH_RETURN_PATH_KEY)).toBeNull();
    expect(window.location.pathname).toBe("/");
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
      const [key, newValue] = setItem.mock.calls.find(([key]) => key === "ccm.auth.sign-out")!;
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
});
