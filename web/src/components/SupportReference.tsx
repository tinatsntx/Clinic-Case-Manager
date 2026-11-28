import { useState } from "react";
import { ApiError } from "../api/client";

export interface SupportDetails {
  requestId: string;
  failureCode?: string;
}

export type StaffFailure = string | { message: string; support: SupportDetails };

export function supportDetailsFrom(error: unknown): SupportDetails | undefined {
  if (!(error instanceof ApiError) || !error.requestId) return undefined;
  return { requestId: error.requestId, failureCode: error.failureCode };
}

export function staffFailure(message: string, error: unknown): StaffFailure {
  const support = supportDetailsFrom(error);
  return support ? { message, support } : message;
}

export function FailureMessage({ failure }: { failure: StaffFailure }) {
  if (typeof failure === "string") return <>{failure}</>;
  return <>{failure.message}<SupportReference details={failure.support} /></>;
}

export function SupportReference({ details }: { details?: SupportDetails }) {
  if (!details) return null;
  return <CopyableReference key={details.requestId + (details.failureCode ?? "")} details={details} />;
}

function CopyableReference({ details: { requestId, failureCode } }: { details: SupportDetails }) {
  const [copyStatus, setCopyStatus] = useState("");
  const [showFullDetails, setShowFullDetails] = useState(false);
  const detailsText = ["Request ID: " + requestId, failureCode ? "Failure code: " + failureCode : null]
    .filter(Boolean).join("\n");

  async function copyDetails() {
    try {
      await navigator.clipboard.writeText(detailsText);
      setCopyStatus("Support details copied.");
    } catch {
      // Insecure (http) desk contexts and denied permissions have no clipboard: show the
      // bounded details so staff can read or select them instead.
      setCopyStatus("Could not copy support details. Read them out instead:");
      setShowFullDetails(true);
    }
  }

  return (
    <span className="support-reference">
      <span>Support reference: {requestId.slice(0, 8)}</span>
      <button type="button" onClick={() => void copyDetails()}>Copy support details</button>
      <span role="status">{copyStatus}</span>
      {showFullDetails && <code className="support-reference-details">{detailsText}</code>}
    </span>
  );
}
