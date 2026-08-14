import type { RefObject } from "react";
import { KeyRound, Play, Plus } from "lucide-react";
import { StatusPill } from "../../components/StatusPill";

type CaseProofTone = "neutral" | "good" | "warn" | "danger";
type TrialWorkspacePath = "create" | "join";
type TrialStageState = "complete" | "blocked" | "current" | "upcoming";

interface CaseProofTrialHomeEntry {
  eyebrowLabel: string;
  title: string;
  detail: string;
  progressLabel: string;
  actionLabel: string;
  boundaryLabel: string;
  tone: CaseProofTone;
  disabled: boolean;
}

interface CaseProofTrialHomeStage {
  label: string;
  state: TrialStageState;
  statusLabel: string;
}

interface CaseProofTrialHomeProps {
  entry: CaseProofTrialHomeEntry;
  onActivateEntry: () => void;
  singlePrimaryAction?: boolean;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  ownerActionLabel?: string;
  onOwnerAction?: () => void;
  workspaceActionLabel?: string;
  onWorkspaceAction?: () => void;
  canChooseWorkspacePath: boolean;
  workspacePath: TrialWorkspacePath;
  lifecycleBusy: boolean;
  onSelectWorkspacePath: (path: TrialWorkspacePath) => void;
  accessLabel: string;
  workspaceLabel: string;
  contextLabel: string;
  contextValue: string;
  stages: readonly CaseProofTrialHomeStage[];
  showJoinClaimEntry: boolean;
  joinClaimBusy: boolean;
  joinClaimCodeInputRef: RefObject<HTMLInputElement>;
  joinClaimCodeInput: string;
  onJoinClaimCodeInputChange: (value: string) => void;
  onJoinWithClaimCode: () => void;
  joinClaimStatusMessage: string;
}

export function CaseProofTrialHome({
  entry,
  onActivateEntry,
  singlePrimaryAction = false,
  secondaryActionLabel,
  onSecondaryAction,
  ownerActionLabel,
  onOwnerAction,
  workspaceActionLabel,
  onWorkspaceAction,
  canChooseWorkspacePath,
  workspacePath,
  lifecycleBusy,
  onSelectWorkspacePath,
  accessLabel,
  workspaceLabel,
  contextLabel,
  contextValue,
  stages,
  showJoinClaimEntry,
  joinClaimBusy,
  joinClaimCodeInputRef,
  joinClaimCodeInput,
  onJoinClaimCodeInputChange,
  onJoinWithClaimCode,
  joinClaimStatusMessage
}: CaseProofTrialHomeProps) {
  return (
    <section className="caseproof-demo-entry" aria-label="CaseProof Trial Home">
      <div className="caseproof-demo-entry-copy">
        <span>{entry.eyebrowLabel}</span>
        <h2>{entry.title}</h2>
        <p>{entry.detail}</p>
      </div>
      <div
        className="caseproof-demo-entry-action"
        aria-label="CaseProof trial primary action"
        aria-live="polite"
      >
        <StatusPill tone={entry.tone}>{entry.progressLabel}</StatusPill>
        {!showJoinClaimEntry ? (
          <>
            <button type="button" onClick={onActivateEntry} disabled={entry.disabled}>
              <Play size={17} />
              {entry.actionLabel}
            </button>
            {!singlePrimaryAction && secondaryActionLabel && onSecondaryAction ? (
              <button type="button" onClick={onSecondaryAction}>
                {secondaryActionLabel}
              </button>
            ) : null}
            {!singlePrimaryAction && ownerActionLabel && onOwnerAction ? (
              <button type="button" onClick={onOwnerAction}>
                {ownerActionLabel}
              </button>
            ) : null}
            {!singlePrimaryAction && workspaceActionLabel && onWorkspaceAction ? (
              <button type="button" onClick={onWorkspaceAction}>
                {workspaceActionLabel}
              </button>
            ) : null}
          </>
        ) : null}
      </div>
      {canChooseWorkspacePath ? (
        <div className="caseproof-demo-entry-mode" role="group" aria-label="Trial workspace path">
          <button
            type="button"
            className={workspacePath === "create" ? "is-active" : ""}
            aria-pressed={workspacePath === "create"}
            disabled={lifecycleBusy}
            onClick={() => onSelectWorkspacePath("create")}
          >
            <Plus size={17} />
            Create workspace
          </button>
          <button
            type="button"
            className={workspacePath === "join" ? "is-active" : ""}
            aria-pressed={workspacePath === "join"}
            disabled={lifecycleBusy}
            onClick={() => onSelectWorkspacePath("join")}
          >
            <KeyRound size={17} />
            Join with code
          </button>
        </div>
      ) : null}
      <div className="caseproof-demo-entry-facts" aria-label="CaseProof trial home status">
        <div>
          <span>Access</span>
          <strong>{accessLabel}</strong>
        </div>
        <div>
          <span>Workspace</span>
          <strong>{workspaceLabel}</strong>
        </div>
        <div>
          <span>{contextLabel}</span>
          <strong>{contextValue}</strong>
        </div>
        <div>
          <span>Data boundary</span>
          <strong>Synthetic only</strong>
        </div>
      </div>
      <ol className="caseproof-trial-progress" aria-label="CaseProof trial progress">
        {stages.map((stage, index) => (
          <li
            key={stage.label}
            data-state={stage.state}
            aria-current={stage.state === "current" || stage.state === "blocked" ? "step" : undefined}
          >
            <span>{index + 1}</span>
            <strong>{stage.label}</strong>
            <small>{stage.statusLabel}</small>
          </li>
        ))}
      </ol>
      {showJoinClaimEntry ? (
        <div
          className="caseproof-demo-entry-join"
          role="group"
          aria-label="Join synthetic trial code"
          aria-busy={joinClaimBusy}
        >
          <div className="caseproof-demo-entry-join-form">
            <label htmlFor="caseproof-join-claim-code" className="sr-only">
              Synthetic trial code
            </label>
            <input
              ref={joinClaimCodeInputRef}
              id="caseproof-join-claim-code"
              type="password"
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              maxLength={40}
              placeholder="CPTRIAL-"
              value={joinClaimCodeInput}
              onChange={(event) => onJoinClaimCodeInputChange(event.currentTarget.value)}
              aria-describedby="caseproof-join-claim-status"
            />
            <button type="button" onClick={onJoinWithClaimCode} disabled={lifecycleBusy}>
              <Play size={17} />
              {joinClaimBusy ? "Joining workspace" : "Join workspace"}
            </button>
          </div>
          <p
            id="caseproof-join-claim-status"
            className="caseproof-demo-entry-join-status"
            role="status"
            aria-live="polite"
          >
            {joinClaimStatusMessage}
          </p>
        </div>
      ) : null}
      <small>{entry.boundaryLabel}</small>
    </section>
  );
}
