# iPhone receiving capture investigation — 2026-10-13

Tina reported needing to move the phone back and forth, change distance, and wait to find a case number. This is an observed symptom, not a proven regression. Baseline: `a5e8ebdaa15446bc9c95c123b4ea756f31573a4a` (PR 139). The separate Lab quick-case doctor-selector work is outside this change.

## Path and findings

- Receive → Scan case number uses `VisionKit.DataScannerViewController` for **both** English OCR and CN-capable barcodes. It is on-device. The receiving proof photo is stored separately; this live scan does not use `OcrParser`, the paperwork header crops, or the AI proxy.
- VisionKit manages the camera, autofocus/lens selection, capture resolution and recognition cadence. This path contains no `AVCaptureDevice` lens override, resolution/downsampling setting, custom frame throttle, numeric OCR confidence threshold, or cloud call. Pinch-to-zoom, guidance and highlighting were already enabled.
- Commit `c4369534` (August 25) switched `.balanced` to `.accurate`, added the known-open-case gate, and increased the auto-selection callback threshold from two to three. September identifier work tightened CN parsing. These historical facts do not establish that today's symptom started with either change.
- Auto-selection counted `didAdd`/`didUpdate`/`didRemove` callbacks. Apple documents updates for movement and transcription changes, not independent OCR passes. A stable result with only one callback could remain unselected indefinitely; three rapid geometry callbacks could select immediately.
- The old 120-point guide was cosmetic: recognition still covered the full preview. Other case labels could compete even outside the guide. High-frame-rate tracking was enabled, though no custom per-item highlight needed it. Each callback reparsed the whole open-case list and republished candidates.
- Priority bonuses could choose between two known CNs (full suffix versus base/family). Unknown CNs were removed before deciding ambiguity, and multiple CNs grouped into one text item could be discarded. This could hide conflicting evidence.
- Startup and selection were queued onto the main queue without cancellation tied to dismissal. Dismantling reset startup flags without invalidating already queued callbacks. Startup failure was logged without a visible recovery message.

## Change

Keep `.accurate` for small labels, the existing barcode symbologies, multiple-item detection, system focus/zoom and the strict CN parser. Turn off high-frame-rate geometry tracking. Use one 350 ms stable-current-recognition interval instead of a callback count; this is a configured dwell, **not a measured scan latency**. Clear it when the candidate disappears, changes, becomes ambiguous, the region/list changes, or the session closes. Geometry-only callbacks do not rebuild the index or republish unchanged choices.

The visible guide and VisionKit `regionOfInterest` now share view coordinates and update on layout/rotation. Only fully contained recognized items are admitted. Start after presentation; stop/invalidate on disappearance, Close, backgrounding, failure, or selection. Report camera failure with manual/reopen recovery. Retain one-shot selection protection.

Normalize the known list once, preserve every strict observed CN (including multiple values in one text item), and auto-select only one resolved case with no unresolved CN competing in the region. No digit substitutions, fuzzy matching, numeric-only identifiers or guessed suffixes are added. A missing suffix still resolves only to a unique open family; manual choices remain possible. Receive's existing final lookup, duplicate-row ambiguity, required-photo, combo-component, disposition-note, and persistence gates remain unchanged.

## Validation boundaries

`ReceiveCameraScanStateTests` exercises stationary recognition, burst callbacks, corrected/removed/ambiguous readings, cancellation and late callbacks, reopening, sequential scans, index changes, unknown/conflicting CNs, OCR/barcode agreement, AIM prefixes, invalid digits/suffixes, unique families, and portrait/landscape guide geometry. Existing barcode/identifier image tests use generated synthetic labels. No patient images, identifiers, raw OCR logs or cloud OCR are introduced.

Windows has no Xcode/Swift runtime in this environment. Local diff and portable configuration checks are not native compile or camera evidence. Run the repository's macOS **iOS Tests** and **Build iOS IPA (unsigned)** workflows for the final branch commit; keep the PR draft. No signing, installation, merge, deployment, or live data mutation is authorized.

Essential device follow-up: iPhone model, iOS version, installed app build, confirmation of the screen used, and whether difficulty occurs for printed CN, barcode, or both. With synthetic labels and an installed candidate, run QA section 8 in the same lighting/distance range and compare with the installed baseline. Record observed outcomes/corrections only. Physical focus, minimum distance, glare, motion and actual scan latency remain unverified.

Apple references: [Data Scanner camera behavior, quality and callback semantics](https://developer.apple.com/videos/play/wwdc2022/10025/), [scanning data with the camera](https://developer.apple.com/documentation/visionkit/scanning-data-with-the-camera). These support API semantics, not device performance claims.

## Reverted 2026-10-14

Tina reported that after this change the receive camera no longer picks up case numbers at all. The source, tests and QA steps from `5ea3bc47` were reverted to the pre-change `a5e8ebda` scanner, which she reported had worked well. Likely causes: VisionKit `regionOfInterest` narrowed to the guide strip plus a filter requiring all four item corners inside it, which drops CN text lines that extend past the guide; and any unresolved CN in view blocking auto-selection. Retry any speed tuning in small, device-tested steps and keep full-preview recognition.
