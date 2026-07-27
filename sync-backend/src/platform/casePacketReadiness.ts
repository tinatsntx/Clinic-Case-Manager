import type { CDLCaseRecord } from "../types";
import { hasCDLCaseRequirementEvidence } from "./cdlCasePacketAdapter";
import {
  getRequirementTemplate,
  type CaseProofTemplateKey,
  type RequirementDefinition,
  type RequirementEvidenceKind,
  type RequirementImportance
} from "./caseRequirementTemplates";

export type CaseProofPacketReadinessStatus = "complete" | "incomplete" | "unsupported";
export type CaseProofPacketReadinessItemStatus = "present" | "missing" | "not_applicable";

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
  const ready = missing === 0;

  return {
    contractVersion: 1,
    caseId: record.id,
    templateKey,
    templateLabel: template.label,
    status: ready ? "complete" : "incomplete",
    ready,
    counts: {
      required: requiredItems.length,
      present: requiredItems.filter((item) => item.status === "present").length,
      missing,
      recommendedMissing: items.filter(
        (item) => item.importance === "recommended" && item.status === "missing"
      ).length
    },
    items
  };
}

export function resolveCaseProofTemplateKey(
  record: Pick<CDLCaseRecord, "caseType" | "product">
): CaseProofTemplateKey | null {
  const words = `${record.caseType ?? ""} ${record.product ?? ""}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, " ")
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  const tokens = new Set(words);

  if (tokens.has("implant") && tokens.has("crown")) {
    return "implant_crown";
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
      : hasCDLCaseRequirementEvidence(record, definition.key)
        ? "present"
        : "missing";

  return {
    key: definition.key,
    label: definition.label,
    importance: definition.importance,
    evidenceKind: definition.evidenceKind,
    status,
    blocking: definition.importance === "required" && status === "missing"
  };
}
