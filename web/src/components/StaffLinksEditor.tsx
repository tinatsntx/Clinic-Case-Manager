import { useEffect, useState } from "react";
import { ApiError, isWritesPaused, type ApiClient, type StaffLink, type StaffLinkEdit } from "../api/client";
import type { DoctorContactEnvelope } from "../types";
import { FailureMessage, staffFailure, type StaffFailure } from "./SupportReference";

type Draft = StaffLinkEdit & { loginKey: string; version: number };

const emptyDraft: Draft = { loginKey: "", doctorContactId: null, active: true, version: 0 };

const refusalMessages: Record<string, string> = {
  self_deactivation: "You can’t deactivate your own login.",
  last_active_admin: "The clinic must keep at least one active admin.",
  protected_login: "This clinic login can’t be deactivated.",
  invalid_doctor_contact: "Choose a doctor contact that is still available.",
  invalid_params: "Enter a valid clinic login key.",
  unsupported_login_key: "This login key can’t be edited in the web app."
};

export function StaffLinksEditor({ apiClient, contacts, writesPaused }: {
  apiClient: ApiClient;
  contacts: DoctorContactEnvelope[] | null;
  writesPaused: boolean;
}) {
  const [links, setLinks] = useState<StaffLink[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [failure, setFailure] = useState<StaffFailure | null>(null);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const doctors = new Map((contacts ?? []).filter((item) => item.sync.deletedAt === null)
    .map(({ record }) => [record.id, record.doctorDisplayName]));

  useEffect(() => {
    const controller = new AbortController();
    void apiClient.listStaffLinks?.(controller.signal).then(
      (items) => { if (!controller.signal.aborted) setLinks(items); },
      (error) => {
        if (!controller.signal.aborted) setFailure(staffFailure("Could not load staff links.", error));
      }
    );
    return () => controller.abort();
  }, [apiClient]);

  async function reload() {
    if (!apiClient.listStaffLinks) return;
    setBusy(true);
    setFailure(null);
    try {
      const latest = await apiClient.listStaffLinks();
      setLinks(latest);
      if (draft) {
        const current = latest?.find((link) => link.loginKey === draft.loginKey);
        setDraft(current ?? { ...emptyDraft, loginKey: draft.loginKey });
      }
      setConflict(false);
    } catch (error) {
      setFailure(staffFailure("Could not reload staff links.", error));
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft(attempt: Draft) {
    if (!apiClient.saveStaffLink) return;
    setBusy(true);
    setFailure(null);
    const { loginKey, doctorContactId, active, version } = attempt;
    try {
      const saved = await apiClient.saveStaffLink(loginKey, { doctorContactId, active }, version);
      setLinks((current) => current?.some((link) => link.loginKey === saved.loginKey)
        ? current.map((link) => link.loginKey === saved.loginKey ? saved : link)
        : [...(current ?? []), saved]);
      setDraft(null);
    } catch (error) {
      const code = error instanceof ApiError && error.body && typeof error.body === "object" && "error" in error.body
        ? error.body.error : undefined;
      if (error instanceof ApiError && error.status === 409 && code === "version_conflict") {
        setConflict(true);
      } else {
        const refusal = typeof code === "string" && Object.hasOwn(refusalMessages, code) ? refusalMessages[code] : undefined;
        setFailure(staffFailure(
          refusal ?? (isWritesPaused(error) ? "Staff link changes are paused." : "Could not save the staff link."), error
        ));
      }
    } finally {
      setBusy(false);
    }
  }

  if (!links && !failure && !busy) return null;
  return (
    <section className="content-band" aria-label="Staff links">
      <div className="section-heading">
        <h2>Staff links</h2>
        {links && !draft ? (
          <button type="button" onClick={() => {
            setFailure(null);
            setDraft(emptyDraft);
          }}>Add staff link</button>
        ) : null}
      </div>
      {failure ? <div className="error-banner" role="alert"><FailureMessage failure={failure} /></div> : null}
      {draft && links ? (
        <form aria-label="Edit staff link" onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !conflict && !writesPaused && draft.loginKey.trim()) void saveDraft(draft);
        }}>
          {conflict ? (
            <div className="conflict-panel" role="alert">
              <span>This staff link changed. Your attempted values are shown below.</span>
              <button type="button" disabled={busy} onClick={() => void reload()}>Reload latest</button>
            </div>
          ) : null}
          <fieldset className="form-grid" disabled={busy}>
            <label>Login key<input required maxLength={160} readOnly={draft.version > 0} value={draft.loginKey}
              onChange={(event) => setDraft({ ...draft, loginKey: event.target.value })} /></label>
            <label>Linked doctor<select value={draft.doctorContactId ?? ""}
              onChange={(event) => setDraft({ ...draft, doctorContactId: event.target.value || null })}>
              <option value="">No doctor linked</option>
              {draft.doctorContactId && !doctors.has(draft.doctorContactId) ? (
                <option value={draft.doctorContactId}>Doctor contact unavailable</option>
              ) : null}
              {[...doctors].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            <label className="checkbox-row"><input type="checkbox" checked={draft.active}
              onChange={(event) => setDraft({ ...draft, active: event.target.checked })} /> Active</label>
          </fieldset>
          <div className="form-actions">
            <button type="button" disabled={busy} onClick={() => {
              setDraft(null);
              setConflict(false);
              setFailure(null);
            }}>Cancel</button>
            <button type="submit" className="primary-button" disabled={busy || conflict || writesPaused}>Save staff link</button>
          </div>
        </form>
      ) : null}
      {links?.length ? (
        <div className="table-scroll">
          <table>
            <thead><tr><th scope="col">Login key</th><th scope="col">Linked doctor</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
            <tbody>
              {links.map((link) => (
                <tr key={link.loginKey}>
                  <td>{link.loginKey}</td>
                  <td>{link.doctorContactId ? doctors.get(link.doctorContactId) ?? "Doctor contact unavailable" : "No doctor linked"}</td>
                  <td>{link.active ? "Active" : "Inactive"}</td>
                  <td><button type="button" disabled={busy || draft !== null} aria-label={`Edit staff link ${link.loginKey}`}
                    onClick={() => { setDraft(link); setFailure(null); }}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : links ? <p>No staff links yet.</p> : (
        <button type="button" disabled={busy} onClick={() => void reload()}>Retry loading staff links</button>
      )}
    </section>
  );
}
