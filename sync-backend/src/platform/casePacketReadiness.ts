import type { CDLCaseRecord } from "../types";
import { canVerifyCDLCaseRequirement, hasCDLCaseRequirementEvidence } from "./cdlCasePacketAdapter";
import {
  getRequirementTemplate,
  type CaseProofTemplateKey,
  type RequirementDefinition,
  type RequirementEvidenceKind,
  type RequirementImportance
} from "./caseRequirementTemplates";

export type CaseProofPacketReadinessStatus =
  | "complete"
  | "incomplete"
  | "needs_confirmation"
  | "unsupported";
/**
 * `unverified` means Clinic Case Manager stores no field for this requirement,
 * so the case can neither confirm nor deny it. It is deliberately distinct from
 * `missing`, which means a tracked field is empty and can be fixed in the app.
 */
export type CaseProofPacketReadinessItemStatus =
  | "present"
  | "missing"
  | "unverified"
  | "not_applicable";

export interface CaseProofPacketReadinessItem {
  key: string;
  label: string;
  importance: RequirementImportance;
  evidenceKind: RequirementEvidenceKind;
  status: CaseProofPacketReadinessItemStatus;
  blocking: boolean;
}

export interface CaseProofPacketReadinessResponse {
  contractVersion: 1;
  caseId: string;
  templateKey: CaseProofTemplateKey | null;
  templateLabel: string;
  status: CaseProofPacketReadinessStatus;
  ready: boolean;
  counts: {
    required: number;
    present: number;
    missing: number;
    unverified: number;
    recommendedMissing: number;
  };
  items: CaseProofPacketReadinessItem[];
}

const UNSUPPORTED_TEMPLATE_LABEL = "Unsupported case type";

export function evaluateCasePacketReadiness(
  record: CDLCaseRecord
): CaseProofPacketReadinessResponse {
  const templateKey = resolveCaseProofTemplateKey(record);
  if (templateKey === null) {
    return {
      contractVersion: 1,
      caseId: record.id,
      templateKey: null,
      templateLabel: UNSUPPORTED_TEMPLATE_LABEL,
      status: "unsupported",
      ready: false,
      counts: {
        required: 0,
        present: 0,
        missing: 0,
        unverified: 0,
        recommendedMissing: 0
      },
      items: []
    };
  }

  const template = getRequirementTemplate(templateKey);
  const items = template.requirements.map((definition) =>
    evaluateRequirement(record, definition)
  );
  const requiredItems = items.filter((item) => item.importance === "required");
  const missing = requiredItems.filter((item) => item.status === "missing").length;
  const unverified = requiredItems.filter((item) => item.status === "unverified").length;
  // Unverified does not accuse the clinic of missing evidence, but it must still
  // block a positive readiness claim until a person or supported record confirms it.
  const ready = missing === 0 && unverified === 0;

  return {
    contractVersion: 1,
    caseId: record.id,
    templateKey,
    templateLabel: template.label,
    status: missing > 0 ? "incomplete" : unverified > 0 ? "needs_confirmation" : "complete",
    ready,
    counts: {
      required: requiredItems.length,
      present: requiredItems.filter((item) => item.status === "present").length,
      missing,
      unverified,
      recommendedMissing: items.filter(
        (item) => item.importance === "recommended" && item.status === "missing"
      ).length
    },
    items
  };
}

function caseTypeWords(value: string | null | undefined): string[] {
  return (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, " ")
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
}

// Canonical case-type labels the iPhone app stores (CDLCaseClassificationService).
// They carry no restoration word the rules below recognise, so they are matched
// only as an exact case type, and only when the product adds nothing beyond
// neutral descriptors. Any other product word (repair, reline, overdenture, bar,
// abutment, ...) keeps the case unsupported rather than showing a wrong checklist.
const CANONICAL_CASE_TYPE_LABELS: ReadonlyArray<{
  caseType: string;
  templateKey: CaseProofTemplateKey;
  neutralProductWords: ReadonlySet<string>;
}> = [
  {
    caseType: "rpd",
    templateKey: "partial_denture",
    neutralProductWords: new Set([
      "rpd", "removable", "cast", "metal", "framework", "frame", "acrylic", "flexible",
      "upper", "lower", "maxillary", "mandibular"
    ])
  },
  {
    caseType: "denture",
    templateKey: "complete_denture",
    neutralProductWords: new Set(["denture", "upper", "lower", "and", "maxillary", "mandibular"])
  },
  {
    caseType: "implant",
    templateKey: "implant_crown",
    // "Implant" is an umbrella label on the iPhone (crown, bridge, bar, overdenture,
    // abutment), so only a blank product or the label itself is accepted.
    neutralProductWords: new Set(["implant"])
  }
];

function resolveCanonicalCaseTypeLabel(
  record: Pick<CDLCaseRecord, "caseType" | "product">
): CaseProofTemplateKey | null {
  const caseType = caseTypeWords(record.caseType).join(" ");
  const label = CANONICAL_CASE_TYPE_LABELS.find((entry) => entry.caseType === caseType);
  if (!label) {
    return null;
  }
  const productWords = caseTypeWords(record.product);
  return productWords.every((word) => label.neutralProductWords.has(word))
    ? label.templateKey
    : null;
}

export function resolveCaseProofTemplateKey(
  record: Pick<CDLCaseRecord, "caseType" | "product">
): CaseProofTemplateKey | null {
  return resolveFromRestorationWords(record) ?? resolveCanonicalCaseTypeLabel(record);
}

function resolveFromRestorationWords(
  record: Pick<CDLCaseRecord, "caseType" | "product">
): CaseProofTemplateKey | null {
  const tokens = new Set([...caseTypeWords(record.caseType), ...caseTypeWords(record.product)]);

  if (tokens.has("implant") && tokens.has("crown")) {
    return "implant_crown";
  }
  const completeDenture = (tokens.has("complete") || tokens.has("full")) && tokens.has("denture");
  const partialDenture = tokens.has("partial") || (tokens.has("removable") && tokens.has("denture"));
  if (completeDenture && partialDenture) {
    return null;
  }
  if (completeDenture) {
    return "complete_denture";
  }
  if (partialDenture) {
    return "partial_denture";
  }
  if (tokens.has("bridge")) {
    return "bridge";
  }
  if (tokens.has("crown")) {
    return "single_crown";
  }
  return null;
}

function evaluateRequirement(
  record: CDLCaseRecord,
  definition: RequirementDefinition
): CaseProofPacketReadinessItem {
  const status: CaseProofPacketReadinessItemStatus =
    definition.importance === "conditional"
      ? "not_applicable"
      : !canVerifyCDLCaseRequirement(definition.key)
        ? "unverified"
        : hasCDLCaseRequirementEvidence(record, definition.key)
          ? "present"
          : "missing";

  return {
    key: definition.key,
    label: definition.label,
    importance: definition.importance,
    evidenceKind: definition.evidenceKind,
    status,
    blocking: definition.importance === "required" && (status === "missing" || status === "unverified")
  };
}
