import test from "node:test";
import assert from "node:assert/strict";

import { normalizeDraftField, normalizeExtractionOutput } from "../src/normalize.js";

test("normalizes canonical shade codes from narrative values", () => {
  const output = normalizeExtractionOutput({
    shade: "final shade a3.5"
  });
  assert.equal(output.shade, "A3.5");
});

test("normalizes patient id labels into LAST, I#### when possible", () => {
  const output = normalizeExtractionOutput({
    patient_id: "doe j 1234"
  });
  assert.equal(output.patient_id, "DOE, J1234");
});

test("normalizes compact patient id labels into LAST, I#### when possible", () => {
  const output = normalizeExtractionOutput({
    patient_id: "doe j1234"
  });
  assert.equal(output.patient_id, "DOE, J1234");
});

test("uses draft patient hint when AI returns masked initial", () => {
  const output = normalizeExtractionOutput(
    {
      patient_id: "doe, ****1234"
    },
    {
      patient_id: "DOE, J????"
    }
  );
  assert.equal(output.patient_id, "DOE, J1234");
});

test("keeps masked last4 in draft patient hints", () => {
  const output = normalizeDraftField("patient_id", "doe, j????", 160);
  assert.equal(output, "DOE, J????");
});

test("keeps compact masked last4 in draft patient hints", () => {
  const output = normalizeDraftField("patient_id", "doe j????", 160);
  assert.equal(output, "DOE, J????");
});

test("keeps last4-only patient hints for AI draft context", () => {
  const output = normalizeDraftField("patient_id", "unknown, ?1234", 160);
  assert.equal(output, "UNKNOWN, ?1234");
});

test("returns partial patient id when AI only finds last name and last4", () => {
  const output = normalizeExtractionOutput({
    patient_id: "doe, ?1234"
  });
  assert.equal(output.patient_id, "DOE, ?1234");
});

test("drops unusable doctor placeholders", () => {
  const output = normalizeExtractionOutput({
    doctor: "Dr"
  });
  assert.equal(output.doctor, undefined);
});
