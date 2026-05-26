import { LogIn } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../auth/AuthContext";
import type { Role, WebAuthMode } from "../types";

export function LoginPage({
  devAuthEnabled,
  authMode,
  onOidcSignIn,
  authError
}: {
  devAuthEnabled: boolean;
  authMode: WebAuthMode;
  onOidcSignIn: () => Promise<void>;
  authError?: string | null;
}) {
  const { login } = useAuth();
  const [userId, setUserId] = useState("synthetic-operator");
  const [role, setRole] = useState<Role>("operator");
  const [apiToken, setApiToken] = useState("");
  const tokenModeIsDev = devAuthEnabled;

  if (authMode === "oidc") {
    return (
      <main className="login-page">
        <section className="login-panel">
          <div className="login-heading">
            <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" />
            <div>
              <h1>Clinic Case Manager</h1>
              <p>Staff sign-in</p>
            </div>
          </div>
          {authError ? <div className="error-banner">{authError}</div> : null}
          <button className="primary-button" onClick={() => void onOidcSignIn()}>
            <LogIn size={18} /> Sign in
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-heading">
          <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" />
          <div>
            <h1>Clinic Case Manager</h1>
            <p>{devAuthEnabled ? "Local dev access" : "Synthetic staging token"}</p>
          </div>
        </div>
        {authError ? <div className="error-banner">{authError}</div> : null}
        {tokenModeIsDev ? (
          <>
            <label>
              User
              <input value={userId} onChange={(event) => setUserId(event.target.value)} />
            </label>
            <label>
              Role
              <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
                <option value="viewer">viewer</option>
                <option value="operator">operator</option>
                <option value="admin">admin</option>
              </select>
            </label>
          </>
        ) : (
          <div className="auth-note">
            <span>Actor and role are configured on the backend.</span>
          </div>
        )}
        {!devAuthEnabled ? (
          <label>
            API token
            <input type="password" value={apiToken} onChange={(event) => setApiToken(event.target.value)} />
          </label>
        ) : null}
        <button
          className="primary-button"
          onClick={() =>
            login({
              userId: tokenModeIsDev ? userId : "server-configured",
              role: tokenModeIsDev ? role : "viewer",
              apiToken: apiToken || undefined,
              authMode: tokenModeIsDev ? "dev" : "token",
              backendVerified: false
            })
          }
        >
          <LogIn size={18} /> Enter dashboard
        </button>
      </section>
    </main>
  );
}
