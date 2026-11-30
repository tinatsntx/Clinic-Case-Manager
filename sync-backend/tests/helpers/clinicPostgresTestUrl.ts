export function clinicPostgresTestUrl(value: string): URL {
  const target = new URL(value);
  if (!["postgres:", "postgresql:"].includes(target.protocol) ||
      !["127.0.0.1", "localhost"].includes(target.hostname) ||
      !/^\/ccm_(clinic_ci|[a-z0-9_]+_test)$/u.test(target.pathname) || target.search || target.hash) {
    throw new Error("Rehearsal requires a loopback CCM test database URL.");
  }
  return target;
}
