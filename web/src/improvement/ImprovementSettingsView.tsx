import { useCallback, useEffect, useState } from "react";
import { BarChart3, CloudOff, RefreshCw, ShieldCheck } from "lucide-react";
import { ApiError, type ApiClient } from "../api/client";
import type { ImprovementConfig, ImprovementSummary } from "./contracts";
import type { SessionImprovementOutbox, SessionImprovementOutboxSnapshot } from "./sessionImprovementOutbox";

type Availability = "checking" | "available" | "disabled" | "unavailable" | "error";

function availabilityLabel(value: Availability): string {
  return {
    checking: "Checking",
    available: "Available",
    disabled: "Disabled",
    unavailable: "Unavailable",
    error: "Check failed"
  }[value];
}

function unavailableFrom(error: unknown): Availability {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.status === 403) return "disabled";
    if (error.status === 503) return "unavailable";
  }
  return "error";
}

function dateLabel(value: string | null): string {
  if (!value) return "No aggregate events yet";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

export function ImprovementSettingsView({
  apiClient,
  outbox,
  backendConnected,
  canUpload
}: {
  apiClient: Pick<ApiClient, "postImprovementEvents" | "getImprovementSummary" | "getImprovementConfig">;
  outbox: SessionImprovementOutbox;
  backendConnected: boolean;
  canUpload: boolean;
}) {
  const [snapshot, setSnapshot] = useState<SessionImprovementOutboxSnapshot>(() => outbox.snapshot());
  const [availability, setAvailability] = useState<Availability>("checking");
  const [summary, setSummary] = useState<ImprovementSummary | null>(null);
  const [config, setConfig] = useState<ImprovementConfig | null>(null);
  const [uploadMessage, setUploadMessage] = useState("No unsent session events.");
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    if (!backendConnected || !apiClient.getImprovementSummary || !apiClient.getImprovementConfig) {
      setAvailability(backendConnected ? "disabled" : "unavailable");
      setSummary(null);
      setConfig(null);
      return;
    }
    setRefreshing(true);
    setAvailability("checking");
    try {
      const [nextSummary, nextConfig] = await Promise.all([
        apiClient.getImprovementSummary(),
        apiClient.getImprovementConfig()
      ]);
      setSummary(nextSummary);
      setConfig(nextConfig);
      setAvailability("available");
    } catch (error) {
      setAvailability(unavailableFrom(error));
      setSummary(null);
      setConfig(null);
    } finally {
      setRefreshing(false);
    }
  }, [apiClient, backendConnected]);

  const upload = useCallback(async () => {
    const events = outbox.batch();
    if (!events.length) {
      setUploadMessage("No unsent session events.");
      return;
    }
    if (!canUpload || !apiClient.postImprovementEvents) {
      setUploadMessage("Events stay in this browser session until verified account scope is available.");
      return;
    }
    try {
      const receipt = await apiClient.postImprovementEvents(outbox.batchEnvelope());
      if (receipt.accepted + receipt.duplicates !== events.length) throw new Error("incomplete-receipt");
      outbox.acknowledge(events.map((event) => event.eventId));
      setUploadMessage(`${receipt.accepted + receipt.duplicates} event${events.length === 1 ? "" : "s"} accepted.`);
      void refresh();
    } catch {
      setUploadMessage("Upload did not complete. Events remain only in this browser session.");
    }
  }, [apiClient, canUpload, outbox, refresh]);

  useEffect(() => outbox.subscribe(() => setSnapshot(outbox.snapshot())), [outbox]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!snapshot.collectionEnabled) setUploadMessage("Collection is off. Unsent session events were removed.");
  }, [snapshot.collectionEnabled]);

  return (
    <section className="improvement-settings" aria-labelledby="improvement-heading">
      <div className="section-heading">
        <div>
          <h2 id="improvement-heading">Bounded improvement</h2>
          <span>Aggregate-only learning with fixed safety rules</span>
        </div>
        <span className={`improvement-status improvement-status--${availability}`}>{availabilityLabel(availability)}</span>
      </div>

      <div className="improvement-rows">
        <label className="improvement-row improvement-row--toggle">
          <span>
            <strong>Contribution collection</strong>
            <small>Session-only operational events. No case content, images, or raw AI output.</small>
          </span>
          <input
            type="checkbox"
            checked={snapshot.collectionEnabled}
            onChange={(event) => outbox.setCollectionEnabled(event.target.checked)}
            aria-label="Enable bounded improvement collection"
          />
        </label>
        <div className="improvement-row">
          <span><strong>Session queue</strong><small>{snapshot.queuedCount} bounded event{snapshot.queuedCount === 1 ? "" : "s"} waiting</small></span>
          <button type="button" onClick={() => void upload()} disabled={!snapshot.collectionEnabled || !snapshot.queuedCount}>
            <ShieldCheck size={16} aria-hidden="true" /> Upload
          </button>
        </div>
        <div className="improvement-row improvement-row--message" role="status">
          <CloudOff size={16} aria-hidden="true" /><span>{uploadMessage}</span>
        </div>
      </div>

      <div className="improvement-readout" aria-label="Improvement aggregate readout">
        <div><span>Aggregate events</span><strong>{summary?.totalEventCount ?? "Unavailable"}</strong></div>
        <div><span>Last aggregate</span><strong>{summary ? dateLabel(summary.lastEventAt) : "Unavailable"}</strong></div>
        <div><span>Identity breakdown</span><strong>{summary?.roleBreakdownSuppressed === true ? "Suppressed" : summary ? "Unavailable" : "Unavailable"}</strong></div>
        <div><span>Active configuration</span><strong>{config?.configVersion ?? "Unavailable"}</strong></div>
        <div><span>Rollback</span><strong>{config?.rollbackAvailable ? "Available" : config ? "Not available" : "Unavailable"}</strong></div>
      </div>

      <div className="improvement-footer">
        <span><BarChart3 size={16} aria-hidden="true" /> Configuration source: {config?.source ?? "unavailable"}</span>
        <button type="button" className="improvement-refresh" onClick={() => void refresh()} disabled={refreshing}>
          <RefreshCw size={16} className={refreshing ? "improvement-spin" : undefined} aria-hidden="true" /> Refresh
        </button>
      </div>
    </section>
  );
}
