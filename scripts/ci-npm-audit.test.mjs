import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateAudit, parseAuditResult } from './ci-npm-audit.mjs';

const today = '2026-11-18';
const targetURL = 'https://github.com/advisories/GHSA-fc5q-39xc-vjpf';

const advisory = (name, severity, url = 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc', range = '*') =>
  ({ name, dependency: name, severity, url, range });
const finding = (name, severity, via) => ({ name, severity, via, nodes: [`node_modules/${name}`] });
const expected = {
  picomatch: finding('picomatch', 'high', [advisory('picomatch', 'high', targetURL, '<=4.0.7')]),
  fdir: finding('fdir', 'high', ['picomatch']),
  tinyglobby: finding('tinyglobby', 'high', ['fdir', 'picomatch']),
  vite: finding('vite', 'high', ['picomatch', 'tinyglobby']),
  vitest: finding('vitest', 'high', ['picomatch', 'tinyglobby']),
};
function fixture(vulnerabilities = expected) {
  const rows = Object.values(vulnerabilities);
  const counts = Object.fromEntries(['info', 'low', 'moderate', 'high', 'critical'].map((severity) =>
    [severity, rows.filter((row) => row.severity === severity).length]));
  return { auditReportVersion: 2, vulnerabilities, metadata: { vulnerabilities: { ...counts, total: rows.length } } };
}

test('accepts the exact high advisory and known chains through the final UTC day', () => {
  const report = parseAuditResult({ status: 1, stdout: JSON.stringify(fixture()) });
  assert.match(evaluateAudit(report, '2026-12-18')[0], /GHSA-fc5q-39xc-vjpf picomatch, through 2026-12-18 UTC/);
});

test('keeps standalone moderate and low findings visible', () => {
  const lines = evaluateAudit(fixture({ ...expected,
    'fast-uri': finding('fast-uri', 'moderate', [advisory('fast-uri', 'moderate')]),
    fastify: finding('fastify', 'low', [advisory('fastify', 'low')]),
  }), today);
  assert.match(lines[1], /Reported moderate: fast-uri/);
  assert.match(lines[2], /Reported low: fastify/);
});

test('rejects another high and a Critical on the excepted package', () => {
  assert.throws(() => evaluateAudit(fixture({ ...expected,
    other: finding('other', 'high', [advisory('other', 'high')]),
  }), today), /other \(high\)/);
  assert.throws(() => evaluateAudit(fixture({ ...expected,
    picomatch: finding('picomatch', 'critical', [...expected.picomatch.via, advisory('picomatch', 'critical')]),
  }), today), /picomatch \(critical\)/);
});

test('rejects expired, absent, lookalike and changed-range exceptions', () => {
  assert.throws(() => evaluateAudit(fixture(), '2026-12-19'), /expired/);
  assert.throws(() => evaluateAudit(fixture({}), today), /stale/);
  for (const [url, range] of [[`${targetURL}/lookalike`, '<=4.0.7'], [targetURL, '<=4.0.8']]) {
    assert.throws(() => evaluateAudit(fixture({ ...expected,
      picomatch: finding('picomatch', 'high', [advisory('picomatch', 'high', url, range)]),
    }), today), /stale/);
  }
});

test('rejects mixed causes at both the root and a known dependent', () => {
  assert.throws(() => evaluateAudit(fixture({ ...expected,
    picomatch: finding('picomatch', 'high', [...expected.picomatch.via, advisory('picomatch', 'high')]),
  }), today), /picomatch \(high\)/);
  assert.throws(() => evaluateAudit(fixture({ ...expected,
    vite: finding('vite', 'high', [...expected.vite.via, advisory('vite', 'moderate')]),
  }), today), /vite \(high\)/);
});

test('rejects an unknown downstream package and invalid or unapproved via edges', () => {
  assert.throws(() => evaluateAudit(fixture({ ...expected,
    other: finding('other', 'high', ['picomatch']),
  }), today), /other \(high\)/);
  assert.throws(() => evaluateAudit(fixture({ ...expected,
    vite: finding('vite', 'high', ['fdir']),
  }), today), /vite \(high\)/);
  assert.throws(() => evaluateAudit(fixture({ ...expected,
    vite: finding('vite', 'high', ['missing']),
  }), today), /Malformed npm audit cause/);
});

test('rejects npm errors, bad JSON and partial reports', () => {
  const stdout = JSON.stringify(fixture());
  assert.throws(() => parseAuditResult({ status: 1, stdout: '{"error":{"code":"E503"}}' }), /returned an error/);
  assert.throws(() => parseAuditResult({ status: 1, stdout: '<html>' }), /valid JSON/);
  assert.throws(() => parseAuditResult({ status: 1, stdout, stderr: 'npm error E503' }), /collect/);
  assert.throws(() => parseAuditResult({ status: null, signal: 'SIGTERM', stdout }), /collect/);
  assert.throws(() => parseAuditResult({ status: 0, stdout }), /despite reporting/);
  const partial = fixture();
  partial.metadata.vulnerabilities.high++;
  assert.throws(() => evaluateAudit(partial, today), /totals/);
});
