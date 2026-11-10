import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarize} from '../scripts/summarize-handwriting-comparison.mjs';
test('offline accuracy and percentiles include timeout failures', () => {
 const result = summarize([100,20000].map((latencyMs,i) => ({synthetic:true,model:'gpt-5.6-sol',latencyMs,patientID:i?'wrong':'S0000',expectedPatientID:'S0000',doctor:'Synthetic',expectedDoctor:'Synthetic'})))[1];
 assert.equal(result.patientAccuracy,0.5); assert.equal(result.doctorAccuracy,0.5);
 assert.equal(result.p50Ms,100); assert.equal(result.p95Ms,20000); assert.equal(result.timedOut,1);
 assert.throws(() => summarize([{model:'gpt-5.6-sol',synthetic:true,latencyMs:10}]));
 assert.equal(summarize([])[0].patientAccuracy,null);
 assert.throws(() => summarize([{model:'gpt-5.6-sol',synthetic:false,latencyMs:10}]));
});
