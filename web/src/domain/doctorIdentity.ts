const DROPPED_DOCTOR_TOKENS = new Set([
  "DR",
  "DOCTOR",
  "PROVIDER",
  "DDS",
  "DMD",
  "MD",
  "PHD"
]);

function normalizedDoctorName(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, " ");
}

/** Keep web doctor grouping aligned with DoctorDailyReportService.doctorIdentityKey on iPhone. */
export function doctorIdentityKey(value: string): string {
  const cleaned = value
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";

  const tokens = cleaned
    .split(" ")
    .filter((token) => !DROPPED_DOCTOR_TOKENS.has(token));

  return tokens.length > 0 ? tokens.join(" ") : normalizedDoctorName(value);
}
