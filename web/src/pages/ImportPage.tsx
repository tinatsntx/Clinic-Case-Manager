import { AlertTriangle, CheckCircle2, FileJson, Upload } from "lucide-react";
import { ApiError, type ApiClient } from "../api/client";
import type { IPhoneBackupImportSummary } from "../types";
import { useState } from "react";

function importErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.status === 403) {
      return "iPhone backup import is not enabled for this environment or your role.";
    }
    if (error.status === 413) {
      return "The selected backup metadata file is too large.";
    }
    return "The backend could not process that backup metadata file.";
  }
  return "Backend unavailable. Try again after the connection is restored.";
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === "function") {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("file_read_failed"));
    reader.readAsText(file);
  });
}

function SummaryBlock({ title, summary }: { title: string; summary: IPhoneBackupImportSummary }) {
  return (
    <section className="content-band import-summary" aria-label={title}>
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          <span>Schema v{summary.schemaVersion}</span>
        </div>
        {summary.committed ? <CheckCircle2 aria-hidden="true" /> : <FileJson aria-hidden="true" />}
      </div>
      <div className="metric-grid compact-metrics">
        <div className="metric-card">
          <span>Found</span>
          <strong>{summary.recordsFound}</strong>
        </div>
        <div className="metric-card">
          <span>New</span>
          <strong>{summary.newCases}</strong>
        </div>
        <div className="metric-card">
          <span>Updates</span>
          <strong>{summary.updates}</strong>
        </div>
        <div className="metric-card">
          <span>Skipped</span>
          <strong>{summary.skipped + summary.conflicts}</strong>
        </div>
      </div>
      {summary.unchanged ? <p className="muted-note">{summary.unchanged} unchanged records were already current.</p> : null}
      {summary.warnings.length ? (
        <div className="warning-list">
          <AlertTriangle aria-hidden="true" />
          <div>
            <strong>Review before importing</strong>
            <ul>
              {summary.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export function ImportPage({
  apiClient,
  onImported
}: {
  apiClient: ApiClient;
  onImported: () => Promise<void>;
}) {
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [backupPayload, setBackupPayload] = useState<unknown | null>(null);
  const [dryRun, setDryRun] = useState<IPhoneBackupImportSummary | null>(null);
  const [commitResult, setCommitResult] = useState<IPhoneBackupImportSummary | null>(null);
  const [loading, setLoading] = useState<"dry-run" | "commit" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function selectFile(file: File | undefined) {
    setError(null);
    setDryRun(null);
    setCommitResult(null);
    setBackupPayload(null);
    setSelectedFileName(file?.name ?? null);
    if (!file) {
      return;
    }
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".json") && !lowerName.endsWith(".ccmbackup")) {
      setError("Choose metadata.json from a .ccmbackup package or a legacy JSON backup file.");
      return;
    }
    if (file.size === 0) {
      setError("The selected backup file is empty.");
      return;
    }
    try {
      setBackupPayload(JSON.parse(await readFileAsText(file)));
    } catch {
      setError("The selected backup file is not valid JSON.");
    }
  }

  async function runDryRun() {
    if (!backupPayload) {
      setError("Choose an iPhone backup metadata JSON file first.");
      return;
    }
    setLoading("dry-run");
    setError(null);
    setCommitResult(null);
    try {
      setDryRun(await apiClient.dryRunIphoneBackup(backupPayload));
    } catch (err) {
      setError(importErrorMessage(err));
    } finally {
      setLoading(null);
    }
  }

  async function commitImport() {
    if (!backupPayload || !dryRun) {
      setError("Run a dry-run before importing.");
      return;
    }
    setLoading("commit");
    setError(null);
    try {
      const result = await apiClient.commitIphoneBackup(backupPayload);
      setCommitResult(result);
      await onImported();
    } catch (err) {
      setError(importErrorMessage(err));
    } finally {
      setLoading(null);
    }
  }

  const importableCount = dryRun ? dryRun.newCases + dryRun.updates : 0;

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Import iPhone Backup</h1>
          <p>This imports cases into the web backend. It does not change data on the iPhone.</p>
        </div>
      </div>

      <section className="content-band import-panel">
        <div className="import-steps" aria-label="Import steps">
          <span>1. Upload file</span>
          <span>2. Preview import</span>
          <span>3. Import cases</span>
        </div>
        <p className="muted-note">
          Use <strong>metadata.json</strong> from an exported .ccmbackup package or a legacy JSON backup. Do not import
          real clinic data unless the PHI production gate and owner signoff are complete.
        </p>
        <label>
          iPhone backup metadata
          <input
            type="file"
            accept=".json,.ccmbackup,application/json"
            onChange={(event) => void selectFile(event.target.files?.[0])}
          />
        </label>
        {selectedFileName ? <p className="muted-note">Selected: {selectedFileName}</p> : null}
        <div className="form-actions">
          <button className="primary-button" type="button" onClick={() => void runDryRun()} disabled={!backupPayload || loading !== null}>
            <FileJson size={18} /> {loading === "dry-run" ? "Previewing..." : "Preview import"}
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={() => void commitImport()}
            disabled={!dryRun || importableCount === 0 || loading !== null}
          >
            <Upload size={18} /> {loading === "commit" ? "Importing..." : "Import cases"}
          </button>
        </div>
        {error ? <div className="error-banner">{error}</div> : null}
      </section>

      {dryRun ? <SummaryBlock title="Dry-run summary" summary={dryRun} /> : null}
      {commitResult ? <SummaryBlock title="Import result" summary={commitResult} /> : null}
    </div>
  );
}
