import { z } from "zod";

// The exact acceptance set of Zod 3.25.76's z.string().datetime({ offset: true }) (precision unset,
// local false, offset true), built literally from zod@3.25.76 v3/types.js dateRegexSource,
// timeRegexSource and datetimeRegex. Zod 4 narrowed the same call (it rejects "...T12:30Z" without
// seconds and the colonless offset "+0500"), so the zod 3 -> 4 upgrade would otherwise have changed
// which client timestamps are accepted. Do not edit this to "fix" ISO-8601 edge cases: the point is
// that the accepted/rejected set stays what it was before the upgrade.
const zod3DateRegexSource = `((\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\\d|3[01])|(0[469]|11)-(0[1-9]|[12]\\d|30)|(02)-(0[1-9]|1\\d|2[0-8])))`;
const zod3TimeRegexSource = `([01]\\d|2[0-3]):[0-5]\\d(:[0-5]\\d(\\.\\d+)?)?`;

export const zod3OffsetDatetimeRegex = new RegExp(
  `^${zod3DateRegexSource}T${zod3TimeRegexSource}(Z|([+-]\\d{2}:?\\d{2}))$`
);

/**
 * Drop-in for Zod 3.25.76 z.string().datetime({ offset: true }). A format failure is one
 * invalid_format issue (format "regex") on Zod 4.
 */
export const offsetDatetimeStringSchema = z
  .string()
  .regex(zod3OffsetDatetimeRegex, "Expected an ISO 8601 date-time with Z or a UTC offset.");
