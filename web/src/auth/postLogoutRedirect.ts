export const POST_LOGOUT_REDIRECT_KEY = "ccm.auth.post-logout-redirect";
export const POST_LOGOUT_REDIRECT_MAX_AGE_MS = 10 * 60 * 1000;

export function clearPostLogoutRedirect() {
  try {
    window.sessionStorage.removeItem(POST_LOGOUT_REDIRECT_KEY);
  } catch {
    // Signing in can proceed when this marker cannot be cleared.
  }
}
