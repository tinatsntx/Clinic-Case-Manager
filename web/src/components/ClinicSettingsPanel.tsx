import { useState, type FormEvent } from "react";
import { ApiError, isWritesPaused } from "../api/client";
import { MAX_CDL_TURNAROUND_WORKDAYS } from "../domain/cdlTurnaroundPolicy";
import { isClinicWorkdays, type ClinicSetting, type ClinicSettingInput, type ClinicSettingsSection } from "../domain/clinicSettings";
import type { useClinicSettings } from "../hooks/useClinicSettings";

const titles: Record<ClinicSettingsSection, string> = {
  turnaround_rules: "CDL Turnaround Rules",
  labs: "Labs",
  pan_colors: "Pan colors"
};

interface SectionDraft {
  version: number;
  days: string;
  lines: string;
}

function fromSetting(entry: ClinicSetting): SectionDraft {
  const { section, value, version } = entry;
  if (section === "labs") return { version, days: "", lines: value.join("\n") };
  const pairs = section === "turnaround_rules" ? value.caseTypeOverrides : value;
  return {
    version,
    days: section === "turnaround_rules" ? String(value.defaultWorkdays) : "",
    lines: Object.entries(pairs).map(([key, entry]) => key + " = " + entry).join("\n")
  };
}

function splitPairs(lines: string[]): [string, string][] {
  const pairs = new Map<string, string>();
  for (const line of lines) {
    const separator = line.indexOf("=");
    if (separator < 0) throw new Error("Use an equals sign between the two values on each line.");
    const key = line.slice(0, separator).trim();
    if (pairs.has(key)) throw new Error("Each key can appear only once.");
    pairs.set(key, line.slice(separator + 1).trim());
  }
  return [...pairs];
}

function parseDraft(section: ClinicSettingsSection, draft: SectionDraft): ClinicSettingInput {
  const lines = draft.lines.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  if (section === "labs") return { section, value: lines };

  const pairs = splitPairs(lines);
  if (section === "pan_colors") return { section, value: Object.fromEntries(pairs) };

  const parseDays = (text: string) => {
    const days = Number(text);
    if (!isClinicWorkdays(days)) throw new Error("Enter a whole number from 1 to 90 for workdays.");
    return days;
  };
  return {
    section,
    value: {
      defaultWorkdays: parseDays(draft.days),
      caseTypeOverrides: Object.fromEntries(pairs.map(([key, days]) => [key, parseDays(days)]))
    }
  };
}

function ClinicSettingsSectionEditor({
  entry,
  editable,
  writesPaused,
  reload,
  save
}: {
  entry: ClinicSetting;
  editable: boolean;
  writesPaused: boolean;
  reload: (section: ClinicSettingsSection) => Promise<ClinicSetting>;
  save: (input: ClinicSettingInput, version: number) => Promise<ClinicSetting>;
}) {
  const [draft, setDraft] = useState<SectionDraft | null>(null);
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [reviewVersion, setReviewVersion] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const { section } = entry;
  const stored = fromSetting(entry);
  const fields = editable ? draft ?? stored : stored;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editable || writesPaused || !draft || pending || conflict) return;
    setMessage("");
    setError("");
    let input: ClinicSettingInput;
    try {
      input = parseDraft(section, draft);
    } catch (failure) {
      setError((failure as Error).message);
      return;
    }

    setPending(true);
    try {
      await save(input, draft.version);
      setDraft(null);
      setReviewVersion(null);
      setMessage("Clinic settings saved.");
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        setConflict(true);
        setError("Another admin changed this section. Your edit is still here.");
      } else if (isWritesPaused(failure)) {
        setError("Clinic settings could not be saved while writes are paused.");
      } else if (failure instanceof ApiError && failure.status === 400) {
        setError("Check the values in this section and try again.");
      } else {
        setError("Clinic settings could not be saved. Try again.");
      }
    } finally {
      setPending(false);
    }
  }

  async function reloadSection() {
    if (!editable || !draft || pending) return;
    setPending(true);
    setError("");
    try {
      const latest = await reload(section);
      setDraft({ ...draft, version: latest.version });
      setConflict(false);
      setReviewVersion(latest.version);
      setMessage("Latest saved values loaded. Review your edit before saving.");
    } catch {
      setError("Latest values could not be loaded. Your edit is still here.");
    } finally {
      setPending(false);
    }
  }

  const fieldLabel = section === "turnaround_rules" ? "Case-type overrides" :
    section === "labs" ? "Lab names" : "Doctor contact pan colors";
  const instructions = section === "turnaround_rules" ? "Enter one case type = workdays per line." :
    section === "labs" ? "Enter one lab per line. CDL is always available." :
    "Enter one doctor contact ID = color name per line.";

  return (
    <section className="content-band" aria-label={titles[section]}>
      <div className="section-heading"><h2>{titles[section]}</h2></div>
      <form onSubmit={submit}>
        <fieldset className="form-grid" disabled={pending} style={{ border: 0, margin: 0, padding: 0 }}>
          {section === "turnaround_rules" ? (
            <label>
              Default workdays
              <input type="number" min={1} max={MAX_CDL_TURNAROUND_WORKDAYS} readOnly={!editable}
                value={fields.days} onChange={(event) => setDraft({ ...fields, days: event.target.value })} />
            </label>
          ) : null}
          <label>
            {fieldLabel}
            <textarea value={fields.lines} readOnly={!editable} rows={4}
              onChange={(event) => setDraft({ ...fields, lines: event.target.value })} />
          </label>
          {editable ? <p className="muted-note">{instructions}</p> : null}
        </fieldset>
        {editable ? (
          <>
            {error ? <p role="alert">{error}</p> : null}
            {message ? <p role="status">{message}</p> : null}
            {reviewVersion === entry.version ? (
              <details>
                <summary>Latest saved values</summary>
                {stored.days ? <p>{stored.days} default workdays</p> : null}
                <pre>{stored.lines || "No entries"}</pre>
              </details>
            ) : null}
            {conflict ? (
              <button type="button" disabled={pending} onClick={() => void reloadSection()}>Reload latest values</button>
            ) : null}
            <button type="submit" disabled={!draft || pending || conflict || writesPaused}>Save {titles[section]}</button>
          </>
        ) : null}
      </form>
    </section>
  );
}

export function ClinicSettingsPanel({ clinic, canManage, writesPaused }: {
  clinic: ReturnType<typeof useClinicSettings>;
  canManage: boolean;
  writesPaused: boolean;
}) {
  if (!clinic.settings) {
    return (
      <section className="content-band" aria-label="Clinic settings">
        <h2>Clinic settings</h2>
        {clinic.source === "loading" ? <p role="status">Loading clinic settings…</p> : (
          <>
            <p role="status">Clinic settings are unavailable.</p>
            <button type="button" onClick={() => void clinic.refresh()}>Retry</button>
          </>
        )}
      </section>
    );
  }

  return (
    <>
      {clinic.source === "offline" ? (
        <div className="content-band">
          <p role="status">Showing cached clinic settings while the server is unavailable.</p>
          <button type="button" onClick={() => void clinic.refresh()}>Retry</button>
        </div>
      ) : null}
      {Object.values(clinic.settings).map((entry) => (
        <ClinicSettingsSectionEditor key={entry.section} entry={entry} editable={canManage && clinic.source === "server"}
          writesPaused={writesPaused} reload={clinic.reload} save={clinic.save} />
      ))}
    </>
  );
}
