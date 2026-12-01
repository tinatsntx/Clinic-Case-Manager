import { AlertTriangle, CheckCircle2, Copy, Download, FileJson, RefreshCw, Upload, XCircle } from "lucide-react";
import { ApiError, type ApiClient, type IPhoneBackupImportPreview } from "../api/client";
import type { IPhoneBackupImportSummary, IPhoneImportSession } from "../types";
import { useContext, useState } from "react";
import { ClinicSessionOwnership } from "../auth/clinicSessionOwnership";
import { webConfig } from "../config";
import { FailureMessage, staffFailure, type StaffFailure } from "../components/SupportReference";

function isInvalidImportPreview(error: unknown): boolean {
  return error instanceof ApiError && error.status === 400 &&
    typeof error.body === "object" && error.body !== null &&
    "error" in error.body && error.body.error === "invalid_import_preview";
}

function importErrorMessage(error: unknown): string {
  if (isInvalidImportPreview(error)) {
    return "Run a new preview before importing.";
  }
  if (error instanceof ApiError) {
    if (error.status === 404 || error.status === 403) {
      return "iPhone backup import is not enabled for this environment or your role.";
    }
    if (error.status === 413) {
      return "The selected backup file is too large for this import window.";
    }
    const code = typeof error.body === "object" && error.body !== null && "error" in error.body
      ? String((error.body as { error?: unknown }).error)
      : "";
    if (code === "missing_metadata") {
      return "No metadata.json was found in this .ccmbackup file.";
    }
    if (code === "ambiguous_metadata") {
      return "More than one metadata.json file was found. Choose the original .ccmbackup package.";
    }
    if (code === "invalid_archive_path") {
      return "This .ccmbackup package has unsupported file paths.";
    }
    if (code === "unsupported_archive") {
      return "This backup format is not supported yet.";
    }
    return "The backend could not process that backup metadata file.";
  }
  return "Backend unavailable. Try again after the connection is restored.";
}

function unsupportedBackupFileMessage(fileName: string): string {
  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith(".zip") || lowerName.includes("icloud")) {
    return "That looks like an iCloud Photos or photo-only ZIP. Clinic Case Manager sync cannot import photo archives. Use the iPhone app's Web Sync connection for ongoing sync, or create a one-time upload session and upload the app-generated metadata.json backup.";
  }
  return "Choose metadata.json from inside the iPhone backup folder, choose the app-generated .ccmbackup package, or create a one-time upload session from this page.";
}

function downloadTextFile(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function exportErrorMessage(error: unknown): string | null {
  if (error instanceof ApiError && error.status === 404) {
    return null; // signals "disabled"
  }
  if (error instanceof ApiError && error.status === 403) {
    return "You do not have permission to export backend data.";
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

function backupFormData(files: File[]): FormData {
  const formData = new FormData();
  for (const file of files) {
    const relativePath = typeof file.webkitRelativePath === "string" && file.webkitRelativePath
      ? file.webkitRelativePath
      : file.name;
    formData.append("backup", file, relativePath);
  }
  return formData;
}

function isRootMetadataFile(file: File): boolean {
  const relativePath = typeof file.webkitRelativePath === "string" && file.webkitRelativePath
    ? file.webkitRelativePath.replace(/\\/gu, "/")
    : file.name;
  const pathParts = relativePath.split("/").filter(Boolean);
  return (
    file.name.toLowerCase() === "metadata.json" &&
    pathParts[pathParts.length - 1]?.toLowerCase() === "metadata.json" &&
    pathParts.length <= 2
  );
}

function sourceLabel(summary: IPhoneBackupImportSummary): string {
  return summary.sourceType === "ccmbackup_package" ? "Source: iPhone .ccmbackup" : "Source: metadata.json";
}

function importSessionErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.status === 403) {
      return "iPhone upload sessions are not enabled for this environment or your role.";
    }
    return "The backend could not update that iPhone upload session.";
  }
  return "Backend unavailable. Try again after the connection is restored.";
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function iPhoneSetupText(session: IPhoneImportSession, uploadCode: string): string {
  return [
    "Clinic Case Manager iPhone Upload Session",
    `Backend API URL: ${webConfig.apiBaseUrl}`,
    `Session ID: ${session.id}`,
    `One-time upload code: ${uploadCode}`,
    `Expires at: ${session.expiresAt}`
  ].join("\n");
}

function SummaryBlock({ title, summary }: { title: string; summary: IPhoneBackupImportSummary }) {
  const skippedBreakdown = summary.skippedBreakdown ?? {
    duplicates: 0,
    invalid: 0,
    missingPatientIdentifier: 0,
    backendNewerOrArchived: 0,
    sameTimestampConflict: 0
  };
  const hasSkippedBreakdown = Object.values(skippedBreakdown).some((count) => count > 0);
  return (
    <section className="content-band import-summary" aria-label={title}>
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          <span>{sourceLabel(summary)} · Schema v{summary.schemaVersion}</span>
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
      {hasSkippedBreakdown ? (
        <div className="import-breakdown" aria-label="Skipped import breakdown">
          <strong>Skipped breakdown</strong>
          <dl>
            <div>
              <dt>Backend newer or archived</dt>
              <dd>{skippedBreakdown.backendNewerOrArchived}</dd>
            </div>
            <div>
              <dt>Missing patient identifier</dt>
              <dd>{skippedBreakdown.missingPatientIdentifier}</dd>
            </div>
            <div>
              <dt>Invalid required fields</dt>
              <dd>{skippedBreakdown.invalid}</dd>
            </div>
            <div>
              <dt>Duplicate IDs</dt>
              <dd>{skippedBreakdown.duplicates}</dd>
            </div>
            <div>
              <dt>Same timestamp conflicts</dt>
              <dd>{skippedBreakdown.sameTimestampConflict}</dd>
            </div>
          </dl>
        </div>
      ) : null}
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
  const ownsScope = useContext(ClinicSessionOwnership);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [backupPayload, setBackupPayload] = useState<unknown | FormData | null>(null);
  const [dryRun, setDryRun] = useState<IPhoneBackupImportPreview | null>(null);
  const [commitResult, setCommitResult] = useState<IPhoneBackupImportSummary | null>(null);
  const [loading, setLoading] = useState<"dry-run" | "commit" | null>(null);
  const [error, setError] = useState<StaffFailure | null>(null);
  const [importSession, setImportSession] = useState<IPhoneImportSession | null>(null);
  const [uploadCode, setUploadCode] = useState<string | null>(null);
  const [sessionLoading, setSessionLoading] = useState<"create" | "refresh" | "cancel" | null>(null);
  const [sessionError, setSessionError] = useState<StaffFailure | null>(null);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState<StaffFailure | null>(null);
  const [exportDisabled, setExportDisabled] = useState(false);
  const [exportSummary, setExportSummary] = useState<string | null>(null);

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
      setError(unsupportedBackupFileMessage(file.name));
      return;
    }
    if (file.size === 0) {
      setError("The selected backup file is empty.");
      return;
    }
    try {
      if (lowerName.endsWith(".json")) {
        const text = await readFileAsText(file);
        if (ownsScope()) setBackupPayload(JSON.parse(text));
        return;
      }
      setBackupPayload(backupFormData([file]));
    } catch {
      if (ownsScope()) setError("The selected backup file is not valid JSON.");
    }
  }

  function selectPackage(files: FileList | null) {
    setError(null);
    setDryRun(null);
    setCommitResult(null);
    setBackupPayload(null);
    const fileList = files ? Array.from(files) : [];
    setSelectedFileName(fileList.length ? `${fileList.length} files from .ccmbackup package` : null);
    if (fileList.length === 0) {
      return;
    }
    const unsafe = fileList.some((file) => {
      const relativePath = file.webkitRelativePath || file.name;
      return relativePath.includes("..") || relativePath.startsWith("/") || relativePath.startsWith("\\");
    });
    if (unsafe) {
      setError("This .ccmbackup package has unsupported file paths.");
      return;
    }
    const metadataFiles = fileList.filter(isRootMetadataFile);
    if (metadataFiles.length === 0) {
      setError("No metadata.json was found. Choose the exported backup folder that contains metadata.json, or select metadata.json directly.");
      return;
    }
    if (metadataFiles.length > 1) {
      setError("More than one metadata.json file was found. Choose the original .ccmbackup package.");
      return;
    }
    setBackupPayload(backupFormData(metadataFiles));
  }

  async function runDryRun() {
    if (!backupPayload) {
      setError("Choose metadata.json from the iPhone backup folder first.");
      return;
    }
    setLoading("dry-run");
    setError(null);
    setDryRun(null);
    setCommitResult(null);
    try {
      const result = await apiClient.dryRunIphoneBackup(backupPayload);
      if (ownsScope()) setDryRun(result);
    } catch (err) {
      if (ownsScope()) setError(staffFailure(importErrorMessage(err), err));
    } finally {
      if (ownsScope()) setLoading(null);
    }
  }

  async function commitImport() {
    if (!backupPayload || !dryRun?.previewToken) {
      setError("Run a dry-run before importing.");
      return;
    }
    setLoading("commit");
    setError(null);
    try {
      const result = await apiClient.commitIphoneBackup(backupPayload, dryRun.previewToken);
      if (!ownsScope()) return;
      setCommitResult(result);
      await onImported();
    } catch (err) {
      if (ownsScope()) {
        if (isInvalidImportPreview(err)) setDryRun(null);
        setError(staffFailure(importErrorMessage(err), err));
      }
    } finally {
      if (ownsScope()) setLoading(null);
    }
  }

  async function createUploadSession() {
    setSessionLoading("create");
    setSessionError(null);
    setUploadCode(null);
    setCopyStatus("idle");
    try {
      const result = await apiClient.createIphoneImportSession();
      if (!ownsScope()) return;
      setImportSession(result.session);
      setUploadCode(result.uploadCode);
    } catch (err) {
      if (ownsScope()) setSessionError(staffFailure(importSessionErrorMessage(err), err));
    } finally {
      if (ownsScope()) setSessionLoading(null);
    }
  }

  async function refreshUploadSession() {
    if (!importSession) return;
    setSessionLoading("refresh");
    setSessionError(null);
    try {
      const result = await apiClient.getIphoneImportSession(importSession.id);
      if (ownsScope()) setImportSession(result);
    } catch (err) {
      if (ownsScope()) setSessionError(staffFailure(importSessionErrorMessage(err), err));
    } finally {
      if (ownsScope()) setSessionLoading(null);
    }
  }

  async function cancelUploadSession() {
    if (!importSession) return;
    setSessionLoading("cancel");
    setSessionError(null);
    setCopyStatus("idle");
    try {
      const updated = await apiClient.cancelIphoneImportSession(importSession.id);
      if (!ownsScope()) return;
      setImportSession(updated);
      setUploadCode(null);
    } catch (err) {
      if (ownsScope()) setSessionError(staffFailure(importSessionErrorMessage(err), err));
    } finally {
      if (ownsScope()) setSessionLoading(null);
    }
  }

  async function copyIphoneSetup() {
    if (!importSession || !uploadCode) return;
    if (!navigator.clipboard?.writeText) {
      setCopyStatus("error");
      return;
    }
    try {
      await navigator.clipboard.writeText(iPhoneSetupText(importSession, uploadCode));
      if (ownsScope()) setCopyStatus("copied");
    } catch {
      if (ownsScope()) setCopyStatus("error");
    }
  }

  async function exportBackendData() {
    if (!ownsScope()) return;
    setExportLoading(true);
    setExportError(null);
    setExportDisabled(false);
    setExportSummary(null);
    try {
      const doc = await apiClient.exportBackendData();
      if (!ownsScope()) return;
      const dateStr = doc.exportedAt.slice(0, 10);
      const filename = `ccm-backend-export-${dateStr}.json`;
      downloadTextFile(filename, JSON.stringify(doc, null, 2));
      const { counts } = doc;
      setExportSummary(
        `Exported: ${counts.cdlCases} CDL cases, ${counts.doctorContacts} doctor contacts, ${counts.patients} patients, ${counts.taskItems} tasks, ${counts.operationalAssets} assets, ${counts.pendingReviews} pending reviews.`
      );
    } catch (err) {
      if (!ownsScope()) return;
      const msg = exportErrorMessage(err);
      if (msg === null) {
        setExportDisabled(true);
      } else {
        setExportError(staffFailure(msg, err));
      }
    } finally {
      if (ownsScope()) setExportLoading(false);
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
          If the iPhone created a backup folder, open that folder and choose <strong>metadata.json</strong>. This web
          import reads CDL case metadata only; the <strong>images</strong> folder is not uploaded or imported here. Do
          not import real clinic data unless the PHI production gate and owner signoff are complete.
        </p>
        <label>
          iPhone metadata JSON file
          <input
            type="file"
            accept=".json,.ccmbackup,application/json,application/zip,application/octet-stream"
            onChange={(event) => void selectFile(event.target.files?.[0])}
          />
        </label>
        <label>
          Full backup folder, if needed
          <input
            type="file"
            multiple
            {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
            onChange={(event) => selectPackage(event.target.files)}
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
            disabled={!dryRun?.previewToken || importableCount === 0 || loading !== null}
          >
            <Upload size={18} /> {loading === "commit" ? "Importing..." : "Import cases"}
          </button>
        </div>
        {error ? <div className="error-banner"><FailureMessage failure={error} /></div> : null}
      </section>

      {dryRun ? <SummaryBlock title="Dry-run summary" summary={dryRun} /> : null}
      {commitResult ? <SummaryBlock title="Import result" summary={commitResult} /> : null}

      <section className="content-band import-panel" aria-label="iPhone upload session">
        <div className="section-heading">
          <div>
            <h2>iPhone Upload Session</h2>
            <span>One-time code for the iPhone upload flow</span>
          </div>
        </div>
        <p className="muted-note">
          Copy these details to the iPhone upload screen. The code expires, can be used once, and should not be shared
          outside the import window.
        </p>
        <div className="form-actions">
          <button className="primary-button" type="button" onClick={() => void createUploadSession()} disabled={sessionLoading !== null}>
            <Upload size={18} /> {sessionLoading === "create" ? "Creating..." : "Create session"}
          </button>
          <button
            type="button"
            onClick={() => void refreshUploadSession()}
            disabled={!importSession || sessionLoading !== null}
          >
            <RefreshCw size={18} /> {sessionLoading === "refresh" ? "Refreshing..." : "Refresh status"}
          </button>
          <button
            type="button"
            onClick={() => void cancelUploadSession()}
            disabled={!importSession || sessionLoading !== null || !["pending", "dry_run_complete"].includes(importSession.status)}
          >
            <XCircle size={18} /> {sessionLoading === "cancel" ? "Cancelling..." : "Cancel session"}
          </button>
        </div>
        {sessionError ? <div className="error-banner"><FailureMessage failure={sessionError} /></div> : null}
        {importSession ? (
          <div className="session-status">
            <div>
              <span>Status</span>
              <strong>{importSession.status.replace(/_/g, " ")}</strong>
            </div>
            <div>
              <span>Expires</span>
              <strong>{formatDateTime(importSession.expiresAt)}</strong>
            </div>
            <div>
              <span>Session ID</span>
              <code className="session-id-value">{importSession.id}</code>
            </div>
            <div>
              <span>Allowed use</span>
              <strong>one upload</strong>
            </div>
          </div>
        ) : null}
        {uploadCode ? (
          <div className="upload-code-panel">
            <span>One-time upload code</span>
            <strong>{uploadCode}</strong>
            <div className="iphone-setup-fields" aria-label="iPhone setup details">
              <div>
                <span>Backend API URL</span>
                <code className="session-id-value">{webConfig.apiBaseUrl}</code>
              </div>
              <div>
                <span>Session ID</span>
                <code className="session-id-value">{importSession?.id}</code>
              </div>
            </div>
            <p className="muted-note">This code is shown only after session creation. Refreshing later will not return it.</p>
            <button className="primary-button setup-copy-button" type="button" onClick={() => void copyIphoneSetup()}>
              <Copy size={18} /> Copy iPhone Setup
            </button>
            {copyStatus === "copied" ? <p className="copy-status success">Copied. Paste these details on the iPhone.</p> : null}
            {copyStatus === "error" ? (
              <p className="copy-status error">Clipboard access was blocked. Copy the URL, session ID, and code manually.</p>
            ) : null}
          </div>
        ) : null}
      </section>

      {importSession?.dryRunSummary ? <SummaryBlock title="Session dry-run summary" summary={importSession.dryRunSummary} /> : null}
      {importSession?.commitSummary ? <SummaryBlock title="Session commit summary" summary={importSession.commitSummary} /> : null}

      <section className="content-band import-panel" aria-label="Backend data export">
        <div className="section-heading">
          <div>
            <h2>Export Backend Data</h2>
            <span>Admin-only metadata snapshot of all synced records</span>
          </div>
          <Download aria-hidden="true" />
        </div>
        <p className="muted-note">
          Downloads a JSON snapshot of all backend-held records including CDL cases, doctor contacts, patients, tasks,
          and assets. This export contains metadata only — no photos or clinical notes are stored server-side.
        </p>
        <div className="form-actions">
          <button
            className="primary-button"
            type="button"
            onClick={() => void exportBackendData()}
            disabled={exportLoading}
          >
            <Download size={18} /> {exportLoading ? "Exporting..." : "Export backend data (JSON)"}
          </button>
        </div>
        {exportDisabled ? (
          <p className="muted-note">Export is disabled on this backend. Contact the owner to enable BACKEND_EXPORT_ENABLED.</p>
        ) : null}
        {exportError ? <div className="error-banner"><FailureMessage failure={exportError} /></div> : null}
        {exportSummary ? <p className="muted-note" role="status">{exportSummary}</p> : null}
      </section>
    </div>
  );
}
