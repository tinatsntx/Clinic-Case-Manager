import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { ApiError } from "../api/client";
import { signOutGeneration } from "../auth/signOutChannel";
import { webConfig } from "../config";
import { outboxScopeKey } from "../offline/outboxScope";

// Token mode signs in with a placeholder account until the backend names the actor.
const actorId = "fictional-token-actor";
const scope = outboxScopeKey(webConfig.apiBaseUrl, "token", actorId);
const storedSessionKey = "clinic-case-manager-web-token-session";

function markSignedOut(generation: number) {
  localStorage.setItem(`ccm.auth.signed-out:${scope}`, JSON.stringify({ generation, recordedAt: Date.now() }));
}

function tokenApi() {
  const me = vi.fn(async () => ({ id: actorId, role: "operator", authMode: "token" }));
  const api = new Proxy({ me } as Record<string, unknown>, {
    get(target, key) {
      return key in target ? target[key as string] : vi.fn(async () => { throw new Error(`unused ${String(key)}`); });
    }
  });
  return { api: api as never, me };
}

function renderTokenApp() {
  const { api, me } = tokenApi();
  render(<App apiClient={api} initialSession={null} authOptions={{ authMode: "token", devAuthEnabled: false }} />);
  return me;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

describe("token-mode sign-in after an earlier sign-out", () => {
  it("requires a token for an undated restored session with no shared activity", async () => {
    localStorage.setItem(storedSessionKey, JSON.stringify({
      userId: actorId, role: "operator", authMode: "token", apiToken: "fictional-previous-token"
    }));
    const { api, me } = tokenApi();
    render(<App apiClient={api} authOptions={{ authMode: "token", devAuthEnabled: false }} />);

    expect(screen.getByText("Locked after 10 minutes without activity. Sign in again to continue.")).toBeInTheDocument();
    expect(screen.getByLabelText("API token")).toHaveValue("");
    expect(me).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("API token"), { target: { value: "fictional-fresh-token" } });
    fireEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
    expect(await screen.findByTitle("Sign out")).toBeInTheDocument();
  });

  it("keeps the locked desk's sign-in when a different, deactivated login is refused", async () => {
    localStorage.setItem(storedSessionKey, JSON.stringify({
      userId: actorId, role: "operator", authMode: "token", apiToken: "fictional-previous-token"
    }));
    const me = vi.fn(async () => { throw new ApiError(403, { error: "staff_link_inactive" }); });
    const api = new Proxy({ me } as Record<string, unknown>, {
      get(target, key) {
        return key in target ? target[key as string] : vi.fn(async () => { throw new Error(`unused ${String(key)}`); });
      }
    });
    render(<App apiClient={api as never} authOptions={{ authMode: "token", devAuthEnabled: false }} />);
    expect(screen.getByText("Locked after 10 minutes without activity. Sign in again to continue.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("API token"), { target: { value: "fictional-other-token" } });
    fireEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));

    expect(await screen.findByText("Your access has been turned off by the clinic admin")).toBeInTheDocument();
    expect(screen.getByLabelText("API token")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Enter dashboard/ })).toBeInTheDocument();
  });

  it("opens the desk on a fresh sign-in and stamps the verified account's generation", async () => {
    markSignedOut(1);
    expect(signOutGeneration(scope)).toBe(1);
    const me = renderTokenApp();

    fireEvent.change(screen.getByLabelText("API token"), { target: { value: "fictional-token" } });
    fireEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));

    await waitFor(() => expect(me).toHaveBeenCalled());
    expect(await screen.findByTitle("Sign out")).toBeInTheDocument();
    expect(screen.queryByText("You are signed out")).not.toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem(storedSessionKey) ?? "null");
    expect(stored).toMatchObject({ userId: actorId, signOutGeneration: 1 });
  });

  it("still refuses a stored token session from before a later sign-out", async () => {
    markSignedOut(1);
    renderTokenApp();
    fireEvent.change(screen.getByLabelText("API token"), { target: { value: "fictional-token" } });
    fireEvent.click(screen.getByRole("button", { name: /Enter dashboard/ }));
    expect(await screen.findByTitle("Sign out")).toBeInTheDocument();
    const stored = localStorage.getItem(storedSessionKey);
    expect(stored).toBeTruthy();
    cleanup();

    // Another tab signs this account out again; the stored record is now stale.
    localStorage.setItem(storedSessionKey, stored!);
    markSignedOut(2);
    renderTokenApp();

    expect(await screen.findByRole("button", { name: /Enter dashboard/ })).toBeInTheDocument();
    expect(screen.queryByTitle("Sign out")).not.toBeInTheDocument();
  });
});
