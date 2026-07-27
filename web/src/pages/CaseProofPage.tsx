// Compatibility entrypoint for existing imports and focused workbench tests.
// Route-level CaseProof composition lives under ./caseproof.
export { CaseProofPage } from "./caseproof/CaseProofTrialWorkbench";
export type {
  CaseProofModuleView,
  CaseProofPageProps,
  CaseProofTrialWorkspaceClient
} from "./caseproof/CaseProofTypes";
