import {
  casePacketSchema,
  evaluateCasePacketCompleteness,
  type CasePacket,
  type CasePacketIssue,
  type CasePacketRequirement
} from "./casePacket";

export const caseProofTemplateKeys = [
  "single_crown",
  "bridge",
  "implant_crown",
  "partial_denture",
  "complete_denture"
] as const;

export type CaseProofTemplateKey = (typeof caseProofTemplateKeys)[number];

export type RequirementEvidenceKind =
  | "scalar_field"
  | "photo_expected"
  | "scan_or_impression_expected"
  | "document_expected"
  | "human_confirmation";

export type RequirementImportance = "required" | "recommended" | "conditional";

export interface RequirementDefinition {
  key: string;
  label: string;
  evidenceKind: RequirementEvidenceKind;
  importance: RequirementImportance;
  appliesWhen?: string;
  waiverAllowed: boolean;
  waiverRequiresReason: boolean;
}

export interface CaseRequirementTemplate {
  templateKey: CaseProofTemplateKey;
  label: string;
  requirements: RequirementDefinition[];
}

export interface TemplateRequirementEvaluation {
  templateKey: CaseProofTemplateKey;
  ready: boolean;
  issues: CasePacketIssue[];
}

const commonRequiredRequirements: RequirementDefinition[] = [
  scalar("patient_display_key", "Patient display key", "required"),
  scalar("provider", "Provider", "required"),
  scalar("doctor_case_id", "Doctor case ID", "required"),
  scalar("material_or_product", "Material or product", "required"),
  scalar("requested_return_date", "Requested return date", "required")
];

const restorativeEvidenceRequirements: RequirementDefinition[] = [
  scalar("shade", "Shade", "required", "Required for shade-bearing restorative work."),
  expected("scan_or_impression", "Scan or impression", "scan_or_impression_expected", "required"),
  expected("bite", "Bite record", "human_confirmation", "required"),
  expected("opposing", "Opposing model or scan", "human_confirmation", "required"),
  expected("prep_photo", "Preparation photo", "photo_expected", "recommended"),
  expected("shade_photo", "Shade photo", "photo_expected", "recommended"),
  expected("stump_shade", "Stump shade", "photo_expected", "conditional", "Recommended when restorative context needs stump shade evidence.")
];

const templates: Record<CaseProofTemplateKey, CaseRequirementTemplate> = {
  single_crown: {
    templateKey: "single_crown",
    label: "Single Crown",
    requirements: [
      ...commonRequiredRequirements,
      scalar("tooth_number", "Tooth number", "required"),
      scalar("case_type_or_product", "Case type or product", "required"),
      ...restorativeEvidenceRequirements
    ]
  },
  bridge: {
    templateKey: "bridge",
    label: "Bridge",
    requirements: [
      ...commonRequiredRequirements,
      scalar("bridge_units", "Bridge units", "required"),
      scalar("abutment_teeth", "Abutment teeth", "required"),
      scalar("pontic_teeth", "Pontic teeth", "required"),
      scalar("case_type_or_product", "Case type or product", "required"),
      ...restorativeEvidenceRequirements
    ]
  },
  implant_crown: {
    templateKey: "implant_crown",
    label: "Implant Crown",
    requirements: [
      ...commonRequiredRequirements,
      scalar("implant_site", "Implant site or tooth", "required"),
      scalar("implant_system", "Implant system", "required"),
      scalar("implant_platform", "Implant platform", "required"),
      scalar("screw_retained_or_cement_retained", "Screw-retained or cement-retained", "required"),
      scalar("custom_abutment_requested", "Custom abutment requested", "required"),
      expected("implant_parts_confirmed", "Implant parts confirmed", "human_confirmation", "required"),
      scalar("case_type_or_product", "Case type or product", "required"),
      ...restorativeEvidenceRequirements,
      expected("implant_tissue_photo", "Tissue or implant site photo", "photo_expected", "recommended")
    ]
  },
  partial_denture: {
    templateKey: "partial_denture",
    label: "Removable Partial Denture",
    requirements: [
      ...commonRequiredRequirements,
      scalar("case_type_or_product", "Case type or product", "required"),
      scalar("prescribed_arch", "Prescribed arch", "required"),
      scalar("shade", "Shade", "recommended", "Recommended when replacement teeth require a shade."),
      expected(
        "working_model_or_impression",
        "Working model or impression",
        "scan_or_impression_expected",
        "required"
      ),
      expected("opposing", "Opposing model or impression", "human_confirmation", "required"),
      expected("bite", "Bite record", "human_confirmation", "required"),
      expected("partial_design", "Partial design markings or instructions", "human_confirmation", "required"),
      expected("rx_consistency", "Prescription and physical evidence agree", "human_confirmation", "required")
    ]
  },
  complete_denture: {
    templateKey: "complete_denture",
    label: "Complete Denture",
    requirements: [
      ...commonRequiredRequirements,
      scalar("case_type_or_product", "Case type or product", "required"),
      scalar("prescribed_arch", "Prescribed arch", "required"),
      scalar("shade", "Shade", "recommended", "Recommended when denture teeth require a shade."),
      expected("working_model_or_impression", "Working model or impression", "scan_or_impression_expected", "required"),
      expected("opposing", "Opposing model or impression", "human_confirmation", "required"),
      expected("bite", "Jaw relation or bite record", "human_confirmation", "required"),
      expected("complete_design", "Complete denture setup instructions", "human_confirmation", "required"),
      expected("rx_consistency", "Prescription and physical evidence agree", "human_confirmation", "required")
    ]
  }
};

export function isCaseProofTemplateKey(value: unknown): value is CaseProofTemplateKey {
  return typeof value === "string" && caseProofTemplateKeys.includes(value as CaseProofTemplateKey);
}

export function listRequirementTemplates(): CaseRequirementTemplate[] {
  return Object.values(templates).map(cloneTemplate);
}

export function getRequirementTemplate(templateKey: CaseProofTemplateKey): CaseRequirementTemplate {
  const template = templates[templateKey];
  if (!template) {
    throw new Error(`Unknown CaseProof template key: ${templateKey}`);
  }
  return cloneTemplate(template);
}

export function requirementsForTemplate(templateKey: CaseProofTemplateKey): RequirementDefinition[] {
  return getRequirementTemplate(templateKey).requirements;
}

export function evaluateTemplateRequirements(
  templateKey: CaseProofTemplateKey,
  packetInput: unknown
): TemplateRequirementEvaluation {
  const template = getRequirementTemplate(templateKey);
  const parsed = casePacketSchema.safeParse(packetInput);
  if (!parsed.success) {
    const contractIssues = evaluateCasePacketCompleteness(packetInput, [], []).issues;
    return {
      templateKey,
      ready: false,
      issues: contractIssues.length > 0
        ? contractIssues
        : [{ code: "invalid_case_packet", message: "Case packet failed contract validation." }]
    };
  }

  const packet = parsed.data;
  const requiredRequirementKeys = template.requirements
    .filter((definition) => definition.importance === "required" && definition.evidenceKind !== "scalar_field")
    .map((definition) => definition.key);
  const baseCompleteness = evaluateCasePacketCompleteness(packet, [], requiredRequirementKeys);
  const requirementSummary = new Map(packet.requirementSummary.map((requirement) => [requirement.requirementKey, requirement]));
  const issues: CasePacketIssue[] = [...baseCompleteness.issues];

  for (const definition of template.requirements) {
    const packetRequirement = requirementSummary.get(definition.key);
    if (packetRequirement?.status === "waived" && definition.waiverRequiresReason && !packetRequirement.waiverReason) {
      issues.push({
        code: "waiver_reason_required",
        requirementKey: definition.key,
        message: `${definition.key} was waived without a waiver reason.`
      });
    }

    if (
      definition.importance === "required" &&
      definition.evidenceKind === "scalar_field" &&
      !scalarRequirementPresent(definition.key, packet, packetRequirement)
    ) {
      issues.push(missingRequirementIssue(definition));
    }

  }

  return { templateKey, ready: issues.length === 0, issues };
}

function scalar(key: string, label: string, importance: RequirementImportance, appliesWhen?: string): RequirementDefinition {
  return {
    key,
    label,
    evidenceKind: "scalar_field",
    importance,
    appliesWhen,
    waiverAllowed: true,
    waiverRequiresReason: true
  };
}

function expected(
  key: string,
  label: string,
  evidenceKind: RequirementEvidenceKind,
  importance: RequirementImportance,
  appliesWhen?: string
): RequirementDefinition {
  return {
    key,
    label,
    evidenceKind,
    importance,
    appliesWhen,
    waiverAllowed: true,
    waiverRequiresReason: true
  };
}

function scalarRequirementPresent(
  key: string,
  packet: CasePacket,
  requirement: CasePacketRequirement | undefined
): boolean {
  if (requirementReceivedOrWaived(requirement)) {
    return true;
  }

  switch (key) {
    case "patient_display_key":
      return present(packet.patientDisplayKey);
    case "provider":
      return present(packet.providerName);
    case "doctor_case_id":
      return present(packet.doctorCaseId);
    case "tooth_number":
    case "implant_site":
      return present(packet.tooth);
    case "case_type_or_product":
      return present(packet.caseType) || present(packet.product);
    case "material_or_product":
      return present(packet.product);
    case "shade":
      return present(packet.shade);
    case "requested_return_date":
      return present(packet.requestedReturnDate);
    default:
      return false;
  }
}

function requirementReceivedOrWaived(requirement: CasePacketRequirement | undefined): boolean {
  return !!requirement && (requirement.status === "received" || requirement.status === "waived" || requirement.status === "not_applicable");
}

function missingRequirementIssue(definition: RequirementDefinition): CasePacketIssue {
  return {
    code: "missing_required_requirement",
    requirementKey: definition.key,
    message: `${definition.key} is required for this CaseProof template.`
  };
}

function present(value: string | null): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function cloneTemplate(template: CaseRequirementTemplate): CaseRequirementTemplate {
  return {
    templateKey: template.templateKey,
    label: template.label,
    requirements: template.requirements.map((requirement) => ({ ...requirement }))
  };
}
