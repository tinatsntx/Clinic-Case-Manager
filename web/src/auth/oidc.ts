import { UserManager, WebStorageStateStore, type User } from "oidc-client-ts";
import { webConfig } from "../config";

export interface OidcLoginResult {
  accessToken: string;
  userId: string;
  email?: string;
  expiresAt?: number;
}

export interface OidcHandlers {
  signIn(): Promise<void>;
  completeSignIn(): Promise<OidcLoginResult>;
  completeCallback?(): Promise<OidcLoginResult | undefined>;
  signOut(): Promise<void>;
  subscribeToRenewal?(
    accessToken: string,
    onRenewed: (result: OidcLoginResult) => void,
    onSessionLost: () => void
  ): () => void;
}

let userManager: UserManager | null = null;

function getUserManager(): UserManager {
  if (userManager) {
    return userManager;
  }
  userManager = new UserManager({
    authority: webConfig.oidc.authority,
    client_id: webConfig.oidc.clientId,
    redirect_uri: webConfig.oidc.redirectUri,
    response_type: "code",
    scope: webConfig.oidc.scope,
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    extraQueryParams: webConfig.oidc.audience ? { audience: webConfig.oidc.audience } : undefined
  });
  return userManager;
}

function resultFromUser(user: User): OidcLoginResult {
  return {
    accessToken: user.access_token,
    userId: typeof user.profile.sub === "string" ? user.profile.sub : "oidc-user",
    email: typeof user.profile.email === "string" ? user.profile.email : undefined,
    expiresAt: user.expires_at
  };
}

export const defaultOidcHandlers: OidcHandlers = {
  async signIn() {
    await getUserManager().signinRedirect();
  },
  async completeSignIn() {
    const user = await getUserManager().signinRedirectCallback();
    return resultFromUser(user);
  },
  async completeCallback() {
    const user = await getUserManager().signinCallback();
    return user && resultFromUser(user);
  },
  async signOut() {
    await getUserManager().removeUser();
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
          onSessionLost();
          return;
        }
        onRenewed(resultFromUser(user));
      }),
      manager.events.addSilentRenewError(onSessionLost),
      manager.events.addUserUnloaded(onSessionLost),
      manager.events.addAccessTokenExpired(onSessionLost)
    ];

    return () => {
      subscribed = false;
      unsubscribe.forEach((remove) => remove());
    };
  }
};
