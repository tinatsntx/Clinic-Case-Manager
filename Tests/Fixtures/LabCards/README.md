# Synthetic lab card photo fixtures

These fixtures must use invented data only. Never upload a real patient card, patient information, a real SSN/DoD number, contact details, or a photo with clinical information visible in the background. Use real card stock, pens and pans so Vision sees the same materials as on the iPhone.

Write **SYNTHETIC, SAM**, patient identifier `SSN ****0000`, and dentist **Sample Alpha**. For a name-only card, leave the identifier blank. Use an iPhone to take 8–10 JPEG photos, each under 4 MB:

1. Red pan, flat overhead, daylight.
2. Red pan at about 20 degrees tilt.
3. Blue pan under an indoor lamp.
4. Metal pan.
5. Pink pan with red wax visible.
6. No pan; card on a white towel.
7. Card rotated 90 degrees in the frame.
8. Shadow across the card.
9. Black pan in dim light.
10. Name only, no identifier written.

Bonus: first-last order **SAM SYNTHETIC**; explicitly note that order in the sidecar so the reading can be reviewed.

Name each pair `card-NN-pan-angle-light.jpg` and `card-NN-pan-angle-light.json`, for example `card-01-red-flat-daylight.jpg`. Every photo needs a JSON sidecar:

```json
{
  "status": "probe",
  "patientDraft": "SYNTHETIC, S0000",
  "lastName": "SYNTHETIC",
  "firstInitial": "S",
  "last4": "0000",
  "doctor": "Sample Alpha",
  "panFamily": "Red",
  "notes": "Red pan, overhead, daylight; synthetic data only."
}
```

For a name-only card, use `"last4": null` and `"patientDraft": "SYNTHETIC, S????"`. For no pan, use `"panFamily": null`. Family names are Metal, Red, Orange, Yellow, Green, Blue, Purple, Pink, Black and White. Last names must begin with SYNTHETIC or SAMPLE; doctor names must begin with Sample or Synthetic.

In GitHub, open `Tests/Fixtures/LabCards`, choose **Add file > Upload files**, and drag/drop each JPEG and its JSON sidecar together. Commit to `main`. Open **Actions > Lab card scan diagnostics > Run workflow**. When it finishes, download `lab-card-scan-diagnostics` and open `index.md`. Each fixture folder contains the rectified/enhanced card, the four field-region crops, sampled pan strips, OCR text and a diagnostic JSON file. The test first compresses photos through the app's 2200-pixel managed-photo path; AI is disabled.

A `probe` is expected to fail its reading assertions. A probe that unexpectedly passes deliberately fails CI: review its diagnostic crops and change its status to `proven`, then rerun. A proven fixture must pass thereafter. Do not alter expected names or colors just to match a wrong scan. Only change them when the sidecar was factually wrong.

With no photo pairs, the suite explicitly skips and the workflow artifact explains that photos are still needed. That is infrastructure verification, not photo-accuracy proof. In-app **Scan details** is read-only and cleared when the photo changes or a row is saved; app diagnostics are never persisted, audited, synced or backed up.
