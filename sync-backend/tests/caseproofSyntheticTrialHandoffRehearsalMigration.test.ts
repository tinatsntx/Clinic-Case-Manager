import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve(
    process.cwd(),
    "src",
    "db",
    "migrations",
    "027_caseproof_synthetic_trial_handoff_rehearsals.sql"
  ),
  "utf8"
);

describe("CaseProof synthetic trial handoff rehearsal migration", () => {
  it("creates packet-scoped current state and an append-only transition ledger", () => {
    expect(sql).toContain(
      "CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_handoff_rehearsals"
    );
    expect(sql).toContain(
      "CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_handoff_rehearsal_events"
    );
    expect(sql).toContain("PRIMARY KEY (workspace_id, user_id, summary_id)");
    expect(sql).toContain(
      "UNIQUE (workspace_id, user_id, summary_id, revision)"
    );
    expect(sql).not.toMatch(/UPDATE\s+caseproof_synthetic_trial_handoff_rehearsal_events/iu);
    expect(sql).not.toMatch(/DELETE\s+FROM\s+caseproof_synthetic_trial_handoff_rehearsal_events/iu);
    expect(sql).toContain("CREATE TRIGGER caseproof_handoff_event_insert_guard");
    expect(sql).toContain("BEFORE INSERT ON public.caseproof_synthetic_trial_handoff_rehearsal_events");
    expect(sql).toContain("CREATE TRIGGER caseproof_handoff_event_append_only");
    expect(sql).toContain(
      "BEFORE UPDATE OR DELETE ON public.caseproof_synthetic_trial_handoff_rehearsal_events"
    );
    expect(sql).toContain("CREATE TRIGGER caseproof_handoff_event_no_truncate");
    expect(sql).toContain(
      "BEFORE TRUNCATE ON public.caseproof_synthetic_trial_handoff_rehearsal_events"
    );
  });

  it("binds state and events to the same synthetic workspace, packet, and lab", () => {
    expect(sql).toContain("FOREIGN KEY (workspace_id, account_kind, synthetic)");
    expect(sql).toContain("REFERENCES caseproof_accounts (id, kind, synthetic)");
    expect(sql).toContain("FOREIGN KEY (workspace_id, summary_id)");
    expect(sql).toContain(
      "REFERENCES caseproof_synthetic_trial_case_summaries (workspace_id, summary_id)"
    );
    expect(sql).toContain(
      "FOREIGN KEY (lab_directory_entry_id, workspace_id, synthetic)"
    );
    expect(sql).toContain(
      "REFERENCES caseproof_lab_directory_entries (id, created_by_account_id, synthetic)"
    );
    expect(sql).toContain("CHECK (account_kind = 'demo')");
    expect(sql).toContain("CHECK (synthetic = TRUE)");
  });

  it("allows only the two monotonic metadata-only rehearsal transitions", () => {
    expect(sql).toContain("state IN ('rehearsal_prepared', 'rehearsal_recorded')");
    expect(sql).toContain("from_state IN ('not_started', 'rehearsal_prepared')");
    expect(sql).toContain("to_state IN ('rehearsal_prepared', 'rehearsal_recorded')");
    expect(sql).toContain("from_state = 'not_started'");
    expect(sql).toContain("to_state = 'rehearsal_prepared'");
    expect(sql).toContain("from_state = 'rehearsal_prepared'");
    expect(sql).toContain("to_state = 'rehearsal_recorded'");
    expect(sql).toContain("follow_up_required boolean NOT NULL");
    expect(sql).toContain("current_rehearsal.state IS DISTINCT FROM NEW.to_state");
    expect(sql).toContain("current_rehearsal.revision IS DISTINCT FROM NEW.revision");
    expect(sql).toContain("FOR UPDATE");
    expect(sql).toContain("previous_event.revision = 1");

    for (const forbiddenColumn of [
      "recipient",
      "address",
      "delivery",
      "approval",
      "send_status",
      "sent_at",
      "payload",
      "content",
      "notes",
      "comments",
      "patient",
      "provider",
      "attachment"
    ]) {
      expect(sql.toLowerCase()).not.toContain(forbiddenColumn);
    }
  });
});
