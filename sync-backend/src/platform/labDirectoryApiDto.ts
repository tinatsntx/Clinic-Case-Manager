import { z } from "zod";
import {
  caseProofLabVerificationStatusSchema,
  isManualLabSelectable,
  isSeamlessExchangeLabCandidate,
  labConnectionStatusSchema,
  labDirectoryEntryKindSchema,
  type LabDirectoryEntry,
  normalizeLabDirectoryEntry
} from "./labDirectory";
import {
  mapCaseProofLabDirectoryRow,
  type CaseProofLabDirectoryPersistenceRecord
} from "./labDirectoryPersistenceContract";

const boundedApiIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe lab directory API identifier.");

const boundedApiDisplayName = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 .,&'()/-]{0,159}$/u, "Expected a safe lab directory API display name.");

export const caseProofLabDirectoryApiDtoSchema = z
  .object({
    id: boundedApiIdentifier,
    entryKind: labDirectoryEntryKindSchema,
    displayName: boundedApiDisplayName,
    connectionStatus: labConnectionStatusSchema,
    caseProofVerificationStatus: caseProofLabVerificationStatusSchema,
    manualPacketAllowed: z.boolean(),
    seamlessExchangeEligible: z.boolean(),
    synthetic: z.boolean()
  })
  .strict();

export type CaseProofLabDirectoryApiDto = Readonly<z.infer<typeof caseProofLabDirectoryApiDtoSchema>>;

export interface CaseProofLabDirectoryListResponse {
  entries: readonly CaseProofLabDirectoryApiDto[];
}

export interface CaseProofLabDirectoryEntryResponse {
  entry: CaseProofLabDirectoryApiDto;
}

export function mapLabDirectoryEntryToApiDto(entryInput: unknown): CaseProofLabDirectoryApiDto | null {
  if (isCaseProofLabDirectoryPersistenceRecord(entryInput)) {
    return mapDirectoryPersistenceRecordToApiDto(entryInput);
  }

  const rowMapped = mapCaseProofLabDirectoryRow(entryInput);
  if (rowMapped.ok) {
    return mapDirectoryPersistenceRecordToApiDto(rowMapped.value);
  }

  const entry = normalizeLabDirectoryEntry(entryInput);
  if (!entry) {
    return null;
  }

  return mapDirectoryEntryToApiDto(entry);
}

export function buildLabDirectoryListResponse(entriesInput: readonly unknown[]): Readonly<CaseProofLabDirectoryListResponse> {
  const entries = entriesInput.flatMap((entryInput) => {
    const dto = mapLabDirectoryEntryToApiDto(entryInput);
    return dto === null ? [] : [dto];
  });

  return Object.freeze({ entries: Object.freeze([...entries]) });
}

export function buildLabDirectoryEntryResponse(
  entryInput: unknown
): Readonly<CaseProofLabDirectoryEntryResponse> | null {
  const dto = mapLabDirectoryEntryToApiDto(entryInput);
  return dto === null ? null : Object.freeze({ entry: dto });
}

export function isSafeLabDirectoryApiDto(value: unknown): value is CaseProofLabDirectoryApiDto {
  return caseProofLabDirectoryApiDtoSchema.safeParse(value).success;
}

function mapDirectoryEntryToApiDto(entry: Readonly<LabDirectoryEntry>): CaseProofLabDirectoryApiDto | null {
  const manualPacketAllowed = isManualLabSelectable(entry);
  const seamlessExchangeEligible = isSeamlessExchangeLabCandidate(entry);

  const parsed = caseProofLabDirectoryApiDtoSchema.safeParse({
    id: entry.labId,
    entryKind: entry.entryKind,
    displayName: entry.displayName,
    connectionStatus: entry.connectionStatus,
    caseProofVerificationStatus: entry.caseProofVerificationStatus,
    manualPacketAllowed,
    seamlessExchangeEligible,
    synthetic: entry.synthetic
  });

  return parsed.success ? Object.freeze({ ...parsed.data }) : null;
}

function isCaseProofLabDirectoryPersistenceRecord(
  entryInput: unknown
): entryInput is CaseProofLabDirectoryPersistenceRecord {
  return (
    typeof entryInput === "object" &&
    entryInput !== null &&
    "rowId" in entryInput &&
    "manualSelectable" in entryInput &&
    "seamlessExchangeCandidate" in entryInput &&
    "createdAt" in entryInput &&
    "updatedAt" in entryInput
  );
}

function mapDirectoryPersistenceRecordToApiDto(
  record: Readonly<CaseProofLabDirectoryPersistenceRecord>
): CaseProofLabDirectoryApiDto | null {
  const manualPacketAllowed = typeof record.manualSelectable === "boolean" ? record.manualSelectable : false;
  const seamlessExchangeEligible =
    typeof record.seamlessExchangeCandidate === "boolean"
      ? record.seamlessExchangeCandidate
      : false;

  const parsed = caseProofLabDirectoryApiDtoSchema.safeParse({
    id: record.labId,
    entryKind: record.entryKind,
    displayName: record.displayName,
    connectionStatus: record.connectionStatus,
    caseProofVerificationStatus: record.caseProofVerificationStatus,
    manualPacketAllowed,
    seamlessExchangeEligible,
    synthetic: record.synthetic
  });

  return parsed.success ? Object.freeze({ ...parsed.data }) : null;
}
