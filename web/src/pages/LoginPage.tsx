import { LogIn } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../auth/AuthContext";
import type { Role } from "../types";

export function LoginPage({ devAuthEnabled }: { devAuthEnabled: boolean }) {
  const { login } = useAuth();
  const [userId, setUserId] = useState("synthetic-operator");
  const [role, setRole] = useState<Role>("operator");
  const [apiToken, setApiToken] = useState("");

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-heading">
          <div className="brand-mark">CCM</div>
          <div>
            <h1>Clinic Case Manager</h1>
            <p>{devAuthEnabled ? "Local dev access" : "Production access"}</p>
          </div>
        </div>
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
        {!devAuthEnabled ? (
          <label>
            API token
            <input type="password" value={apiToken} onChange={(event) => setApiToken(event.target.value)} />
          </label>
        ) : null}
        <button className="primary-button" onClick={() => login({ userId, role, apiToken: apiToken || undefined })}>
          <LogIn size={18} /> Enter dashboard
        </button>
      </section>
    </main>
  );
}
