import type { CDLCaseRecord } from "../types";
import type { AccountScope } from "./accountIsolation";
import type { CasePacket, CasePacketIssue, CasePacketRequirement } from "./casePacket";
import { casePacketSchema, evaluateCasePacketCompleteness, evaluateCasePacketExchangeEligibility } from "./casePacket";
import {
  evaluateLabRouting,
  type LabRoutingDecision,
  type LabRoutingMode,
  type LabRoutingTarget
} from "./labRouting";

export interface BuildCasePacketFromCDLCaseOptions {
  sourceAccountScope: AccountScope;
  targetLabId: string;
  routingMode: LabRoutingMode;
  targetLabAccountId?: string | null;
  targetLabVerifiedCaseProof?: boolean;
  ownerApprovedExternalExchange?: boolean;
}

export interface CDLCasePacketSourceMetadata {
  sourceRecordType: "cdlCaseLog";
  sourceRecordId: string;
  labDisplayName: string;
  labIdentityTrusted: false;
  digitalCase: boolean | null;
  deliveryMode: string | null;
  needsReview: boolean;
}

export type CDLCasePacketReviewSignalCode = "source_needs_review";

export interface CDLCasePacketReviewSignal {
  code: CDLCasePacketReviewSignalCode;
  message: string;
}

export interface CDLCasePacketAdapterResult {
  packet: CasePacket;
  sourceMetadata: CDLCasePacketSourceMetadata;
  packetIssues: CasePacketIssue[];
  reviewSignals: CDLCasePacketReviewSignal[];
  routingDecision: LabRoutingDecision;
  exchangeEligible: boolean;
}

const BASELINE_REQUIREMENTS = [
  "patient_display_key",
  "provider",
  "case_type_or_product",
  "tooth",
  "requested_return_date",
  "doctor_case_id",
  "shade_when_restorative"
];

export function buildCasePacketFromCDLCase(
  record: CDLCaseRecord,
  options: BuildCasePacketFromCDLCaseOptions
): CDLCasePacketAdapterResult {
  const caseType = textOrNull(record.caseType);
  const product = textOrNull(record.product);
  const providerName = textOrNull(record.providerName);
  const packet: CasePacket = {
    packetId: `cdl:${record.id}`,
    sourceAccountId: options.sourceAccountScope.accountId,
    targetLabId: options.targetLabId,
    routingMode: options.routingMode,
    patientDisplayKey: textOrNull(record.patientIdentifier) ?? "SYNTHETIC, S0000",
    providerName: providerName ?? "Unspecified provider",
    caseType: caseType ?? product ?? "unspecified_case_type",
    product,
    tooth: textOrNull(record.tooth),
    shade: textOrNull(record.shade),
    requestedReturnDate: record.requestedReturnDate,
    doctorCaseId: textOrNull(record.doctorCaseId),
    requirementSummary: buildRequirementSummary(record)
  };

  const parsedPacket = casePacketSchema.safeParse(packet);
  const safePacket = parsedPacket.success ? parsedPacket.data : packet;
  const routingTarget = buildRoutingTarget(safePacket, options);
  const routingDecision = evaluateLabRouting({
    sourceAccount: options.sourceAccountScope,
    targetLab: routingTarget
  });
  const exchangeEligibility = evaluateCasePacketExchangeEligibility({
    accountScope: options.sourceAccountScope,
    packet: safePacket,
    targetLab: routingTarget
  });
  const packetIssues = evaluateCasePacketCompleteness(safePacket, [], BASELINE_REQUIREMENTS).issues;

  return {
    packet: safePacket,
    sourceMetadata: {
      sourceRecordType: "cdlCaseLog",
      sourceRecordId: record.id,
      labDisplayName: record.labName,
      labIdentityTrusted: false,
      digitalCase: record.digitalCase,
      deliveryMode: record.deliveryMode,
      needsReview: record.needsReview
    },
    packetIssues: [...packetIssues, ...exchangeEligibility.issues],
    reviewSignals: record.needsReview
      ? [
          {
            code: "source_needs_review",
            message: "Source CDL case was already marked as needing review."
          }
        ]
      : [],
    routingDecision,
    exchangeEligible: exchangeEligibility.eligible
  };
}

function buildRoutingTarget(packet: CasePacket, options: BuildCasePacketFromCDLCaseOptions): LabRoutingTarget {
  const caseproofVerified = options.routingMode === "caseproof_lab" && options.targetLabVerifiedCaseProof === true;
  return {
    targetLabId: packet.targetLabId,
    targetLabAccountId: options.targetLabAccountId ?? null,
    routingMode: options.routingMode,
    caseproofEnabled: caseproofVerified,
    caseproofVerified,
    ownerApprovedExternalExchange: options.ownerApprovedExternalExchange === true
  };
}

function buildRequirementSummary(record: CDLCaseRecord): CasePacketRequirement[] {
  const shadeRequired = isShadeBearingRestorativeWork(record);
  return [
    requirement("patient_display_key", packetStatus(record, "patient_display_key")),
    requirement("provider", packetStatus(record, "provider")),
    requirement("case_type_or_product", packetStatus(record, "case_type_or_product")),
    requirement("tooth", packetStatus(record, "tooth")),
    requirement("requested_return_date", packetStatus(record, "requested_return_date")),
    requirement("doctor_case_id", packetStatus(record, "doctor_case_id")),
    requirement(
      "shade_when_restorative",
      shadeRequired ? packetStatus(record, "shade") : "not_applicable"
    )
  ];
}

/**
 * Returns status-only evidence for requirement keys represented by the CDL case
 * contract. It intentionally does not infer photos, files, impressions, or human
 * confirmations from descriptive text.
 */
export function hasCDLCaseRequirementEvidence(
  record: CDLCaseRecord,
  requirementKey: string
): boolean {
  switch (requirementKey) {
    case "patient_display_key":
      return textOrNull(record.patientIdentifier) !== null;
    case "provider":
      return textOrNull(record.providerName) !== null;
    case "doctor_case_id":
      return textOrNull(record.doctorCaseId) !== null;
    case "material_or_product":
      return textOrNull(record.product) !== null;
    case "requested_return_date":
      return textOrNull(record.requestedReturnDate) !== null;
    case "tooth":
    case "tooth_number":
    case "implant_site":
      return textOrNull(record.tooth) !== null;
    case "case_type_or_product":
      return textOrNull(record.caseType) !== null || textOrNull(record.product) !== null;
    case "shade":
    case "shade_when_restorative":
      return textOrNull(record.shade) !== null;
    default:
      return false;
  }
}

function packetStatus(
  record: CDLCaseRecord,
  requirementKey: string
): CasePacketRequirement["status"] {
  return hasCDLCaseRequirementEvidence(record, requirementKey) ? "received" : "missing";
}

function requirement(
  requirementKey: string,
  status: CasePacketRequirement["status"]
): CasePacketRequirement {
  return {
    requirementKey,
    status,
    waiverReason: null
  };
}

function isShadeBearingRestorativeWork(record: CDLCaseRecord): boolean {
  const label = `${record.caseType ?? ""} ${record.product ?? ""}`.toLowerCase();
  return /\b(crown|bridge|veneer|implant|denture|partial|zirconia|emax|shade)\b/u.test(label);
}

function textOrNull(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
