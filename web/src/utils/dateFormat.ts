import { CLINIC_TIME_ZONE, endOfClinicDay, isDateOnly } from "../domain/clinicTime";

type DisplayDateOptions = {
  fallback?: string;
  locale?: string;
  dateOnly?: Intl.DateTimeFormatOptions;
  dateTime?: Intl.DateTimeFormatOptions;
};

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

  return new Intl.DateTimeFormat(options.locale, {
    ...(dateOnly ? options.dateOnly : options.dateTime),
    timeZone: dateOnly ? "UTC" : CLINIC_TIME_ZONE
  }).format(date);
}

export function dueComparisonTime(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }
  const date = isDateOnly(value) ? endOfClinicDay(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
}
