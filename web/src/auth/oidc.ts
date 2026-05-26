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
  signOut(): Promise<void>;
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
  async signOut() {
    await getUserManager().removeUser();
  }
};
