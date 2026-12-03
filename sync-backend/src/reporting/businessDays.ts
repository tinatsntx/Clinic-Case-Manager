/**
 * Timezone-aware business-day engine for backend reporting.
 *
 * The web and iOS clients compute business days in the browser/device local
 * timezone. The backend runs in UTC, so this engine works on clinic-local
 * day keys (`YYYY-MM-DD`) derived from instants via an explicit IANA
 * timezone (default `America/Chicago`, matching the iOS
 * `DoctorDailyReportService.defaultTimeZone`). Day arithmetic itself is
 * pure year/month/day math and never depends on the server timezone.
 *
 * Holiday rules mirror `web/src/domain/businessDays.ts` and the iOS
 * `BusinessDayCalendar`: fixed federal holidays observed on the nearest
 * weekday, the variable federal holidays, and next year's observed New
 * Year's Day when it falls inside the current year.
 */

export const DEFAULT_CLINIC_TIME_ZONE = "America/Chicago";

export interface DayKeyParts {
  year: number;
  month: number;
  day: number;
}

const DAY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDayKey(key: string): DayKeyParts | null {
  const match = DAY_KEY_PATTERN.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function dayKey(parts: DayKeyParts): string {
  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year}-${month}-${day}`;
}

const dayKeyFormatters = new Map<string, Intl.DateTimeFormat>();

function dayKeyFormatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = dayKeyFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
    if (dayKeyFormatters.size >= 64) {
      dayKeyFormatters.clear();
    }
    dayKeyFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Convert an instant to its clinic-local `YYYY-MM-DD` day key. */
export function clinicDayKey(instant: Date, timeZone: string = DEFAULT_CLINIC_TIME_ZONE): string {
  return dayKeyFormatterFor(timeZone).format(instant);
}

/**
 * Parse an ISO date or date-time string into a clinic-local day key.
 * Plain `YYYY-MM-DD` values are treated as already clinic-local.
 */
export function clinicDayKeyFromIso(
  value: string | null | undefined,
  timeZone: string = DEFAULT_CLINIC_TIME_ZONE
): string | null {
  if (!value) return null;
  if (DAY_KEY_PATTERN.test(value)) {
    return parseDayKey(value) ? value : null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return clinicDayKey(parsed, timeZone);
}

function addDaysToParts(parts: DayKeyParts, days: number): DayKeyParts {
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

export function addDays(key: string, days: number): string {
  const parts = parseDayKey(key);
  if (!parts) throw new RangeError(`Invalid day key: ${key}`);
  return dayKey(addDaysToParts(parts, days));
}

function weekday(parts: DayKeyParts): number {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

function observedFixedHoliday(year: number, month: number, day: number): DayKeyParts {
  const parts = { year, month, day };
  const dow = weekday(parts);
  if (dow === 6) return addDaysToParts(parts, -1);
  if (dow === 0) return addDaysToParts(parts, 1);
  return parts;
}

function nthWeekday(year: number, month: number, targetWeekday: number, ordinal: number): DayKeyParts {
  const first = { year, month, day: 1 };
  const delta = (targetWeekday - weekday(first) + 7) % 7;
  return { year, month, day: 1 + delta + (ordinal - 1) * 7 };
}

function lastWeekday(year: number, month: number, targetWeekday: number): DayKeyParts {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = { year, month, day: lastDay };
  const delta = (weekday(last) - targetWeekday + 7) % 7;
  return addDaysToParts(last, -delta);
}

function holidaysForYear(year: number): DayKeyParts[] {
  return [
    observedFixedHoliday(year, 1, 1),
    observedFixedHoliday(year, 6, 19),
    observedFixedHoliday(year, 7, 4),
    observedFixedHoliday(year, 11, 11),
    observedFixedHoliday(year, 12, 25),
    nthWeekday(year, 1, 1, 3),
    nthWeekday(year, 2, 1, 3),
    lastWeekday(year, 5, 1),
    nthWeekday(year, 9, 1, 1),
    nthWeekday(year, 10, 1, 2),
    nthWeekday(year, 11, 4, 4),
    observedFixedHoliday(year + 1, 1, 1)
  ];
}

const holidayCache = new Map<number, Set<string>>();

function holidaysAround(year: number): Set<string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const keys = new Set<string>();
  for (const candidate of [year - 1, year, year + 1]) {
    for (const holiday of holidaysForYear(candidate)) {
      keys.add(dayKey(holiday));
    }
  }
  holidayCache.set(year, keys);
  return keys;
}

export function isBusinessDay(key: string): boolean {
  const parts = parseDayKey(key);
  if (!parts) throw new RangeError(`Invalid day key: ${key}`);
  const dow = weekday(parts);
  if (dow === 0 || dow === 6) return false;
  return !holidaysAround(parts.year).has(key);
}

export function nextBusinessDayOnOrAfter(key: string): string {
  let cursor = key;
  if (!parseDayKey(cursor)) throw new RangeError(`Invalid day key: ${key}`);
  while (!isBusinessDay(cursor)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

export function nextBusinessDayAfter(key: string): string {
  return nextBusinessDayOnOrAfter(addDays(key, 1));
}

export function addBusinessDays(key: string, count: number): string {
  const targetCount = Math.max(0, Math.floor(count));
  let cursor = nextBusinessDayOnOrAfter(key);
  let added = 0;
  while (added < targetCount) {
    cursor = addDays(cursor, 1);
    if (isBusinessDay(cursor)) {
      added += 1;
    }
  }
  return cursor;
}

export function elapsedBusinessDays(startKey: string, endKey: string): number {
  const start = parseDayKey(startKey);
  const end = parseDayKey(endKey);
  if (!start || !end) {
    throw new RangeError(`Invalid day key range: ${startKey}..${endKey}`);
  }
  if (endKey <= startKey) return 0;

  let count = 0;
  let cursor = startKey;
  while (true) {
    cursor = addDays(cursor, 1);
    if (cursor > endKey) break;
    if (isBusinessDay(cursor)) count += 1;
  }
  return count;
}
