import test from "node:test";
import assert from "node:assert/strict";

import { normalizeExtractionOutput } from "../src/normalize.js";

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

test("drops unusable doctor placeholders", () => {
  const output = normalizeExtractionOutput({
    doctor: "Dr"
  });
  assert.equal(output.doctor, undefined);
});
