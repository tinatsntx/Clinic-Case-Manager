import { CLINIC_TIME_ZONE, endOfClinicDay, isDateOnly } from "../domain/clinicTime";

type DisplayDateOptions = {
  fallback?: string;
  locale?: string;
  dateOnly?: Intl.DateTimeFormatOptions;
  dateTime?: Intl.DateTimeFormatOptions;
};

const displayDateFormatters = new Map<string, Intl.DateTimeFormat>();

function getDisplayDateFormatter(
  locale: string | undefined,
  timeZone: string,
  formatOptions: Intl.DateTimeFormatOptions | undefined
): Intl.DateTimeFormat {
  const key = `${locale ?? ""}|${timeZone}|${formatOptions ? JSON.stringify(formatOptions) : ""}`;
  let formatter = displayDateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      ...formatOptions,
      timeZone
    });
    if (displayDateFormatters.size >= 64) {
      displayDateFormatters.clear();
    }
    displayDateFormatters.set(key, formatter);
  }
  return formatter;
}

export function formatDisplayDate(value: string | null | undefined, options: DisplayDateOptions = {}): string {
  const fallback = options.fallback ?? "Not set";
  if (!value) {
    return fallback;
  }

  const dateOnly = isDateOnly(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }

  return getDisplayDateFormatter(
    options.locale,
    dateOnly ? "UTC" : CLINIC_TIME_ZONE,
    dateOnly ? options.dateOnly : options.dateTime
  ).format(date);
}

export function dueComparisonTime(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }
  const date = isDateOnly(value) ? endOfClinicDay(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
}
