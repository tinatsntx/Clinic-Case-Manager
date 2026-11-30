import { UserManager, WebStorageStateStore, type User } from "oidc-client-ts";
import type { SessionLockReason } from "./AuthContext";
import { clearPostLogoutRedirect, POST_LOGOUT_REDIRECT_KEY } from "./postLogoutRedirect";
import { pendingReauthentication, type ReauthenticationState } from "./reauthentication";
import { webConfig } from "../config";
import type { OidcIdentity, Session } from "../types";

export interface OidcLoginResult {
  accessToken: string;
  userId: string;
  email?: string;
  loginHint?: string;
  expiresAt?: number;
  identity?: OidcIdentity;
  matchesPreviousIdentity?: boolean;
  reauthentication?: ReauthenticationState;
}

export interface OidcSignOutRequest {
  session: Session;
  endProviderSession: boolean;
  signOutCouldNotBeSaved?: boolean;
}

export interface OidcHandlers {
  signIn(options?: { prompt: "login" }): Promise<void>;
  clearStoredUser?(): Promise<void>;
  reauthenticate?(previous: Session, allowAccountSwitch?: boolean): Promise<OidcLoginResult | null>;
  completeSignIn(): Promise<OidcLoginResult>;
  completeCallback?(): Promise<OidcLoginResult | undefined>;
  signOut(request?: OidcSignOutRequest): Promise<void>;
  subscribeToRenewal?(
    accessToken: string,
    onRenewed: (result: OidcLoginResult) => void,
    onSessionLost: (reason: SessionLockReason) => void
  ): () => void;
}

let userManager: UserManager | null = null;
const recoveredIdentities = new WeakMap<Session, OidcIdentity>();

function createUserManager(stateStore?: WebStorageStateStore): UserManager {
  return new UserManager({
    authority: webConfig.oidc.authority,
    client_id: webConfig.oidc.clientId,
    redirect_uri: webConfig.oidc.redirectUri,
    response_type: "code",
    automaticSilentRenew: false,
    scope: webConfig.oidc.scope,
    stateStore,
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    extraQueryParams: webConfig.oidc.audience ? { audience: webConfig.oidc.audience } : undefined
  });
}

function getUserManager(): UserManager {
  return userManager ??= createUserManager();
}

function identityFromUser(user: User): OidcIdentity | undefined {
  const { iss, sub } = user.profile;
  return iss && sub ? { issuer: iss, subject: sub } : undefined;
}

function resultFromUser(user: User): OidcLoginResult {
  const state = user.state as { reauthentication?: ReauthenticationState } | undefined;
  return {
    accessToken: user.access_token,
    userId: typeof user.profile.sub === "string" ? user.profile.sub : "oidc-user",
    email: typeof user.profile.email === "string" ? user.profile.email : undefined,
    loginHint: user.profile.preferred_username || user.profile.email,
    expiresAt: user.expires_at,
    identity: identityFromUser(user),
    reauthentication: state?.reauthentication
  };
}

export const defaultOidcHandlers: OidcHandlers = {
  async signIn(options) {
    clearPostLogoutRedirect();
    const reauthentication = pendingReauthentication();
    await getUserManager().signinRedirect(reauthentication
      ? { prompt: "login", state: { reauthentication } }
      : options);
  },
  async clearStoredUser() {
    await defaultOidcHandlers.signOut();
  },
  async reauthenticate(previous, allowAccountSwitch) {
    const manager = getUserManager();
    const storedUser = manager.getUser().catch(() => null);
    const popup = manager.signinPopup(allowAccountSwitch
      ? { prompt: "login select_account" }
      : { prompt: "login", login_hint: previous.oidcLoginHint ?? previous.email ?? previous.userId });
    // The backend actor ID can differ from the IdP subject. Older sessions
    // can recover the binding from the IdP user that owns the exact old token.
    const [stored, user] = await Promise.all([storedUser, popup]);
    const identity = previous.oidcIdentity ?? recoveredIdentities.get(previous) ??
      (stored && stored.access_token === previous.accessToken ? identityFromUser(stored) : undefined);
    if (identity) recoveredIdentities.set(previous, identity);
    const result = resultFromUser(user);
    const matchesPreviousIdentity = Boolean(identity &&
      result.identity?.issuer === identity.issuer && result.identity.subject === identity.subject);
    if (allowAccountSwitch) return { ...result, matchesPreviousIdentity };
    if (matchesPreviousIdentity) return result;
    await manager.removeUser();
    return null;
  },
  async completeSignIn() {
    const user = await getUserManager().signinRedirectCallback();
    return resultFromUser(user);
  },
  async completeCallback() {
    const user = await getUserManager().signinCallback();
    return user && resultFromUser(user);
  },
  async signOut(request) {
    // A rejected restore can need user cleanup before any manager exists and
    // with localStorage unavailable. Sign-out needs only this tab's storage.
    const manager = userManager ?? createUserManager(new WebStorageStateStore({ store: window.sessionStorage }));
    manager.stopSilentRenew();
    if (!request?.endProviderSession) {
      await manager.removeUser();
      return;
    }

    // Capture the hint before removing the OIDC user. The desk credentials have
    // already been revoked, and the user store is cleared even if reading fails.
    let user: User | null;
    try {
      user = await manager.getUser();
    } finally {
      await manager.removeUser();
    }
    const { session } = request;
    if (user && (session.oidcIdentity
      ? user.profile.iss !== session.oidcIdentity.issuer || user.profile.sub !== session.oidcIdentity.subject
      : session.accessToken != null && user.access_token !== session.accessToken)) {
      throw new Error("The stored OIDC user no longer owns the desk session.");
    }

    // The client discovers the endpoint and rejects when discovery has none.
    const redirectUri = new URL(webConfig.oidc.postLogoutRedirectUri, window.location.origin).href;
    window.sessionStorage.setItem(POST_LOGOUT_REDIRECT_KEY, JSON.stringify({
      redirectUri,
      recordedAt: Date.now(),
      signOutCouldNotBeSaved: request.signOutCouldNotBeSaved
    }));
    try {
      await manager.signoutRedirect({
        id_token_hint: user?.id_token,
        post_logout_redirect_uri: redirectUri,
        redirectMethod: "replace",
        extraQueryParams: {}
      });
    } catch (error) {
      clearPostLogoutRedirect();
      throw error;
    }
  },
  subscribeToRenewal(accessToken, onRenewed, onSessionLost) {
    const manager = getUserManager();
    // Capture the OIDC identity associated with the active token before a
    // renewal replaces the manager's stored user. Backend actor IDs can differ from sub.
    const currentUser = manager.getUser().catch(() => null);
    let subscribed = true;

    const unsubscribe = [
      // Both silent iframe and refresh-token sign-in raise UserLoaded on success.
      manager.events.addUserLoaded(async (user) => {
        const current = await currentUser;
        if (!subscribed) return;
        if (
          !current || current.access_token !== accessToken ||
          !current.profile.sub || !current.profile.iss ||
          current.profile.sub !== user.profile.sub || current.profile.iss !== user.profile.iss
        ) {
          onSessionLost("different-account");
          return;
        }
        onRenewed(resultFromUser(user));
      }),
      manager.events.addSilentRenewError(() => onSessionLost("oidc-session-lost")),
      manager.events.addUserUnloaded(() => onSessionLost("oidc-session-lost")),
      manager.events.addAccessTokenExpired(() => onSessionLost("deadline"))
    ];
    manager.startSilentRenew();

    return () => {
      subscribed = false;
      manager.stopSilentRenew();
      unsubscribe.forEach((remove) => remove());
    };
  }
};
