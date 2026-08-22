import { resolve } from "node:path";
import { chromium } from "playwright";

const destination = resolve(process.cwd(), "../sync-backend/assets/caseproof-synthetic-vision");

const cards = [
  {
    fileName: "fixture-01-source-01-v2.png",
    subtitle: "Fixed restorative laboratory prescription",
    fields: [
      ["CASE TYPE", "Single crown"],
      ["TOOTH", "#30"],
      ["MATERIAL", "Monolithic zirconia"],
      ["SHADE", "A2"],
      ["PRESCRIBED ARCH", "Mandibular"],
      ["REQUESTED RETURN DATE", "Not provided", true]
    ]
  },
  {
    fileName: "fixture-02-source-01-v2.png",
    subtitle: "Removable prosthetics laboratory prescription",
    fields: [
      ["CASE TYPE", "Removable partial denture"],
      ["PRESCRIBED ARCH", "Mandibular"],
      ["FRAMEWORK", "Cast metal framework"],
      ["TOOTH SHADE", "A3"],
      ["DESIGN", "Follow model markings"],
      ["REQUESTED RETURN DATE", "September 15, 2026"]
    ]
  },
  {
    fileName: "fixture-03-source-01-v2.png",
    subtitle: "Implant restorative laboratory prescription",
    fields: [
      ["CASE TYPE", "Implant crown"],
      ["SITE", "#19"],
      ["RETENTION", "Screw retained"],
      ["SHADE", "A3"],
      ["IMPLANT SYSTEM", "Synthetic Alpha"],
      ["PLATFORM", "Not provided", true]
    ]
  },
  {
    fileName: "fixture-04-source-01-v2.png",
    subtitle: "Removable prosthetics laboratory prescription",
    fields: [
      ["CASE TYPE", "Complete dentures"],
      ["PRESCRIBED ARCHES", "Maxillary and mandibular"],
      ["PRODUCT", "Upper and lower complete dentures"],
      ["TOOTH SHADE", "A2"],
      ["TOOTH FORM", "Medium ovoid"],
      ["REQUESTED RETURN DATE", "September 30, 2026"]
    ]
  }
];

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function cardHtml(card) {
  const fields = card.fields.map(([label, value, missing]) => `
    <div class="field${missing ? " missing" : ""}">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </div>`).join("");
  return `<!doctype html>
  <html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    html, body { width: 1280px; height: 900px; margin: 0; }
    body { display: grid; place-items: center; background: #e8edf2; font-family: Arial, Helvetica, sans-serif; color: #122033; }
    main { width: 1168px; min-height: 790px; padding: 48px 50px 38px; background: #fff; border: 2px solid #9aaabd; border-radius: 16px; box-shadow: 0 22px 44px rgba(20, 36, 55, .13); }
    header { display: flex; justify-content: space-between; gap: 32px; align-items: start; padding-bottom: 28px; border-bottom: 5px solid #176b83; }
    h1 { margin: 0 0 8px; font-size: 43px; letter-spacing: 0; }
    p { margin: 0; color: #536173; font-size: 22px; }
    .badge { flex: 0 0 220px; padding: 14px; border: 2px solid #b53822; color: #9c2e1e; font-weight: 800; text-align: center; font-size: 17px; line-height: 1.25; border-radius: 7px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 44px; margin-top: 34px; }
    .field { min-height: 120px; padding: 18px 4px 14px; border-bottom: 1px solid #bec9d5; }
    .field span { display: block; margin-bottom: 10px; color: #5b6878; font-size: 16px; font-weight: 800; }
    .field strong { display: inline-block; font-size: 27px; line-height: 1.2; }
    .field.missing strong { padding: 5px 10px; color: #aa321f; background: #fff0ed; border: 1px solid #e5a295; border-radius: 5px; }
    footer { margin-top: 34px; padding-top: 24px; border-top: 1px solid #bec9d5; display: flex; justify-content: space-between; color: #5a6878; font-size: 16px; }
    footer strong { color: #176b83; }
  </style></head><body><main>
    <header><div><h1>CaseProof Synthetic Dental Rx</h1><p>${escapeHtml(card.subtitle)}</p></div><div class="badge">SYNTHETIC DEMO<br>NOT A REAL PATIENT</div></header>
    <section class="grid">${fields}</section>
    <footer><span>Fixture-only training evidence. No patient identifiers or production case data.</span><strong>Human review required</strong></footer>
  </main></body></html>`;
}

const browser = await chromium.launch({ headless: true });
try {
  for (const card of cards) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.setContent(cardHtml(card), { waitUntil: "load" });
    await page.evaluate(() => {
      document.documentElement.style.backgroundColor = "#e8edf2";
      document.body.style.backgroundColor = "#e8edf2";
    });
    await page.screenshot({
      path: resolve(destination, card.fileName),
      type: "png",
      omitBackground: false
    });
    await page.close();
  }
} finally {
  await browser.close();
}
