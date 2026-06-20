import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildLabDirectoryEntryResponse,
  buildLabDirectoryListResponse,
  caseProofLabDirectoryApiDtoSchema,
  isSafeLabDirectoryApiDto,
  mapLabDirectoryEntryToApiDto,
  type CaseProofLabDirectoryApiDto
} from "../src/platform/labDirectoryApiDto";
import type { LabDirectoryEntry } from "../src/platform/labDirectory";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const srcRoot = fileURLToPath(new URL("../src", import.meta.url));
const migrationsDir = fileURLToPath(new URL("../src/db/migrations", import.meta.url));
const dtoDoc = fileURLToPath(new URL("../../docs/caseproof-lab-directory-api-dto-contract.md", import.meta.url));

const expectedDtoKeys = [
  "caseProofVerificationStatus",
  "connectionStatus",
  "displayName",
  "entryKind",
  "id",
  "manualPacketAllowed",
  "seamlessExchangeEligible",
  "synthetic"
];

const deniedDtoPattern =
  /createdByAccountId|owningAccountId|linkedCaseProofAccountId|accountId|patient|casePacket|missingInfo|routingDecision|attachment|ocr|ai|raw|payload|bytes|notes/i;

function entry(overrides: Partial<LabDirectoryEntry> = {}): LabDirectoryEntry {
  return {
    labId: "lab-alpha",
    displayName: "Alpha Dental Lab",
    entryKind: "unmanaged_lab",
    connectionStatus: "not_connected",
    caseProofVerificationStatus: "not_applicable",
    owningAccountId: null,
    linkedCaseProofAccountId: null,
    createdByAccountId: "acct-doctor-office",
    synthetic: false,
    ...overrides
  };
}

function sourceFilesUnder(pathname: string): string[] {
  const entries = readdirSync(pathname);
  const files: string[] = [];

  for (const entryName of entries) {
    const fullPath = join(pathname, entryName);
    const stat = statSync(fullPath);

    if (stat.isDirectory()) {
      files.push(...sourceFilesUnder(fullPath));
    } else if (entryName.endsWith(".ts") || entryName.endsWith(".tsx")) {
      files.push(fullPath);
    }
  }

  return files;
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function expectExactDtoKeys(dto: CaseProofLabDirectoryApiDto): void {
  const keys = Object.keys(dto).sort();
  expect(keys).toEqual(expectedDtoKeys);
  expect(keys.join("|")).not.toMatch(deniedDtoPattern);
  expect(JSON.stringify(dto)).not.toMatch(deniedDtoPattern);
}

describe("CaseProof lab directory API DTO contract", () => {
  it("maps valid lab-directory entries to the exact minimized API DTO shape", () => {
    const dto = mapLabDirectoryEntryToApiDto(entry());

    expect(dto).toEqual({
      id: "lab-alpha",
      entryKind: "unmanaged_lab",
      displayName: "Alpha Dental Lab",
      connectionStatus: "not_connected",
      caseProofVerificationStatus: "not_applicable",
      manualPacketAllowed: true,
      seamlessExchangeEligible: false,
      synthetic: false
    });
    expect(dto).not.toBeNull();
    if (dto === null) throw new Error("Expected DTO.");
    expectExactDtoKeys(dto);
    expect(Object.isFrozen(dto)).toBe(true);
    expect(isSafeLabDirectoryApiDto(dto)).toBe(true);
  });

  it("keeps display names visible but never exposes account identity fields", () => {
    const dto = mapLabDirectoryEntryToApiDto(
      entry({
        displayName: "Verified CaseProof Lab",
        entryKind: "caseproof_lab",
        connectionStatus: "active",
        caseProofVerificationStatus: "verified",
        linkedCaseProofAccountId: "acct-linked-lab"
      })
    );

    expect(dto).toMatchObject({
      id: "lab-alpha",
      displayName: "Verified CaseProof Lab",
      manualPacketAllowed: true,
      seamlessExchangeEligible: true
    });
    if (dto === null) throw new Error("Expected DTO.");
    expectExactDtoKeys(dto);
    expect(dto).not.toHaveProperty("createdByAccountId");
    expect(dto).not.toHaveProperty("owningAccountId");
    expect(dto).not.toHaveProperty("linkedCaseProofAccountId");
  });

  it("maps unmanaged, CaseProof, and in-house entries through existing pure lab semantics", () => {
    const unmanaged = mapLabDirectoryEntryToApiDto(entry());
    const verifiedCaseProof = mapLabDirectoryEntryToApiDto(
      entry({
        entryKind: "caseproof_lab",
        connectionStatus: "active",
        caseProofVerificationStatus: "verified",
        linkedCaseProofAccountId: "acct-linked-lab"
      })
    );
    const inHouse = mapLabDirectoryEntryToApiDto(
      entry({
        labId: "lab-in-house",
        entryKind: "in_house_lab",
        connectionStatus: "active",
        owningAccountId: "acct-doctor-office"
      })
    );

    expect(unmanaged).toMatchObject({
      entryKind: "unmanaged_lab",
      manualPacketAllowed: true,
      seamlessExchangeEligible: false
    });
    expect(verifiedCaseProof).toMatchObject({
      entryKind: "caseproof_lab",
      manualPacketAllowed: true,
      seamlessExchangeEligible: true
    });
    expect(inHouse).toMatchObject({
      entryKind: "in_house_lab",
      manualPacketAllowed: true,
      seamlessExchangeEligible: false
    });
  });

  it("fails closed for invalid directory entries and does not produce DTOs", () => {
    expect(mapLabDirectoryEntryToApiDto({ labId: "" })).toBeNull();
    expect(
      mapLabDirectoryEntryToApiDto(
        entry({
          entryKind: "caseproof_lab",
          connectionStatus: "active",
          caseProofVerificationStatus: "verified",
          linkedCaseProofAccountId: null
        })
      )
    ).toBeNull();

    const response = buildLabDirectoryListResponse([
      entry({ labId: "lab-one" }),
      { labId: "" },
      entry({ labId: "lab-two" })
    ]);
    expect(response.entries.map((dto) => dto.id)).toEqual(["lab-one", "lab-two"]);
    expect(response.entries.every((dto) => isSafeLabDirectoryApiDto(dto))).toBe(true);
  });

  it("keeps blocked, inactive, pending, revoked, and not-connected entries out of seamless exchange", () => {
    const blockedInputs = [
      entry({
        entryKind: "caseproof_lab",
        connectionStatus: "blocked",
        caseProofVerificationStatus: "verified",
        linkedCaseProofAccountId: "acct-linked-lab"
      }),
      entry({
        entryKind: "caseproof_lab",
        connectionStatus: "inactive",
        caseProofVerificationStatus: "verified",
        linkedCaseProofAccountId: "acct-linked-lab"
      }),
      entry({
        entryKind: "caseproof_lab",
        connectionStatus: "pending_invite",
        caseProofVerificationStatus: "pending",
        linkedCaseProofAccountId: "acct-linked-lab"
      }),
      entry({
        entryKind: "caseproof_lab",
        connectionStatus: "active",
        caseProofVerificationStatus: "revoked",
        linkedCaseProofAccountId: "acct-linked-lab"
      }),
      entry()
    ];

    for (const input of blockedInputs) {
      const dto = mapLabDirectoryEntryToApiDto(input);
      expect(dto?.seamlessExchangeEligible, input.connectionStatus).toBe(false);
    }
  });

  it("returns mutation-safe entry and list response copies while preserving caller ordering", () => {
    const first = entry({ labId: "lab-first" });
    const second = entry({
      labId: "lab-second",
      entryKind: "caseproof_lab",
      connectionStatus: "active",
      caseProofVerificationStatus: "verified",
      linkedCaseProofAccountId: "acct-linked-lab",
      synthetic: true
    });
    const list = buildLabDirectoryListResponse([first, second]);
    const detail = buildLabDirectoryEntryResponse(second);

    first.labId = "lab-mutated";
    second.displayName = "Mutated Display";

    expect(list.entries.map((dto) => dto.id)).toEqual(["lab-first", "lab-second"]);
    expect(list.entries[1]?.displayName).toBe("Alpha Dental Lab");
    expect(list.entries[1]?.synthetic).toBe(true);
    expect(detail?.entry.id).toBe("lab-second");
    expect(detail?.entry.displayName).toBe("Alpha Dental Lab");
    expect(Object.isFrozen(list)).toBe(true);
    expect(Object.isFrozen(list.entries)).toBe(true);
    expect(Object.isFrozen(list.entries[0])).toBe(true);
    expect(Object.isFrozen(detail)).toBe(true);
    expect(Object.isFrozen(detail?.entry)).toBe(true);
  });

  it("rejects unsafe DTO objects with extra keys or invalid fields", () => {
    const dto = mapLabDirectoryEntryToApiDto(entry());
    if (dto === null) throw new Error("Expected DTO.");

    expect(caseProofLabDirectoryApiDtoSchema.safeParse(dto).success).toBe(true);
    expect(isSafeLabDirectoryApiDto({ ...dto, accountId: "acct-leak" })).toBe(false);
    expect(isSafeLabDirectoryApiDto({ ...dto, patient: "not allowed" })).toBe(false);
    expect(isSafeLabDirectoryApiDto({ ...dto, seamlessExchangeEligible: "true" })).toBe(false);
    expect(isSafeLabDirectoryApiDto({ ...dto, displayName: "" })).toBe(false);
  });

  it("stays pure and unwired from runtime routes, web client code, SQL, and config", () => {
    const runtimeFiles = sourceFilesUnder(srcRoot).filter((file) => {
      const relativePath = relative(srcRoot, file).split(sep).join("/");
      return !relativePath.startsWith("platform/");
    });
    const runtimeImports = runtimeFiles
      .map((file) => ({ relativePath: relativeRepoPath(file), source: readFileSync(file, "utf8") }))
      .filter(({ source }) => /labDirectoryApiDto/.test(source));
    const routeMatches = runtimeFiles
      .map((file) => ({ relativePath: relativeRepoPath(file), source: readFileSync(file, "utf8") }))
      .filter(({ source }) => /\/v1\/caseproof\/lab-directory|caseproof\/lab-directory/iu.test(source));

    expect(runtimeImports.map(({ relativePath }) => relativePath)).toEqual([]);
    expect(routeMatches.map(({ relativePath }) => relativePath)).toEqual([]);
    expect(existsSync(`${migrationsDir}${sep}019_caseproof_lab_directory.sql`)).toBe(false);
    expect(readFileSync(`${srcRoot}${sep}config.ts`, "utf8")).not.toMatch(/CASEPROOF_LAB_DIRECTORY_ENABLED/u);
  });

  it("documents the DTO contract without approving runtime implementation", () => {
    const doc = readFileSync(dtoDoc, "utf8");

    expect(doc).toContain("CaseProofLabDirectoryApiDto");
    expect(doc).toContain("exactly eight fields");
    expect(doc).toContain("Account IDs are excluded");
    expect(doc).toContain("displayName` is present only for human recognition");
    expect(doc).toContain("manual-only");
    expect(doc).toContain("seamless exchange candidate");
    expect(doc).toContain("does not approve lab exchange");
    expect(doc).toContain("does not implement");
    expect(doc).toContain("Future route implementation");
    expect(doc).toContain("Future web display implementation");
    expect(doc).toContain("PHI behavior");
  });
});
