# Synthetic handwriting comparison (prepared; paid runs blocked)

No requests have been made. Spending cap is pending. SVG fixtures under Tests/Fixtures/LabCards/handwriting-comparison use invented identities and cursive font rendering; they do not establish real handwriting accuracy. Rasterize on the evaluation machine and record font/version before any authorized run. Use identical images, prompt, reasoning effort and repeats for both models; include failures/timeouts in results.

After separate paid-run authorization, collect JSON rows with synthetic=true, model, fixture ID, expectedPatientID, expectedDoctor, patientID, doctor, latencyMs and timedOut. Run `node ai-proxy/scripts/summarize-handwriting-comparison.mjs measurements.json` offline to report patient-ID and doctor exact accuracy, nearest-rank p50/p95, and failures against 15000ms. No key retrieval, transport, or provider execution is implemented here.

Official model documentation checked 2026-10-25: https://developers.openai.com/api/docs/models/gpt-5.6-sol , https://developers.openai.com/api/docs/models/gpt-5.6-luna , https://developers.openai.com/api/docs/models/gpt-5.6-terra . All list image input, Responses and reasoning effort none. Account-specific access remains unverified.

A separate parked model-switch draft proposes sol with luna,terra fallbacks; Quick Log render.yaml remains identical to main. autoDeploy is enabled: merging this change can switch the production clinical proxy model. Tina must approve any merge separately. Real-card quality, 15-second latency and incremental cost remain unverified; this is not deployment authorization. ai-proxy config.js and server.js remain untouched to preserve PR146 security work.

Provider error-log redaction and retention/BAA review remain unresolved prerequisites. No changes to ai-proxy config.js or server.js are proposed here; any such change needs separately reported scope and review.
