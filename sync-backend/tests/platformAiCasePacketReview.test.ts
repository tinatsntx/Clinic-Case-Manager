import { describe, expect, it } from "vitest";
import {
  aiCaseReviewContextSchema,
  aiCaseReviewStatusSchema,
  aiEvidenceCategorySchema,
  aiEvidenceLabelCodeSchema,
  aiEvidencePresenceSchema,
  aiReviewReasonCodeSchema,
  aiReviewConfidenceBandSchema,
  buildAiCaseReviewNotRunResult,
  evaluateAiCaseReviewObservations,
  validateAiCaseReviewInputManifest,
  type AiCaseReviewInputManifest,
  type AiCaseReviewObservation
} from "../src/platform/aiCasePacketReview";

function manifest(overrides: Partial<AiCaseReviewInputManifest> = {}): AiCaseReviewInputManifest {
  return {
    manifestId: "ai-review-manifest-001",
    packetId: "synthetic-packet",
    reviewContext: "pre_ship_review",
    templateKey: "single_crown",
    payloadIncluded: false,
    expectedEvidence: [
      {
        requirementKey: "case_packet_fields",
        evidenceCategory: "case_packet_scalar_fields",
        required: true,
        labelCode: "case_fields"
      },
      {
        requirementKey: "shade_photo",
        evidenceCategory: "shade_photo",
        required: false,
        labelCode: "shade_photo"
      },
      {
        requirementKey: "scan_or_impression",
        evidenceCategory: "scan_or_impression",
        required: true,
        labelCode: "scan_or_impression"
      }
    ],
    availableEvidence: [
      {
        evidenceId: "metadata-only-fields",
        evidenceCategory: "case_packet_scalar_fields",
        labelCode: "case_fields",
        payloadIncluded: false
      },
      {
        evidenceId: "metadata-only-scan",
        evidenceCategory: "scan_or_impression",
        labelCode: "scan_or_impression",
        payloadIncluded: false
      }
    ],
    ...overrides
  };
}

function observations(overrides: Partial<AiCaseReviewObservation>[] = []): AiCaseReviewObservation[] {
  const base: AiCaseReviewObservation[] = [
    {
      observationKey: "obs-fields",
      requirementKey: "case_packet_fields",
      evidenceCategory: "case_packet_scalar_fields",
      presence: "appears_present",
      confidenceBand: "high",
      reasonCode: "metadata_match"
    },
    {
      observationKey: "obs-scan",
      requirementKey: "scan_or_impression",
      evidenceCategory: "scan_or_impression",
      presence: "appears_present",
      confidenceBand: "medium",
      reasonCode: "category_appears_present"
    }
  ];

  return base.map((observation, index) => ({ ...observation, ...overrides[index] }));
}

const forbiddenPayloadKeys = [
  "payload",
  "imagePayload",
  "imageBase64",
  "image_base64",
  "base64",
  "ocrText",
  "ocr_text",
  "rawText",
  "rawOcrText",
  "fileBytes",
  "fileData",
  "storageRef",
  "storageUri",
  "fileUrl"
];

const runtimeHookPattern =
  /route|endpoint|modelName|provider|upload|storageRef|storageUri|fileUrl|imagePayload|imageBase64|diagnosis|treatment/i;

function expectNoRuntimeHooks(value: unknown): void {
  expect(JSON.stringify(value)).not.toMatch(runtimeHookPattern);
}

describe("AI case-packet review contracts", () => {
  it("keeps the requested review contexts, evidence categories, statuses, and confidence bands stable", () => {
    expect(aiCaseReviewContextSchema.options).toEqual([
      "pre_ship_review",
      "receive_review",
      "lab_intake_review",
      "missing_info_followup_review"
    ]);
    expect(aiEvidenceCategorySchema.options).toEqual([
      "case_packet_scalar_fields",
      "rx_document",
      "case_photo",
      "shade_photo",
      "stump_shade_photo",
      "prep_photo",
      "bite_record",
      "opposing_record",
      "scan_or_impression",
      "implant_parts",
      "implant_label_or_package",
      "shipping_or_handoff_photo",
      "human_confirmation"
    ]);
    expect(aiEvidenceLabelCodeSchema.options).toEqual([
      "case_fields",
      "rx_document",
      "case_photo",
      "shade_photo",
      "stump_shade_photo",
      "prep_photo",
      "bite_record",
      "opposing_record",
      "scan_or_impression",
      "implant_parts",
      "implant_label_or_package",
      "shipping_or_handoff_photo",
      "human_confirmation"
    ]);
    expect(aiEvidencePresenceSchema.options).toEqual([
      "appears_present",
      "appears_missing",
      "unclear",
      "not_applicable",
      "not_reviewed"
    ]);
    expect(aiReviewConfidenceBandSchema.options).toEqual(["high", "medium", "low", "not_applicable"]);
    expect(aiReviewReasonCodeSchema.options).toEqual([
      "metadata_match",
      "category_appears_present",
      "category_appears_missing",
      "category_unclear",
      "human_confirmation_needed",
      "not_applicable_to_template",
      "not_reviewed"
    ]);
    expect(aiCaseReviewStatusSchema.options).toEqual([
      "draft_only",
      "requires_human_review",
      "insufficient_evidence",
      "blocked_by_policy",
      "not_run"
    ]);
  });

  it("validates a metadata-only input manifest without files, OCR text, or PHI payloads", () => {
    const result = validateAiCaseReviewInputManifest(manifest());

    expect(result.valid).toBe(true);
    expect(result.manifest?.payloadIncluded).toBe(false);
    expect(JSON.stringify(result.manifest)).not.toMatch(/imageBase64|ocr_text|rawText|storageRef|fileBytes/i);
  });

  it("blocks manifests that include payload markers or raw extraction fields", () => {
    const payloadFlag = validateAiCaseReviewInputManifest({ ...manifest(), payloadIncluded: true });
    expect(payloadFlag.valid).toBe(false);
    expect(payloadFlag.issues).toEqual([{ code: "payload_not_allowed", message: "AI case review manifests must declare payloadIncluded: false." }]);

    for (const value of ["false", 1, null]) {
      const badPayloadIncluded = validateAiCaseReviewInputManifest({ ...manifest(), payloadIncluded: value });
      expect(badPayloadIncluded.valid, `payloadIncluded ${String(value)} should be blocked`).toBe(false);
      expect(badPayloadIncluded.issues).toEqual([
        { code: "payload_not_allowed", message: "AI case review manifests must declare payloadIncluded: false." }
      ]);
    }

    for (const key of forbiddenPayloadKeys) {
      const rawField = validateAiCaseReviewInputManifest({
        ...manifest(),
        availableEvidence: [{ ...manifest().availableEvidence[0], nested: [{ [key]: "SYNTHETIC RAW PAYLOAD" }] }]
      });
      expect(rawField.valid, `${key} should be blocked`).toBe(false);
      expect(rawField.issues[0]).toMatchObject({ code: "payload_not_allowed" });
    }
  });

  it("rejects free-form AI reasons, free-form labels, and patient-like requirement keys", () => {
    const freeFormReason = evaluateAiCaseReviewObservations(manifest(), [
      { ...observations()[0], safeReason: "Free-form explanation not allowed" },
      observations()[1]
    ]);
    expect(freeFormReason.status).toBe("blocked_by_policy");
    expect(freeFormReason.issues).toEqual([{ code: "invalid_observation", message: expect.any(String) }]);

    const unsafeLabel = validateAiCaseReviewInputManifest({
      ...manifest(),
      expectedEvidence: [{ ...manifest().expectedEvidence[0], safeLabel: "Free-form Label" }]
    });
    expect(unsafeLabel.valid).toBe(false);
    expect(unsafeLabel.issues).toEqual([{ code: "invalid_manifest", message: expect.any(String) }]);

    const unsafeRequirementKey = validateAiCaseReviewInputManifest({
      ...manifest(),
      expectedEvidence: [{ ...manifest().expectedEvidence[0], requirementKey: "LAST_I1234" }]
    });
    expect(unsafeRequirementKey.valid).toBe(false);
    expect(unsafeRequirementKey.issues).toEqual([{ code: "invalid_manifest", message: expect.any(String) }]);
  });

  it("builds a not-run result that is still human-review gated and draft-only", () => {
    const result = buildAiCaseReviewNotRunResult(manifest(), { resultId: "not-run-fixed" });

    expect(result).toMatchObject({
      resultId: "not-run-fixed",
      status: "not_run",
      payloadIncluded: false,
      observations: [],
      humanReviewRequired: true,
      autonomousApprovalAllowed: false,
      clinicalDecisionAllowed: false
    });
    expect(result.issues).toEqual([{ code: "human_review_required", message: expect.any(String) }]);
    expectNoRuntimeHooks(result);
  });

  it("fails closed in the not-run path for invalid manifests", () => {
    const result = buildAiCaseReviewNotRunResult({ manifestId: "" });

    expect(result).toMatchObject({
      resultId: "ai-review:not-run:invalid-manifest",
      manifestId: null,
      packetId: null,
      reviewContext: null,
      templateKey: null,
      status: "blocked_by_policy",
      payloadIncluded: false,
      observations: [],
      humanReviewRequired: true,
      autonomousApprovalAllowed: false,
      clinicalDecisionAllowed: false
    });
    expect(result.issues).toEqual([{ code: "invalid_manifest", message: expect.any(String) }]);
    expectNoRuntimeHooks(result);
  });

  it("returns requires_human_review for complete observations without approving the case", () => {
    const result = evaluateAiCaseReviewObservations(manifest(), observations(), { resultId: "review-fixed" });

    expect(result.status).toBe("requires_human_review");
    expect(result.resultId).toBe("review-fixed");
    expect(result.issues).toEqual([{ code: "human_review_required", message: expect.any(String) }]);
    expect(result.humanReviewRequired).toBe(true);
    expect(result.autonomousApprovalAllowed).toBe(false);
    expect(result.clinicalDecisionAllowed).toBe(false);
    expectNoRuntimeHooks(result);
  });

  it("maps missing, unclear, not-applicable, and not-reviewed required evidence to insufficient evidence", () => {
    const missing = evaluateAiCaseReviewObservations(
      manifest(),
      observations([{ presence: "appears_missing", confidenceBand: "high" }])
    );
    expect(missing.status).toBe("insufficient_evidence");
    expect(missing.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "missing_required_evidence", requirementKey: "case_packet_fields" })
      ])
    );

    const unclear = evaluateAiCaseReviewObservations(
      manifest(),
      observations([{ presence: "unclear", confidenceBand: "medium" }])
    );
    expect(unclear.status).toBe("insufficient_evidence");
    expect(unclear.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "unclear_required_evidence", requirementKey: "case_packet_fields" })
      ])
    );

    const notApplicable = evaluateAiCaseReviewObservations(
      manifest(),
      observations([{ presence: "not_applicable", confidenceBand: "not_applicable" }])
    );
    expect(notApplicable.status).toBe("insufficient_evidence");
    expect(notApplicable.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "not_applicable_required_evidence", requirementKey: "case_packet_fields" })
      ])
    );

    const notReviewed = evaluateAiCaseReviewObservations(manifest(), [observations()[0]]);
    expect(notReviewed.status).toBe("insufficient_evidence");
    expect(notReviewed.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "not_reviewed_required_evidence", requirementKey: "scan_or_impression" })
      ])
    );
  });

  it("normalizes low-confidence appears-present observations to unclear", () => {
    const result = evaluateAiCaseReviewObservations(
      manifest(),
      observations([{ presence: "appears_present", confidenceBand: "low" }])
    );

    expect(result.status).toBe("insufficient_evidence");
    expect(result.observations[0]).toMatchObject({ presence: "unclear", confidenceBand: "low" });
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "low_confidence_required_evidence", requirementKey: "case_packet_fields" }),
        expect.objectContaining({ code: "unclear_required_evidence", requirementKey: "case_packet_fields" })
      ])
    );
    expectNoRuntimeHooks(result);
  });

  it("requires appears-present observations to be grounded in available manifest evidence", () => {
    const result = evaluateAiCaseReviewObservations(
      manifest({
        availableEvidence: [
          {
            evidenceId: "metadata-only-fields",
            evidenceCategory: "case_packet_scalar_fields",
            labelCode: "case_fields",
            payloadIncluded: false
          }
        ]
      }),
      observations()
    );

    expect(result.status).toBe("insufficient_evidence");
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "ungrounded_observation",
          requirementKey: "scan_or_impression",
          evidenceCategory: "scan_or_impression"
        })
      ])
    );
  });

  it("fails closed for duplicate or unexpected observations", () => {
    const duplicate = evaluateAiCaseReviewObservations(manifest(), [...observations(), observations()[0]]);
    expect(duplicate.status).toBe("blocked_by_policy");
    expect(duplicate.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "duplicate_observation", requirementKey: "case_packet_fields" })
      ])
    );

    const unexpected = evaluateAiCaseReviewObservations(manifest(), [
      ...observations(),
      {
        observationKey: "obs-extra",
        requirementKey: "shade_photo",
        evidenceCategory: "case_photo",
        presence: "appears_present",
        confidenceBand: "high",
        reasonCode: "category_appears_present"
      }
    ]);
    expect(unexpected.status).toBe("blocked_by_policy");
    expect(unexpected.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "unexpected_observation", requirementKey: "shade_photo" })
      ])
    );
  });

  it("fails closed for invalid manifests and invalid observation payloads", () => {
    const invalidManifest = evaluateAiCaseReviewObservations({ manifestId: "" }, observations());
    expect(invalidManifest).toMatchObject({
      status: "blocked_by_policy",
      manifestId: null,
      packetId: null,
      humanReviewRequired: true,
      autonomousApprovalAllowed: false,
      clinicalDecisionAllowed: false
    });
    expect(invalidManifest.issues).toEqual([{ code: "invalid_manifest", message: expect.any(String) }]);
    expectNoRuntimeHooks(invalidManifest);

    const invalidObservation = evaluateAiCaseReviewObservations(manifest(), [{ observationKey: "" }]);
    expect(invalidObservation.status).toBe("blocked_by_policy");
    expect(invalidObservation.issues).toEqual([{ code: "invalid_observation", message: expect.any(String) }]);
    expectNoRuntimeHooks(invalidObservation);
  });

  it("returns copied observations and issues so callers cannot mutate source arrays through results", () => {
    const sourceObservations = observations();
    const result = evaluateAiCaseReviewObservations(manifest(), sourceObservations);

    result.observations[0].presence = "appears_missing";
    result.issues[0].message = "mutated test message";

    expect(sourceObservations[0].presence).toBe("appears_present");

    const second = evaluateAiCaseReviewObservations(manifest(), sourceObservations);
    expect(second.observations[0].presence).toBe("appears_present");
    expect(second.issues[0].message).not.toBe("mutated test message");
    expect(second.observations[0]).not.toBe(result.observations[0]);
    expect(second.issues[0]).not.toBe(result.issues[0]);
  });

  it("does not add routes, model calls, upload hints, storage references, or clinical decision output on any result branch", () => {
    const branches = [
      buildAiCaseReviewNotRunResult(manifest()),
      buildAiCaseReviewNotRunResult({ manifestId: "" }),
      evaluateAiCaseReviewObservations(manifest(), observations()),
      evaluateAiCaseReviewObservations(manifest(), observations([{ presence: "appears_missing" }])),
      evaluateAiCaseReviewObservations({ manifestId: "" }, observations()),
      evaluateAiCaseReviewObservations(manifest(), [{ observationKey: "" }])
    ];

    for (const result of branches) {
      expectNoRuntimeHooks(result);
      expect(result.payloadIncluded).toBe(false);
      expect(result.humanReviewRequired).toBe(true);
      expect(result.autonomousApprovalAllowed).toBe(false);
      expect(result.clinicalDecisionAllowed).toBe(false);
    }
  });
});
