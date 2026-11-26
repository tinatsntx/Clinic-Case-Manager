// Timestamp forms whose acceptance must not change across the zod 3.25.76 -> 4.x upgrade. Each
// "accepted" literal is accepted, and each "rejected" literal rejected, by zod 3.25.76
// z.string().datetime({ offset: true }). All are PostgreSQL-representable when accepted.
export const zod3AcceptedOffsetDatetimes: ReadonlyArray<readonly [string, string]> = [
  ["no seconds with Z", "2026-11-24T12:30Z"],
  ["no seconds with colon offset", "2026-11-24T12:30+05:00"],
  ["no seconds with colonless offset", "2026-11-24T12:30-0500"],
  ["colonless offset", "2026-11-24T12:30:00+0500"],
  ["colon offset", "2026-11-24T12:30:00+05:00"],
  ["one fractional digit", "2026-11-24T12:30:00.1Z"],
  ["three fractional digits", "2026-11-24T12:30:00.123Z"],
  ["nine fractional digits with offset", "2026-11-24T12:30:00.123456789-03:30"],
  ["Z", "2026-11-24T12:30:00Z"],
  ["leap day", "2024-02-29T00:00:00Z"]
];

export const zod3RejectedOffsetDatetimes: ReadonlyArray<readonly [string, string]> = [
  ["offset without minutes digits", "2026-11-24T12:30:00+05"],
  ["lowercase z", "2026-11-24T12:30:00z"],
  ["space instead of T", "2026-11-24 12:30:00Z"],
  ["invalid date (Feb 30)", "2026-02-30T12:30:00Z"],
  ["Feb 29 in a non-leap year", "2025-02-29T12:30:00Z"],
  ["hour 24", "2026-11-24T24:00:00Z"],
  ["missing T", "2026-11-2412:30:00Z"],
  ["trailing garbage", "2026-11-24T12:30:00Zjunk"],
  ["trailing space", "2026-11-24T12:30:00+05:00 "],
  ["no offset or Z", "2026-11-24T12:30:00"],
  ["hours only", "2026-11-24T12Z"],
  ["empty fraction", "2026-11-24T12:30:00.Z"],
  ["one-digit offset hour", "2026-11-24T12:30:00+5:00"],
  ["date only", "2026-11-24"]
];
