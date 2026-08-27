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

test("preserves readable patient name and last4 hints", () => {
  const output = normalizeExtractionOutput({
    patient_name: "Kendall, Bryan Manning",
    patient_last4: "1234561980",
    confidence_by_field: { patient_name: 0.91 },
    source_by_field: { patient_name: "ai" }
  });

  assert.equal(output.patient_name, "KENDALL, BRYAN MANNING");
  assert.equal(output.patient_last4, "1980");
  assert.equal(output.confidence_by_field.patient_name, 0.91);
  assert.equal(output.source_by_field.patient_name, "ai");
});

test("normalizes comma-free last-first handwriting names", () => {
  const output = normalizeExtractionOutput({
    patient_name: "Rivera Andrew Jr",
    patient_last4: "4826"
  });

  assert.equal(output.patient_name, "RIVERA, ANDREW JR");
  assert.equal(output.patient_last4, "4826");
});

test("normalizes comma-free compound last names", () => {
  const output = normalizeExtractionOutput({
    patient_name: "Mc Combs Richard",
    patient_last4: "5446"
  });

  assert.equal(output.patient_name, "MCCOMBS, RICHARD");
});

test("drops patient labels masquerading as patient identity", () => {
  const output = normalizeExtractionOutput({
    patient_id: "LAST, K????",
    patient_name: "Patient's Name Last, K????"
  });

  assert.equal(output.patient_id, undefined);
  assert.equal(output.patient_name, undefined);
});

test("drops in-house lab card headers masquerading as patient identity", () => {
  const output = normalizeExtractionOutput({
    patient_id: "FIXED, P7481",
    patient_name: "Description, Implant"
  });

  assert.equal(output.patient_id, undefined);
  assert.equal(output.patient_name, undefined);
});

test("drops unusable doctor placeholders", () => {
  const output = normalizeExtractionOutput({
    doctor: "Dr"
  });
  assert.equal(output.doctor, undefined);
});

test("drops nullable strict-schema metadata placeholders", () => {
  const output = normalizeExtractionOutput({
    patient_id: null,
    confidence_by_field: { patient_id: null },
    source_by_field: { patient_id: null }
  });

  assert.deepEqual(output.confidence_by_field, {});
  assert.deepEqual(output.source_by_field, {});
});
