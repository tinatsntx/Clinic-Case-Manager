import { z } from "zod";
import { caseProofExternalExchangeSendDeliveryChannelSchema } from "./caseProofExternalExchangeSendContract";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof external-exchange draft identifier.");

const timestampSchema = z.preprocess((value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return value;
}, z.string().refine((value) => /^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)), {
  message: "Expected ISO 8601 date-time string."
}));

export const caseProofExternalExchangeDraftActionClassSchema = z.enum([
  "caseproof_packet_submission",
  "caseproof_missing_info_request",
  "unmanaged_manual_packet_handoff",
  "unmanaged_missing_info_request",
  "in_house_status_handoff"
]);

export const caseProofExternalExchangeDraftStateSchema = z.enum([
  "prepared",
  "confirmed",
  "cancelled"
]);

export const caseProofExternalExchangeDraftPersistenceRowSchema = z
  .object({
    id: boundedIdentifier,
    created_by_account_id: boundedIdentifier,
    source_account_id: boundedIdentifier,
    target_lab_id: boundedIdentifier,
    target_lab_directory_entry_id: boundedIdentifier,
    linked_caseproof_account_id: boundedIdentifier.nullable(),
    reviewed_packet_id: boundedIdentifier,
    routing_decision_id: boundedIdentifier,
    routing_decision_version: boundedIdentifier,
    packet_review_version: boundedIdentifier,
    action_class: caseProofExternalExchangeDraftActionClassSchema,
    delivery_channel: caseProofExternalExchangeSendDeliveryChannelSchema,
    draft_state: caseProofExternalExchangeDraftStateSchema,
    idempotency_key_digest: boundedIdentifier,
    synthetic: z.boolean(),
    created_at: timestampSchema,
    updated_at: timestampSchema,
    confirmed_at: timestampSchema.nullable(),
    cancelled_at: timestampSchema.nullable(),
    deleted_at: timestampSchema.nullable()
  })
  .strict()
  .superRefine((row, context) => {
    if (row.created_by_account_id !== row.source_account_id) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["created_by_account_id"],
        message: "External-exchange draft rows must be created by the source account."
      });
    }

    const caseProofAction = row.action_class.startsWith("caseproof_");
    const unmanagedAction = row.action_class.startsWith("unmanaged_");
    const inHouseAction = row.action_class.startsWith("in_house_");

    if (caseProofAction && row.delivery_channel !== "caseproof_internal") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["delivery_channel"],
        message: "CaseProof draft rows require the internal CaseProof delivery channel."
      });
    }

    if (unmanagedAction && row.delivery_channel !== "manual_staff_handoff") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["delivery_channel"],
        message: "Unmanaged draft rows require manual staff handoff."
      });
    }

    if (inHouseAction && row.delivery_channel !== "in_house_internal") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["delivery_channel"],
        message: "In-house draft rows require the internal in-house channel."
      });
    }

    if (caseProofAction && row.linked_caseproof_account_id === null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linked_caseproof_account_id"],
        message: "CaseProof draft rows require a linked CaseProof lab account."
      });
    }

    if (!caseProofAction && row.linked_caseproof_account_id !== null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linked_caseproof_account_id"],
        message: "Only CaseProof draft rows may carry a linked CaseProof lab account."
      });
    }

    if (row.draft_state === "prepared" && (row.confirmed_at !== null || row.cancelled_at !== null)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["draft_state"],
        message: "Prepared draft rows must not carry terminal timestamps."
      });
    }

    if (row.draft_state === "confirmed" && (row.confirmed_at === null || row.cancelled_at !== null)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirmed_at"],
        message: "Confirmed draft rows require only a confirmed timestamp."
      });
    }

    if (row.draft_state === "cancelled" && (row.cancelled_at === null || row.confirmed_at !== null)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cancelled_at"],
        message: "Cancelled draft rows require only a cancelled timestamp."
      });
    }
  });

export type CaseProofExternalExchangeDraftActionClass = z.infer<
  typeof caseProofExternalExchangeDraftActionClassSchema
>;
export type CaseProofExternalExchangeDraftState = z.infer<typeof caseProofExternalExchangeDraftStateSchema>;
export type CaseProofExternalExchangeDraftPersistenceRow = z.infer<
  typeof caseProofExternalExchangeDraftPersistenceRowSchema
>;

export interface CaseProofExternalExchangeDraftPersistenceRecord {
  draftId: string;
  createdByAccountId: string;
  sourceAccountId: string;
  targetLabId: string;
  targetLabDirectoryEntryId: string;
  linkedCaseProofAccountId: string | null;
  reviewedPacketId: string;
  routingDecisionId: string;
  routingDecisionVersion: string;
  packetReviewVersion: string;
  actionClass: CaseProofExternalExchangeDraftActionClass;
  deliveryChannel: z.infer<typeof caseProofExternalExchangeSendDeliveryChannelSchema>;
  draftState: CaseProofExternalExchangeDraftState;
  idempotencyKeyDigest: string;
  synthetic: boolean;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  deletedAt: string | null;
  deleted: boolean;
  active: boolean;
  draftPersistenceAllowed: false;
  sendDispatchAllowed: false;
  labExchangeAllowed: false;
  statusEventWriteAllowed: false;
  labAcceptanceWriteAllowed: false;
  writesAllowed: false;
  publicLinkAllowed: false;
  attachmentStorageAllowed: false;
  aiRuntimeAllowed: false;
  productionPhiEntryAllowed: false;
}

export type CaseProofExternalExchangeDraftPersistenceFailureCode =
  | "invalid_external_exchange_draft_row";

export type CaseProofExternalExchangeDraftPersistenceResult<T> =
  | { ok: true; value: Readonly<T> }
  | { ok: false; code: CaseProofExternalExchangeDraftPersistenceFailureCode; message: string };

function success<T extends object>(value: T): CaseProofExternalExchangeDraftPersistenceResult<T> {
  return Object.freeze({ ok: true, value: Object.freeze({ ...value }) });
}

function failure<T>(
  code: CaseProofExternalExchangeDraftPersistenceFailureCode,
  message: string
): CaseProofExternalExchangeDraftPersistenceResult<T> {
  return Object.freeze({ ok: false, code, message });
}

export function mapCaseProofExternalExchangeDraftRow(
  input: unknown
): CaseProofExternalExchangeDraftPersistenceResult<CaseProofExternalExchangeDraftPersistenceRecord> {
  const parsed = caseProofExternalExchangeDraftPersistenceRowSchema.safeParse(input);
  if (!parsed.success) {
    return failure(
      "invalid_external_exchange_draft_row",
      "External-exchange draft row failed the persistence row contract."
    );
  }

  const deleted = parsed.data.deleted_at !== null;

  return success({
    draftId: parsed.data.id,
    createdByAccountId: parsed.data.created_by_account_id,
    sourceAccountId: parsed.data.source_account_id,
    targetLabId: parsed.data.target_lab_id,
    targetLabDirectoryEntryId: parsed.data.target_lab_directory_entry_id,
    linkedCaseProofAccountId: parsed.data.linked_caseproof_account_id,
    reviewedPacketId: parsed.data.reviewed_packet_id,
    routingDecisionId: parsed.data.routing_decision_id,
    routingDecisionVersion: parsed.data.routing_decision_version,
    packetReviewVersion: parsed.data.packet_review_version,
    actionClass: parsed.data.action_class,
    deliveryChannel: parsed.data.delivery_channel,
    draftState: parsed.data.draft_state,
    idempotencyKeyDigest: parsed.data.idempotency_key_digest,
    synthetic: parsed.data.synthetic,
    createdAt: parsed.data.created_at,
    updatedAt: parsed.data.updated_at,
    confirmedAt: parsed.data.confirmed_at,
    cancelledAt: parsed.data.cancelled_at,
    deletedAt: parsed.data.deleted_at,
    deleted,
    active: !deleted && parsed.data.draft_state === "prepared",
    draftPersistenceAllowed: false,
    sendDispatchAllowed: false,
    labExchangeAllowed: false,
    statusEventWriteAllowed: false,
    labAcceptanceWriteAllowed: false,
    writesAllowed: false,
    publicLinkAllowed: false,
    attachmentStorageAllowed: false,
    aiRuntimeAllowed: false,
    productionPhiEntryAllowed: false
  });
}

export function isActiveCaseProofExternalExchangeDraftRow(input: unknown): boolean {
  const mapped = mapCaseProofExternalExchangeDraftRow(input);
  return mapped.ok && mapped.value.active;
}

export function isDeletedCaseProofExternalExchangeDraftRow(input: unknown): boolean {
  const mapped = mapCaseProofExternalExchangeDraftRow(input);
  return mapped.ok && mapped.value.deleted;
}
