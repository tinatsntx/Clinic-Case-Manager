import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthContext";
import { LoginPage } from "../pages/LoginPage";
import { PublicPolicyPage } from "../pages/PublicPolicyPage";

describe("public product and trust surface", () => {
  it("explains the product and keeps staff sign-in one click away", () => {
    render(
      <AuthProvider initialSession={null} authMode="oidc">
        <LoginPage
          devAuthEnabled={false}
          authMode="oidc"
          onOidcSignIn={vi.fn().mockResolvedValue(undefined)}
        />
      </AuthProvider>
    );

    expect(
      screen.getByRole("heading", {
        name: "Track every lab case and catch missing information before it ships."
      })
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /sample caseproof packet-readiness checklist/iu })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See how it works" })).toHaveAttribute("href", "#how-it-works");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByText(/HIPAA compliant|certified/iu)).not.toBeInTheDocument();
  });

  it.each(["privacy", "terms", "security"] as const)("renders the %s page unauthenticated", (kind) => {
    render(<PublicPolicyPage kind={kind} />);
    expect(screen.getByText("Template — owner/legal review required")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Legal" })).toBeInTheDocument();
  });
});
