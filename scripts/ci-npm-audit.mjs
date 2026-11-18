import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const exception = {
  id: 'GHSA-fc5q-39xc-vjpf',
  package: 'picomatch',
  range: '<=4.0.7',
  reason: 'The npm registry has no patched Picomatch release for this advisory.',
  expires: '2026-12-18',
};
const advisoryURL = `https://github.com/advisories/${exception.id}`;
const allowedVia = new Map([
  ['fdir', ['picomatch']],
  ['tinyglobby', ['fdir', 'picomatch']],
  ['vite', ['picomatch', 'tinyglobby']],
  ['vitest', ['picomatch', 'tinyglobby']],
]);
const severities = ['info', 'low', 'moderate', 'high', 'critical'];
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isBlocking = (severity) => severity === 'high' || severity === 'critical';

export function parseAuditResult({ error, signal, status, stdout, stderr }) {
  // npm can exit 1 for findings or for a failed request. Require a complete report in either case.
  if (error || signal || ![0, 1].includes(status) || /^npm (?:error|ERR!)/im.test(stderr ?? '')) {
    throw new Error('npm audit failed to collect a report.');
  }
  let report;
  try {
    report = JSON.parse(stdout);
  } catch {
    throw new Error('npm audit did not return valid JSON.');
  }
  if (isObject(report) && Object.hasOwn(report, 'error')) {
    throw new Error('npm audit returned an error instead of a report.');
  }
  if (isObject(report?.vulnerabilities) && status === 0 &&
      Object.values(report.vulnerabilities).some((finding) => isBlocking(finding?.severity))) {
    throw new Error('npm audit exited successfully despite reporting blocking findings.');
  }
  return report;
}

export function evaluateAudit(report, today = new Date().toISOString().slice(0, 10)) {
  const vulnerabilities = report?.vulnerabilities;
  const totals = report?.metadata?.vulnerabilities;
  if (report?.auditReportVersion !== 2 || !isObject(vulnerabilities) || !isObject(totals) || Object.hasOwn(report, 'error')) {
    throw new Error('Unrecognized npm audit report.');
  }

  const entries = Object.entries(vulnerabilities);
  const counts = Object.fromEntries(severities.map((severity) => [severity, 0]));
  for (const [name, finding] of entries) {
    if (!isObject(finding) || finding.name !== name || !severities.includes(finding.severity) ||
        !Array.isArray(finding.via) || !finding.via.length || !Array.isArray(finding.nodes) ||
        !finding.nodes.length || finding.nodes.some((node) => typeof node !== 'string' || !node)) {
      throw new Error(`Malformed npm audit finding for ${name}.`);
    }
    for (const cause of finding.via) {
      if (typeof cause === 'string' && Object.hasOwn(vulnerabilities, cause)) continue;
      if (isObject(cause) && cause.name === name && cause.dependency === name &&
          typeof cause.url === 'string' && typeof cause.range === 'string' && cause.range &&
          severities.includes(cause.severity) &&
          severities.indexOf(cause.severity) <= severities.indexOf(finding.severity)) continue;
      throw new Error(`Malformed npm audit cause for ${name}.`);
    }
    counts[finding.severity]++;
  }
  if (totals.total !== entries.length || severities.some((severity) => totals[severity] !== counts[severity])) {
    throw new Error('npm audit totals do not match the report.');
  }
  const label = `${exception.id} ${exception.package}, through ${exception.expires} UTC`;
  if (today > exception.expires) throw new Error(`Audit exception expired: ${label}.`);

  const isTarget = (cause) => isObject(cause) && cause.url === advisoryURL &&
    cause.name === exception.package && cause.severity === 'high' && cause.range === exception.range;
  const root = vulnerabilities[exception.package];
  if (!root?.via.some(isTarget)) throw new Error(`Audit exception is stale or the advisory changed: ${label}.`);

  function isExcepted(name, visited = new Set()) {
    const finding = vulnerabilities[name];
    if (finding.severity !== 'high' || visited.has(name)) return false;
    if (name === exception.package) return finding.via.every(isTarget);
    const edges = allowedVia.get(name);
    if (!edges) return false;
    const path = new Set(visited).add(name);
    return finding.via.every((cause) => typeof cause === 'string' && edges.includes(cause) && isExcepted(cause, path));
  }

  const blocking = entries.filter(([name, finding]) => isBlocking(finding.severity) && !isExcepted(name));
  if (blocking.length) {
    const description = blocking.map(([name, finding]) => `${name} (${finding.severity})`).join(', ');
    throw new Error(`Unexcepted npm audit findings: ${description}.`);
  }
  return [
    `Temporary audit exception applied: ${label}. ${exception.reason}`,
    ...entries.filter(([, f]) => !isBlocking(f.severity)).map(([name, f]) =>
      `Reported ${f.severity}: ${name} (${f.via.map((cause) => cause.url ?? cause).join(', ')})`),
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const report = parseAuditResult(spawnSync('npm', ['audit', '--json'], {
      encoding: 'utf8', timeout: 120_000, maxBuffer: 8 * 1024 * 1024,
    }));
    for (const line of evaluateAudit(report)) console.log(line);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
