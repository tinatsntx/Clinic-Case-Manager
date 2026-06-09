export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function nextBusinessDayOnOrAfter(date: Date): Date {
  let cursor = startOfLocalDay(date);
  while (!isBusinessDay(cursor)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

export function nextBusinessDayAfter(date: Date): Date {
  let cursor = addDays(startOfLocalDay(date), 1);
  while (!isBusinessDay(cursor)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

export function addBusinessDays(start: Date, count: number): Date {
  const targetCount = Math.max(0, Math.floor(count));
  let cursor = nextBusinessDayOnOrAfter(start);
  let added = 0;
  while (added < targetCount) {
    cursor = addDays(cursor, 1);
    if (isBusinessDay(cursor)) {
      added += 1;
    }
  }
  return nextBusinessDayOnOrAfter(cursor);
}

export function elapsedBusinessDays(start: Date, end: Date): number {
  const startDay = startOfLocalDay(start);
  const endDay = startOfLocalDay(end);
  if (endDay.getTime() <= startDay.getTime()) {
    return 0;
  }

  let count = 0;
  let cursor = startDay;
  while (true) {
    cursor = addDays(cursor, 1);
    if (cursor.getTime() > endDay.getTime()) break;
    if (isBusinessDay(cursor)) count += 1;
  }
  return count;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function isBusinessDay(date: Date): boolean {
  const day = date.getDay();
  if (day === 0 || day === 6) return false;
  return !holidaysAround(date.getFullYear()).has(dayKey(date));
}

function holidaysAround(year: number): Set<string> {
  return new Set([year - 1, year, year + 1].flatMap((candidate) => holidays(candidate).map(dayKey)));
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
  return [...fixed, ...variable, nextNewYearObserved].filter((date): date is Date => date !== null);
}

function observedFixedHoliday(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month, day);
  if (date.getDay() === 6) return addDays(date, -1);
  if (date.getDay() === 0) return addDays(date, 1);
  return date;
}

function nthWeekday(year: number, month: number, weekday: number, ordinal: number): Date {
  const first = new Date(year, month, 1);
  const delta = (weekday - first.getDay() + 7) % 7;
  return new Date(year, month, 1 + delta + (ordinal - 1) * 7);
}

function lastWeekday(year: number, month: number, weekday: number): Date {
  const last = new Date(year, month + 1, 0);
  const delta = (last.getDay() - weekday + 7) % 7;
  return addDays(last, -delta);
}

function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
