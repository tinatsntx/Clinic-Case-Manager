# Google Sheets Webhook Setup

This app can auto-post CDL saves to a Google Sheet via webhook.

## What the app sends

When `Auto-post to Sheets on save` is enabled, the app sends JSON like:

```json
{
  "direction": "outgoing",
  "doctor": "Dr Example",
  "doc_case_id": "CN870254-1",
  "patient_id": "DOE, J1234",
  "case_type": "Crown",
  "priority": "routine",
  "due_date": "2026-02-20",
  "delivery_mode": "digital",
  "notes": "Optional notes",
  "attachments": ["photo1.jpg", "photo2.jpg"]
}
```

## Create the Google Sheet + webhook

1. Create a new Google Sheet and rename the first tab to `CDL_Cases`.
2. In the sheet: `Extensions` -> `Apps Script`.
3. Replace the script with this:

```javascript
function doPost(e) {
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("CDL_Cases");
    if (!sheet) {
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: "Missing sheet CDL_Cases" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const body = JSON.parse(e.postData.contents || "{}");
    const attachments = Array.isArray(body.attachments) ? body.attachments.join(", ") : "";

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "timestamp",
        "direction",
        "doctor",
        "doc_case_id",
        "patient_id",
        "case_type",
        "priority",
        "due_date",
        "delivery_mode",
        "notes",
        "attachments"
      ]);
    }

    sheet.appendRow([
      new Date(),
      body.direction || "",
      body.doctor || "",
      body.doc_case_id || "",
      body.patient_id || "",
      body.case_type || "",
      body.priority || "",
      body.due_date || "",
      body.delivery_mode || "",
      body.notes || "",
      attachments
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
```

4. Click `Deploy` -> `New deployment`.
5. Type: `Web app`.
6. Execute as: `Me`.
7. Who has access: `Anyone` (or your org policy equivalent).
8. Deploy and copy the `Web app URL`.

## Add URL in app

In app `Settings`:
- `Apps Script Web App URL` = your copied web app URL
- `Auto-post to Sheets on save` = on
- Tap `Save`

## Test quickly

1. Save one clean CDL case (no review flags).
2. Confirm a new row appears in `CDL_Cases`.
3. If no row appears, check Apps Script `Executions` for errors.
