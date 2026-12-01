import { useContext, useState } from "react";
import { ClinicSessionOwnership } from "../auth/clinicSessionOwnership";
import type { ApiClient } from "../api/client";
import { ApiError } from "../api/client";
import type { CDLCaseSyncEnvelope, Session } from "../types";
import { clinicDayKey } from "../domain/clinicTime";
import { formatDisplayDate } from "../utils/dateFormat";
import { SupportReference, supportDetailsFrom, type SupportDetails } from "./SupportReference";

function isConflict(body: unknown): boolean {
  return typeof body === "object" && body !== null && (body as { code?: string }).code === "sync_conflict";
}

export function WalkoverBatchPanel({
  queuedCases,
  apiClient,
  session,
  onBatchComplete,
  checkCaseWrite
}: {
  queuedCases: CDLCaseSyncEnvelope[];
  apiClient: ApiClient;
  session: Session | null;
  onBatchComplete: () => void;
  checkCaseWrite?: (id: string) => Promise<boolean>;
}) {
  const ownsScope = useContext(ClinicSessionOwnership);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(queuedCases.map((c) => c.record.id)));
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<{ text: string; support?: SupportDetails } | null>(null);

  const selectedCases = queuedCases.filter((c) => selected.has(c.record.id));
  const count = selectedCases.length;

  function toggleCase(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleAll() {
    if (selected.size === queuedCases.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(queuedCases.map((c) => c.record.id)));
    }
  }

  async function handleConfirm() {
    if (count === 0 || !ownsScope()) return;
    setBusy(true);
    setSummary(null);
    const now = new Date().toISOString();
    let successes = 0;
    let conflicts = 0;
    let failures = 0;
    let support: SupportDetails | undefined;

    for (const item of selectedCases) {
      if (!ownsScope()) return;
      if (checkCaseWrite && !await checkCaseWrite(item.record.id)) {
        failures++;
        continue;
      }
      const payload: CDLCaseSyncEnvelope = {
        ...item,
        record: {
          ...item.record,
          direction: "Outgoing",
          status: "at-CDL",
          sentToCdlAt: now,
          nextWalkoverDate: null,
          deliveryMode: "walk-over"
        },
        sync: {
          ...item.sync,
          updatedAt: now,
          baseSyncVersion: item.sync.syncVersion,
          updateSource: "web",
          sourceDeviceId: "chrome-web-app",
          updatedByUserId: session?.userId ?? null,
          conflict: null
        }
      };
      try {
        await apiClient.updateCase(item.record.id, payload);
        successes++;
      } catch (err) {
        if (err instanceof ApiError && isConflict(err.body)) {
          conflicts++;
        } else {
          failures++;
          support ??= supportDetailsFrom(err);
        }
      }
    }

    if (!ownsScope()) return;
    const parts: string[] = [];
    if (successes > 0) parts.push(`${successes} sent`);
    if (conflicts > 0) parts.push(`${conflicts} conflict${conflicts > 1 ? "s" : ""} - refresh and retry`);
    if (failures > 0) parts.push(`${failures} failed`);
    setSummary({ text: parts.join(", "), support });
    setBusy(false);
    if (successes > 0) {
      onBatchComplete();
    }
  }

  const allChecked = queuedCases.length > 0 && selected.size === queuedCases.length;
  const someChecked = selected.size > 0 && selected.size < queuedCases.length;

  return (
    <div className="walkover-batch-panel">
      <button
        type="button"
        className="walkover-batch-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <span className="walkover-batch-title">Walkover queue ({queuedCases.length})</span>
        <span className="walkover-batch-chevron" aria-hidden="true">{expanded ? "▲" : "▼"}</span>
      </button>

      {expanded && (
        <div className="walkover-batch-body">
          <div className="walkover-batch-select-all">
            <label className="walkover-batch-check-label">
              <input
                type="checkbox"
                checked={allChecked}
                ref={(el) => {
                  if (el) el.indeterminate = someChecked;
                }}
                onChange={toggleAll}
                aria-label="Select all walkover cases"
              />
              Select all
            </label>
          </div>
          <ul className="walkover-batch-list" aria-label="Queued walkover cases">
            {queuedCases.map((item) => {
              const id = item.record.id;
              const checked = selected.has(id);
              const labelId = `walkover-case-label-${id}`;
              return (
                <li key={id} className="walkover-batch-item">
                  <label className="walkover-batch-check-label" id={labelId}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCase(id)}
                      aria-labelledby={labelId}
                    />
                    <span className="walkover-batch-case-number">{item.record.doctorCaseId ?? item.record.patientIdentifier}</span>
                    <span className="walkover-batch-case-patient">{item.record.patientIdentifier}</span>
                    <span className="walkover-batch-case-provider">{item.record.providerName}</span>
                    {item.record.nextWalkoverDate && (
                      <span className="walkover-batch-case-date">
                        {formatDisplayDate(clinicDayKey(item.record.nextWalkoverDate), {
                          dateOnly: { month: "short", day: "numeric" }
                        })}
                      </span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="walkover-batch-actions">
            <button
              type="button"
              className="walkover-batch-confirm primary-button"
              disabled={count === 0 || busy}
              onClick={handleConfirm}
              aria-label={`Mark ${count} sent to CDL`}
            >
              {busy ? "Sending..." : `Mark ${count} sent to CDL`}
            </button>
          </div>
          {summary?.text && (
            <div className="walkover-batch-summary" role="status" aria-live="polite">
              {summary.text}
              <SupportReference details={summary.support} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
