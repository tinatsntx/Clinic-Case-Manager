type DisplayDateOptions = {
  fallback?: string;
  locale?: string;
  dateOnly?: Intl.DateTimeFormatOptions;
  dateTime?: Intl.DateTimeFormatOptions;
};

function isDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function dateOnlyToLocalDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatDisplayDate(value: string | null | undefined, options: DisplayDateOptions = {}): string {
  const fallback = options.fallback ?? "Not set";
  if (!value) {
    return fallback;
  }

  const date = isDateOnly(value) ? dateOnlyToLocalDate(value) : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }

  return new Intl.DateTimeFormat(options.locale, isDateOnly(value) ? options.dateOnly : options.dateTime).format(date);
}

export function dueComparisonTime(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }
  if (isDateOnly(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day, 23, 59, 59, 999).getTime();
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
}
