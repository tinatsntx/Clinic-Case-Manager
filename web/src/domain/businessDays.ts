// UTC dates represent calendar components here. Convert real instants to clinic day keys before doing calendar math.
function shiftUtcDate(date: Date, days: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

export function addDays(day: string, days: number): string {
  return shiftUtcDate(new Date(day), days).toISOString().slice(0, 10);
}

export function nextBusinessDayOnOrAfter(day: string): string {
  let cursor = day;
  while (!isBusinessDay(cursor)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

export function nextBusinessDayAfter(day: string): string {
  return nextBusinessDayOnOrAfter(addDays(day, 1));
}

export function addBusinessDays(start: string, count: number): string {
  const targetCount = Math.max(0, Math.floor(count));
  let cursor = nextBusinessDayOnOrAfter(start);
  let added = 0;
  while (added < targetCount) {
    cursor = addDays(cursor, 1);
    if (isBusinessDay(cursor)) added += 1;
  }
  return cursor;
}

export function elapsedBusinessDays(start: string, end: string): number {
  if (!start || !end || end <= start) return 0;

  let count = 0;
  for (let cursor = addDays(start, 1); cursor <= end; cursor = addDays(cursor, 1)) {
    if (isBusinessDay(cursor)) count += 1;
  }
  return count;
}

function isBusinessDay(day: string): boolean {
  const date = new Date(day);
  const weekday = date.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  return !holidaysAround(date.getUTCFullYear()).has(day);
}

const holidayCache = new Map<number, Set<string>>();

function holidaysAround(year: number): Set<string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const keys = new Set(
    [year - 1, year, year + 1].flatMap((candidate) =>
      holidays(candidate).map((date) => date.toISOString().slice(0, 10))
    )
  );
  holidayCache.set(year, keys);
  return keys;
}

function holidays(year: number): Date[] {
  const fixed = [
    observedFixedHoliday(year, 0, 1),
    observedFixedHoliday(year, 5, 19),
    observedFixedHoliday(year, 6, 4),
    observedFixedHoliday(year, 10, 11),
    observedFixedHoliday(year, 11, 25)
  ];

  const variable = [
    nthWeekday(year, 0, 1, 3),
    nthWeekday(year, 1, 1, 3),
    lastWeekday(year, 4, 1),
    nthWeekday(year, 8, 1, 1),
    nthWeekday(year, 9, 1, 2),
    nthWeekday(year, 10, 4, 4)
  ];
  const nextNewYearObserved = observedFixedHoliday(year + 1, 0, 1);
  return [...fixed, ...variable, nextNewYearObserved];
}

function observedFixedHoliday(year: number, month: number, day: number): Date {
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCDay() === 6) return shiftUtcDate(date, -1);
  if (date.getUTCDay() === 0) return shiftUtcDate(date, 1);
  return date;
}

function nthWeekday(year: number, month: number, weekday: number, ordinal: number): Date {
  const first = new Date(Date.UTC(year, month, 1));
  const delta = (weekday - first.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(year, month, 1 + delta + (ordinal - 1) * 7));
}

function lastWeekday(year: number, month: number, weekday: number): Date {
  const last = new Date(Date.UTC(year, month + 1, 0));
  const delta = (last.getUTCDay() - weekday + 7) % 7;
  return shiftUtcDate(last, -delta);
}
