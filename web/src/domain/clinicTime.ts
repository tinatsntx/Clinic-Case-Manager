export const CLINIC_TIME_ZONE = "America/Chicago";

const clinicClock = new Intl.DateTimeFormat("en-US", {
  timeZone: CLINIC_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});
const dayInMillis = 24 * 60 * 60 * 1000;

export function isDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function clinicMinute(instant: Date): string {
  const parts = Object.fromEntries(clinicClock.formatToParts(instant).map(({ type, value }) => [type, value]));
  return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function clinicDateTimeInput(value: string | null | undefined): string {
  if (!value) return "";
  if (isDateOnly(value)) return `${value}T00:00`;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) ? clinicMinute(instant) : "";
}

export function clinicDayKey(value: string | null | undefined): string {
  return clinicDateTimeInput(value).slice(0, 10);
}

function minuteAsUtc(minute: string): number {
  return Date.parse(`${minute}:00Z`);
}

export function instantFromClinicDateTime(minute: string): string | null {
  const wallTime = minuteAsUtc(minute);
  if (!Number.isFinite(wallTime)) return null;

  // Check the offsets on both sides of a possible Chicago clock change.
  const candidates = [wallTime - dayInMillis, wallTime + dayInMillis].map((sample) => {
    const offset = minuteAsUtc(clinicMinute(new Date(sample))) - sample;
    return new Date(wallTime - offset);
  });
  // No match means a spring gap. The earlier match wins during the fall overlap.
  const match = candidates.find((candidate) => clinicMinute(candidate) === minute);
  return match?.toISOString() ?? null;
}

export function instantForClinicDay(day: string): string | null {
  return instantFromClinicDateTime(`${day}T12:00`);
}
