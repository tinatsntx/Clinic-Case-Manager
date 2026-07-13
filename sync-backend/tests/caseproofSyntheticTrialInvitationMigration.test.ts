import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL("../src/db/migrations/026_caseproof_synthetic_trial_invitations.sql", import.meta.url)
);

describe("CaseProof synthetic trial invitation migration", () => {
  it("persists only manual-code synthetic operator invitations with bounded hash state", () => {
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_invitations");
    expect(sql).toContain("id uuid PRIMARY KEY");
    expect(sql).toContain("claim_code_sha256 text NOT NULL CHECK (claim_code_sha256 ~ '^[0-9a-f]{64}$')");
    expect(sql).toContain("invitation_status IN ('pending', 'accepted', 'revoked')");
    expect(sql).toContain("participant_role text NOT NULL DEFAULT 'operator' CHECK (participant_role = 'operator')");
    expect(sql).toContain("delivery text NOT NULL DEFAULT 'manual_code_only' CHECK (delivery = 'manual_code_only')");
    expect(sql).toContain("public_link text NOT NULL DEFAULT 'disabled' CHECK (public_link = 'disabled')");
    expect(sql).toContain("created_by_user_id text NOT NULL");
    expect(sql).toContain("accepted_by_user_id text CHECK");
    expect(sql).toContain("FOREIGN KEY (workspace_id, account_kind, synthetic)");
    expect(sql).toContain("REFERENCES caseproof_accounts (id, kind, synthetic)");
    expect(sql).toContain("caseproof_synthetic_trial_invitations_status_shape");
    expect(sql).toContain("caseproof_synthetic_trial_invitations_workspace_active_idx");
    expect(sql).toContain("caseproof_synthetic_trial_invitations_claim_code_sha256_idx");
    expect(sql).not.toMatch(/(?:email|recipient|contact|public_link_token|upload|attachment|message_text)\s+/iu);
  });
});
