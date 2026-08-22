export const CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION =
  "caseproof.syntheticDentalEvidenceFixtures.v2.4";

const fixtureVersions = Object.freeze({
  "synthetic-evidence-case-01-v2": "synthetic-evidence-case-01.v2.3",
  "synthetic-evidence-case-02-v2": "synthetic-evidence-case-02.v2.3",
  "synthetic-evidence-case-03-v2": "synthetic-evidence-case-03.v2.4",
  "synthetic-evidence-case-04-v2": "synthetic-evidence-case-04.v2.3"
});

const fixtures = {
  "synthetic-evidence-case-01-v2": [
    ["source-01", "evidence:source-01", "asset-01.v3", "91d4062017a1621e989c8b9a4b292aef7745163ac72d956199136a081d074cd3"],
    ["source-02", "evidence:source-02", "asset-02.v3", "0d3bb051cafc7929c0e209ad51667bad8a85f6208fc733cf61f69be2b4f4685c"],
    ["source-03", "evidence:source-03", "asset-03.v3", "bf374afa94a0cf92b0c5df7fe9bdefdee06eda9fb0524dddcd1e835d6bf3a775"],
    ["source-04", "evidence:source-04", "asset-04.v3", "f2b09ca29bf7bcdf07a4ed966fd7ab26eabdeb40dd881d4dfe5060251d08015d"],
    ["source-05", "evidence:source-05", "asset-05.v3", "67d7cf50f116fed707c251f97261599d5e0b05aabddb36096650b67bf302bf9e"]
  ],
  "synthetic-evidence-case-02-v2": [
    ["source-01", "evidence:source-01", "asset-01.v3", "427463717acb8a3a1a84b3d5d34a553c6d8fa79401961697540fd7c665684123"],
    ["source-02", "evidence:source-02", "asset-02.v3", "d0b776aac7845eed181e78dac1596b1f949342fbb2eee706f157921925f4d6aa"],
    ["source-03", "evidence:source-03", "asset-03.v3", "792508c9926d37ec5dcc0e026549132a0ce7b169d94c0aa416ba4017a48999ee"],
    ["source-04", "evidence:source-04", "asset-04.v3", "c25e5a48cdd62120cac423518660ecd3468e01a45ce82a900932acb0382cfc6b"],
    ["source-05", "evidence:source-05", "asset-05.v3", "2af418e62cb0517225fc0f27e527b2225b0c757c0ba41c8323e9973d789ccd05"]
  ],
  "synthetic-evidence-case-03-v2": [
    ["source-01", "evidence:source-01", "asset-01.v4", "db1e9270288c9b1c01c5b186b3334618738dd4db4aeaebc19543321d8a3055f8"],
    ["source-02", "evidence:source-02", "asset-02.v3", "8b6b1576bdce5163c7332f65bb660b893d1de29a840d6ca397a19ad40e6563a4"],
    ["source-03", "evidence:source-03", "asset-03.v3", "171114d1cf2308c5371d96fef3439a08c9c51b114bd774d4f7033fb73d1b5b96"],
    ["source-04", "evidence:source-04", "asset-04.v3", "f2ef26dc46d8ea420bfa3412de99e128b68eccad0e28afa14d3e7d7b214a9d5e"],
    ["source-05", "evidence:source-05", "asset-05.v3", "bf4e3ee03ef69673fc07ec853a05a2ee6e4b3ec325dcb049a6177b791723da72"]
  ],
  "synthetic-evidence-case-04-v2": [
    ["source-01", "evidence:source-01", "asset-01.v3", "fcb5e263d6ee5a017e1638f7d73e7cd29e05b5d0d4f27b6133f5550f74af2583"],
    ["source-02", "evidence:source-02", "asset-02.v3", "0630c5b2d6a3d433d9c7d7c203a5da24f508f096fda6b47958e269bf159d7d31"],
    ["source-03", "evidence:source-03", "asset-03.v3", "0abcf49cb7c3e408dd9acbec0a49a6a559441cef9386bf4eab0d0fbbfe1a75c9"],
    ["source-04", "evidence:source-04", "asset-04.v3", "6c65be75d0b234f080018a0198601d33bb030896194674d45186bb21419f2a95"],
    ["source-05", "evidence:source-05", "asset-05.v3", "c32babaac352b345508118341c91e56114782ccade9ec872f75703a6fb0ebcbd"]
  ]
};

export const CASEPROOF_SYNTHETIC_VISION_FIXTURES = Object.freeze(
  Object.fromEntries(
    Object.entries(fixtures).map(([fixtureId, assets]) => [
      fixtureId,
      Object.freeze({
        fixtureId,
        fixtureVersion: fixtureVersions[fixtureId],
        fixtureSetVersion: CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
        assets: Object.freeze(
          assets.map(([sourceId, evidenceId, assetVersion, sha256]) =>
            Object.freeze({ sourceId, evidenceId, assetVersion, mediaType: "image/png", sha256 })
          )
        )
      })
    ])
  )
);

export function getSyntheticVisionFixture(fixtureId) {
  return CASEPROOF_SYNTHETIC_VISION_FIXTURES[fixtureId] ?? null;
}
