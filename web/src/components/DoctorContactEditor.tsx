import { useContext, useEffect, useRef, useState } from "react";
import {
  deviceWriteConflict, type ApiClient, type AuthoritativeDoctorContact,
  type DeviceWriteConflict, type DoctorContactEdit
} from "../api/client";
import { ClinicSessionOwnership } from "../auth/clinicSessionOwnership";
import { RecordConflictActions } from "./RecordConflictActions";
import { FailureMessage, staffFailure, type StaffFailure } from "./SupportReference";

type ContactDraft = { id: string; version: number; fields: DoctorContactEdit };

function contactDraft(contact: AuthoritativeDoctorContact): ContactDraft {
  return {
    id: contact.id,
    version: contact.syncVersion,
    fields: {
      name: contact.name,
      practice: contact.practice ?? null,
      phone: contact.phone ?? null,
      email: contact.email ?? null
    }
  };
}

export function DoctorContactEditor({
  apiClient, onSaved
}: {
  apiClient: Pick<ApiClient, "listAuthoritativeDoctorContacts" | "saveDoctorContact">;
  onSaved: () => void;
}) {
  const ownsScope = useContext(ClinicSessionOwnership);
  const [contacts, setContacts] = useState<AuthoritativeDoctorContact[] | null>(null);
  const [draft, setDraft] = useState<ContactDraft | null>(null);
  const [conflict, setConflict] = useState<DeviceWriteConflict | null>(null);
  const [failure, setFailure] = useState<StaffFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void apiClient.listAuthoritativeDoctorContacts?.().then(
      (items) => { if (active && ownsScope()) setContacts(items); },
      (error) => { if (active && ownsScope()) setFailure(staffFailure("Could not load doctor contacts.", error)); }
    );
    return () => { active = false; };
  }, [apiClient, ownsScope]);

  function updateField(field: keyof DoctorContactEdit, value: string) {
    setDraft((current) => current && { ...current, fields: { ...current.fields, [field]: value } });
  }

  async function reloadLatest() {
    if (!draft || !conflict || busy || !ownsScope() || !apiClient.listAuthoritativeDoctorContacts) return;
    setBusy(true);
    setFailure(null);
    try {
      const latest = await apiClient.listAuthoritativeDoctorContacts();
      if (!ownsScope()) return;
      if (latest === null) throw new Error("Doctor contact list unavailable.");
      setContacts(latest);
      const contact = latest.find((item) => item.id === draft.id);
      if (contact) {
        setDraft(contactDraft(contact));
        setConflict(null);
      } else {
        setConflict({ deleted: true, currentVersion: conflict.deleted ? conflict.currentVersion : null });
      }
    } catch (error) {
      if (ownsScope()) setFailure(staffFailure("Could not reload the contact.", error));
    } finally {
      if (ownsScope()) setBusy(false);
    }
  }

  async function save(version: number) {
    if (!draft || !draft.fields.name.trim() || busy || !ownsScope() || !apiClient.saveDoctorContact) return;
    setBusy(true);
    setFailure(null);
    const name = draft.fields.name.trim();
    const practice = draft.fields.practice?.trim() || null;
    const phone = draft.fields.phone?.trim() || null;
    const email = draft.fields.email?.trim() || null;
    try {
      const saved = await apiClient.saveDoctorContact(draft.id, { name, practice, phone, email }, version);
      if (!ownsScope()) return;
      setContacts((current) => [...(current ?? []).filter((item) => item.id !== saved.id), saved]);
      setDraft(null);
      setConflict(null);
      onSaved();
    } catch (error) {
      if (!ownsScope()) return;
      const nextConflict = deviceWriteConflict(error);
      if (nextConflict) setConflict(nextConflict);
      else setFailure(staffFailure("Could not save the contact.", error));
    } finally {
      if (ownsScope()) setBusy(false);
    }
  }

  if (contacts === null && !failure) return null;
  const restoreVersion = conflict?.deleted ? conflict.currentVersion : null;
  return (
    <section className="content-band" aria-label="Doctor contacts">
      <div className="section-heading"><h2>Doctor contacts</h2></div>
      {failure ? <div role="alert" className="error-banner"><FailureMessage failure={failure} /></div> : null}
      {draft ? (
        <form aria-label="Edit doctor contact" onSubmit={(event) => {
          event.preventDefault();
          if (!conflict) void save(draft.version);
        }}>
          {conflict ? (
            <RecordConflictActions
              record="contact" conflict={conflict} busy={busy}
              onReload={() => void reloadLatest()} onKeepEditing={() => nameInput.current?.focus()}
              onRestore={restoreVersion === null || !draft.fields.name.trim() ? undefined : () => void save(restoreVersion)}
            />
          ) : null}
          <fieldset className="form-grid" disabled={busy}>
            <label>Name<input ref={nameInput} maxLength={160} required value={draft.fields.name} onChange={(event) => updateField("name", event.target.value)} /></label>
            <label>Practice<input maxLength={120} value={draft.fields.practice ?? ""} onChange={(event) => updateField("practice", event.target.value)} /></label>
            <label>Phone<input type="tel" maxLength={40} value={draft.fields.phone ?? ""} onChange={(event) => updateField("phone", event.target.value)} /></label>
            <label>Email<input type="email" maxLength={200} value={draft.fields.email ?? ""} onChange={(event) => updateField("email", event.target.value)} /></label>
          </fieldset>
          <div className="form-actions">
            <button type="button" disabled={busy} onClick={() => {
              setDraft(null);
              setConflict(null);
              setFailure(null);
            }}>Cancel</button>
            <button type="submit" className="primary-button" disabled={busy || Boolean(conflict)}>Save contact</button>
          </div>
        </form>
      ) : contacts?.length ? (
        <ul>
          {[...contacts].sort((left, right) => left.name.localeCompare(right.name)).map((contact) => (
            <li key={contact.id}>
              <span>{contact.name}</span>{" "}
              <button type="button" aria-label={"Edit contact " + contact.name} onClick={() => {
                setDraft(contactDraft(contact));
                setFailure(null);
              }}>Edit</button>
            </li>
          ))}
        </ul>
      ) : contacts ? <div className="empty-state">No doctor contacts synced.</div> : null}
    </section>
  );
}
