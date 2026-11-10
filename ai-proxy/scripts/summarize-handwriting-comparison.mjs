// Offline only: consume manually supplied synthetic measurements. No network or keys.
import {readFileSync} from 'node:fs';
export function summarize(rows) {
  const models = ['gpt-5.6-luna', 'gpt-5.6-sol'];
  return models.map(model => {
    const samples = rows.filter(row => row.model === model);
    for (const row of samples) {
      if (row.synthetic !== true || !Number.isFinite(row.latencyMs) || row.latencyMs < 0
          || typeof row.expectedPatientID !== 'string' || !row.expectedPatientID
          || typeof row.expectedDoctor !== 'string' || !row.expectedDoctor)
        throw new Error('Only labeled synthetic samples with measured latency are accepted');
    }
    const times = samples.map(row => row.latencyMs).sort((a,b) => a-b);
    const p = q => times.length ? times[Math.ceil(q * times.length)-1] : null;
    return {model, samples: samples.length,
      patientAccuracy: samples.length ? samples.filter(r => !r.timedOut && r.latencyMs < 15000 && r.patientID === r.expectedPatientID).length / samples.length : null,
      doctorAccuracy: samples.length ? samples.filter(r => !r.timedOut && r.latencyMs < 15000 && r.doctor === r.expectedDoctor).length / samples.length : null,
      p50Ms: p(0.5), p95Ms: p(0.95), timeoutMs: 15000,
      timedOut: samples.filter(r => r.latencyMs >= 15000 || r.timedOut).length};
  });
}
if (process.argv[1]?.endsWith('summarize-handwriting-comparison.mjs')) {
  if (!process.argv[2]) throw new Error('Supply synthetic measurement JSON. This script never calls a provider.');
  console.log(JSON.stringify(summarize(JSON.parse(readFileSync(process.argv[2], 'utf8'))), null, 2));
}
