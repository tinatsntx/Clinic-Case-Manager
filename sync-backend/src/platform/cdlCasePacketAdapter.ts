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
 * Requirement keys the CDL case contract can actually answer. Any key absent
 * from this map has no backing field in Clinic Case Manager, so the record can
 * neither confirm nor deny it. Callers must not report those keys as "missing":
 * see `canVerifyCDLCaseRequirement`.
 */
const CDL_CASE_REQUIREMENT_EVIDENCE: Record<string, (record: CDLCaseRecord) => boolean> = {
  patient_display_key: (record) => textOrNull(record.patientIdentifier) !== null,
  provider: (record) => textOrNull(record.providerName) !== null,
  doctor_case_id: (record) => textOrNull(record.doctorCaseId) !== null,
  material_or_product: (record) => textOrNull(record.product) !== null,
  requested_return_date: (record) => textOrNull(record.requestedReturnDate) !== null,
  tooth: (record) => textOrNull(record.tooth) !== null,
  tooth_number: (record) => textOrNull(record.tooth) !== null,
  implant_site: (record) => textOrNull(record.tooth) !== null,
  case_type_or_product: (record) =>
    textOrNull(record.caseType) !== null || textOrNull(record.product) !== null,
  shade: (record) => textOrNull(record.shade) !== null,
  shade_when_restorative: (record) => textOrNull(record.shade) !== null
};

/**
 * Reports whether Clinic Case Manager stores a field that can decide this
 * requirement. Photos, scans, impressions, bite records, and human
 * confirmations are not stored, so they are unverifiable rather than missing.
 */
export function canVerifyCDLCaseRequirement(requirementKey: string): boolean {
  return Object.prototype.hasOwnProperty.call(CDL_CASE_REQUIREMENT_EVIDENCE, requirementKey);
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
  return CDL_CASE_REQUIREMENT_EVIDENCE[requirementKey]?.(record) ?? false;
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
