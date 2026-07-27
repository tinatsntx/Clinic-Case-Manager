import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";

describe("public URL routing", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("preserves an unauthenticated CaseProof deep link through sign-in start", async () => {
    const signIn = vi.fn().mockResolvedValue(undefined);
    window.history.replaceState({}, "", "/caseproof/reference");

    render(
      <App
        initialSession={null}
        authOptions={{
          authMode: "oidc",
          devAuthEnabled: false,
          oidcHandlers: { signIn, completeSignIn: vi.fn(), signOut: vi.fn() }
        }}
      />
    );

    expect(screen.getByRole("heading", {
      name: "Track every lab case and catch missing information before it ships."
    })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("ccm.auth.return-path")).toBe("/caseproof/reference");
  });

  it("responds to browser history events for public routes", async () => {
    render(
      <App
        initialSession={null}
        authOptions={{
          authMode: "oidc",
          devAuthEnabled: false,
          oidcHandlers: { signIn: vi.fn(), completeSignIn: vi.fn(), signOut: vi.fn() }
        }}
      />
    );

    act(() => {
      window.history.pushState({}, "", "/privacy");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByRole("heading", { name: "Privacy notice" })).toBeInTheDocument();

    act(() => {
      window.history.pushState({}, "", "/security");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByRole("heading", { name: "Security at a glance" })).toBeInTheDocument();
  });
});
