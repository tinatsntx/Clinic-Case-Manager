# Clinic Case Manager

This repo contains an iOS (SwiftUI + SwiftData) demo app under `Sources/`.

## Run on macOS (Xcode)

See `ClinicCaseManagerAgent/README.md`.

## Run from Windows (no Mac)

You cannot compile/sign iOS apps on Windows directly. The lowest-cost path is:

1. Use GitHub Actions (macOS runner) to build an unsigned `.ipa`.
2. Sideload it onto your iPhone from Windows (AltStore or Sideloadly).
3. Refresh/re-sign weekly (free Apple ID provisioning).

### 1) Build the `.ipa`

- GitHub -> Actions -> Build iOS IPA (unsigned) -> Run workflow
- Download the artifact: `ClinicCaseManagerAgent-unsigned.ipa`

### 2) Install on iPhone (AltStore)

- Install iTunes + iCloud for Windows (from Apple's site, not the Microsoft Store).
- Install AltServer on Windows and install AltStore on your iPhone.
- In AltStore on iPhone: My Apps -> + -> select `ClinicCaseManagerAgent-unsigned.ipa`.

The app's DoD ID last4 extraction runs on-device (Vision OCR).

Executive reporting:
- Export polished PDFs from `Summary` for `Week`, `Month`, `Quarter`, or `Year`.
- Review/copy an executive brief directly in-app before sharing.
- Jump to reporting from the Dashboard `Leadership Reporting` section.

## QA Checklist

Before release, run the manual checklist in `QA_CHECKLIST.md`.
