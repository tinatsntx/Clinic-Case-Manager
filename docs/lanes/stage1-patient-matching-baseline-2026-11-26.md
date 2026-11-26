# Stage 1 patient-matching baseline · 2026-11-26

This is the readiness plan's Stage 1 step 3 baseline. Both commits ran the same `iOS Tests` workflow, at `main` `f6ac2238`, on the same self-hosted Mac runner on the same day. The second run used the `test_sha` input, so it checked out `054fc6e1` and needed no branch or tag. All fixtures are fictional and live in the unit test suites; no patient data was used.

| | `054fc6e1` (historical clean head) | `f6ac2238` (current `main`) |
|---|---|---|
| Run | [45855868310](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45855868310), workflow_dispatch with `test_sha` | [45855846921](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/45855846921), push |
| Unit tests | 911 executed, 2 skipped, **3 failures** | 1,179 executed, 2 skipped, **0 failures** |
| UI smoke | not reached (the unit step failed) | 7 executed, 0 failures, including both `LabDoctorPickerUITests` that failed on `faa16d76` |

## Matching suites

| Suite | What it covers | `054fc6e1` | `f6ac2238` |
|---|---|---|---|
| `LabCardSemanticResolverTests` | Labeled identifiers, dentist and patient separation, category numbers, short fragments | 35 pass | 35 pass |
| `LabCaseCardScanServiceTests` | Card scan merge, conflicting readings, low-confidence confirmation | 60 pass | 67 pass |
| `PatientIdentityEvidenceServiceTests` | Identity evidence and conflicts | 8 pass | 8 pass |
| `LabPatientLinkServiceTests` | Linking a card to a stored patient | 6 pass | 6 pass |
| `ReceiveBarcodeScanServiceTests` | Receive scan lookup and candidates | 22 pass | 49 pass |
| `LabCasePanColorDetectionServiceTests` | Pan colour detection | 18 pass | 21 pass |
| `LabCardFixtureScanTests` (card-photo checks) | Real card photos to patient, doctor and pan family | **2 skipped** | **2 skipped** |

- **Passes.** Every text-fixture matching test passes on both commits. The suites that grew on `main` (scan service +7, Receive +27, pan colour +3) are new tests, not changed expectations.
- **Skips.** The two card-photo checks skip on both commits. `Tests/Fixtures/LabCards` has no JPEGs, so `LabCardFixtureScanTests` throws `XCTSkip` at line 93. They need photographs of fictional lab cards with same-name JSON sidecars before they can run. That is a task for Tina.
- **Failures at `054fc6e1` only.** All three are barcode decoding, not patient matching:
  - `CDLDocumentIdentifierScanServiceTests.testReadsBothSmallHeaderBarcodesInFullPagePhoto` (2 assertions). `main` fixed this in `faa16d76` (always run the Revision 1 barcode fallback).
  - `CDLDocumentIdentifierServiceTests.testReadsSeparateCNAndDOCBarcodesFromOneSyntheticPhoto`. Vision returned "Could not create inference context" on today's runner OS. The historical run on this commit ([36886359537](https://github.com/tinatsntx/Clinic-Case-Manager/actions/runs/36886359537)) passed all 911 tests.
- **Corrections.** No operator corrections were recorded, because this baseline runs tests only. Corrections are counted from the supervised sessions in later stages.
- **Recorded behavior to change.** `LabCaseCardScanServiceTests` still passes `testConflictingPipelineReadingsKeepLabeledReadingAndWarn` on both commits: when pipeline readings conflict, a labeled patient reading is kept with a warning. The PR 154 port in the iPhone lane changes that to abstain, and renames the test.

Next, the PR 154 conflict-abstention and the PR 156 Receive-precedence ports run against this baseline. Each suite above must stay green or change only where a recorded decision says so.
