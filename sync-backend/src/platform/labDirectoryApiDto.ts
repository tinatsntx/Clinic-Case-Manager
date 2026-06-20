import { z } from "zod";
import {
  caseProofLabVerificationStatusSchema,
  isManualLabSelectable,
  isSeamlessExchangeLabCandidate,
  labConnectionStatusSchema,
  labDirectoryEntryKindSchema,
  normalizeLabDirectoryEntry
} from "./labDirectory";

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
  const entry = normalizeLabDirectoryEntry(entryInput);
  if (!entry) {
    return null;
  }

  const parsed = caseProofLabDirectoryApiDtoSchema.safeParse({
    id: entry.labId,
    entryKind: entry.entryKind,
    displayName: entry.displayName,
    connectionStatus: entry.connectionStatus,
    caseProofVerificationStatus: entry.caseProofVerificationStatus,
    manualPacketAllowed: isManualLabSelectable(entry),
    seamlessExchangeEligible: isSeamlessExchangeLabCandidate(entry),
    synthetic: entry.synthetic
  });

  return parsed.success ? Object.freeze({ ...parsed.data }) : null;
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
