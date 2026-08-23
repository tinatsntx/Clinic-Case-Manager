export const CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION =
  "caseproof.syntheticDentalEvidenceReview.v2" as const;
export const CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION =
  "caseproof.syntheticDentalEvidenceFixtures.v2.4" as const;

export const CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS = [
  "synthetic-evidence-case-01-v2",
  "synthetic-evidence-case-02-v2",
  "synthetic-evidence-case-03-v2",
  "synthetic-evidence-case-04-v2"
] as const;

export type CaseProofSyntheticVisionFixtureId =
  (typeof CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS)[number];

export interface CaseProofSyntheticVisionFixtureAsset {
  assetId: string;
  evidenceId: string;
  assetVersion: string;
  fileName: string;
  mediaType: "image/png";
  sha256: string;
}

export interface CaseProofSyntheticVisionFixture {
  fixtureId: CaseProofSyntheticVisionFixtureId;
  fixtureVersion: string;
  packetLabel: string;
  assets: readonly CaseProofSyntheticVisionFixtureAsset[];
}

function assets(
  entries: readonly { fileName: string; sha256: string; assetVersion?: string }[]
): readonly CaseProofSyntheticVisionFixtureAsset[] {
  return entries.map(({ fileName, sha256, assetVersion }, index) => {
    const ordinal = String(index + 1).padStart(2, "0");
    return {
      assetId: `source-${ordinal}`,
      evidenceId: `evidence:source-${ordinal}`,
      assetVersion: assetVersion ?? `asset-${ordinal}.v3`,
      fileName,
      mediaType: "image/png" as const,
      sha256
    };
  });
}

const fixtures: readonly CaseProofSyntheticVisionFixture[] = [
  {
    fixtureId: "synthetic-evidence-case-01-v2",
    fixtureVersion: "synthetic-evidence-case-01.v2.3",
    packetLabel: "Packet 1",
    assets: assets([
      { fileName: "fixture-01-source-01-v2.png", sha256: "91d4062017a1621e989c8b9a4b292aef7745163ac72d956199136a081d074cd3" },
      { fileName: "fixture-01-source-02-v2.png", sha256: "0d3bb051cafc7929c0e209ad51667bad8a85f6208fc733cf61f69be2b4f4685c" },
      { fileName: "fixture-01-source-03-v2.png", sha256: "bf374afa94a0cf92b0c5df7fe9bdefdee06eda9fb0524dddcd1e835d6bf3a775" },
      { fileName: "fixture-01-source-04-v2.png", sha256: "f2b09ca29bf7bcdf07a4ed966fd7ab26eabdeb40dd881d4dfe5060251d08015d" },
      { fileName: "fixture-01-source-05-v2.png", sha256: "67d7cf50f116fed707c251f97261599d5e0b05aabddb36096650b67bf302bf9e" }
    ])
  },
  {
    fixtureId: "synthetic-evidence-case-02-v2",
    fixtureVersion: "synthetic-evidence-case-02.v2.4",
    packetLabel: "Packet 2",
    assets: assets([
      { fileName: "fixture-02-source-01-v2.png", sha256: "427463717acb8a3a1a84b3d5d34a553c6d8fa79401961697540fd7c665684123" },
      { fileName: "fixture-02-source-02-v2.png", sha256: "d0b776aac7845eed181e78dac1596b1f949342fbb2eee706f157921925f4d6aa" },
      { fileName: "fixture-02-source-03-v2.png", sha256: "792508c9926d37ec5dcc0e026549132a0ce7b169d94c0aa416ba4017a48999ee" },
      {
        fileName: "fixture-02-source-04-v3.png",
        sha256: "abc9c60c0518f098096902a053025dfd5e043b0decce949ce6ea9ae2f44b7dd1",
        assetVersion: "asset-04.v4"
      },
      { fileName: "fixture-02-source-05-v2.png", sha256: "2af418e62cb0517225fc0f27e527b2225b0c757c0ba41c8323e9973d789ccd05" }
    ])
  },
  {
    fixtureId: "synthetic-evidence-case-03-v2",
    fixtureVersion: "synthetic-evidence-case-03.v2.5",
    packetLabel: "Packet 3",
    assets: assets([
      {
        fileName: "fixture-03-source-01-v2.png",
        sha256: "db1e9270288c9b1c01c5b186b3334618738dd4db4aeaebc19543321d8a3055f8",
        assetVersion: "asset-01.v4"
      },
      { fileName: "fixture-03-source-02-v2.png", sha256: "8b6b1576bdce5163c7332f65bb660b893d1de29a840d6ca397a19ad40e6563a4" },
      { fileName: "fixture-03-source-03-v2.png", sha256: "171114d1cf2308c5371d96fef3439a08c9c51b114bd774d4f7033fb73d1b5b96" },
      {
        fileName: "fixture-03-source-04-v3.png",
        sha256: "14a2e36958baf90a8e2cb67b2c006b601b68939687e38ae6cae519f475e74120",
        assetVersion: "asset-04.v4"
      },
      { fileName: "fixture-03-source-05-v2.png", sha256: "bf4e3ee03ef69673fc07ec853a05a2ee6e4b3ec325dcb049a6177b791723da72" }
    ])
  },
  {
    fixtureId: "synthetic-evidence-case-04-v2",
    fixtureVersion: "synthetic-evidence-case-04.v2.3",
    packetLabel: "Packet 4",
    assets: assets([
      { fileName: "fixture-04-source-01-v2.png", sha256: "fcb5e263d6ee5a017e1638f7d73e7cd29e05b5d0d4f27b6133f5550f74af2583" },
      { fileName: "fixture-04-source-02-v2.png", sha256: "0630c5b2d6a3d433d9c7d7c203a5da24f508f096fda6b47958e269bf159d7d31" },
      { fileName: "fixture-04-source-03-v2.png", sha256: "0abcf49cb7c3e408dd9acbec0a49a6a559441cef9386bf4eab0d0fbbfe1a75c9" },
      { fileName: "fixture-04-source-04-v2.png", sha256: "6c65be75d0b234f080018a0198601d33bb030896194674d45186bb21419f2a95" },
      { fileName: "fixture-04-source-05-v2.png", sha256: "c32babaac352b345508118341c91e56114782ccade9ec872f75703a6fb0ebcbd" }
    ])
  }
] as const;

const fixtureById = new Map(fixtures.map((fixture) => [fixture.fixtureId, fixture]));

export function listCaseProofSyntheticVisionFixtures(): CaseProofSyntheticVisionFixture[] {
  return fixtures.map(cloneFixture);
}

export function caseProofSyntheticVisionAssetManifestSha256(): string {
  const manifest = fixtures
    .flatMap((fixture) => fixture.assets.map((asset) =>
      [fixture.fixtureId, fixture.fixtureVersion, asset.assetId, asset.assetVersion, asset.sha256].join(":")))
    .sort()
    .join("\n");
  return createHash("sha256").update(manifest, "utf8").digest("hex");
}

export function getCaseProofSyntheticVisionFixture(
  fixtureId: string
): CaseProofSyntheticVisionFixture | null {
  const fixture = fixtureById.get(fixtureId as CaseProofSyntheticVisionFixtureId);
  return fixture ? cloneFixture(fixture) : null;
}

function cloneFixture(fixture: CaseProofSyntheticVisionFixture): CaseProofSyntheticVisionFixture {
  return {
    ...fixture,
    assets: fixture.assets.map((asset) => ({ ...asset }))
  };
}
import { createHash } from "node:crypto";
