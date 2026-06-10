/**
 * mailto: draft links for report dispatch.
 *
 * Mirrors the iPhone app's user-confirmed Mail-composer flow: the link opens
 * the phone's mail app with a prefilled subject and body, and the user
 * chooses recipients and presses send. Nothing is sent automatically, no
 * recipients are stored, and no network call is made.
 *
 * Bodies are normalized to CRLF and percent-encoded per RFC 6068.
 */

export function mailtoHref({ subject, body, to = "", cc = "" }: { subject: string; body: string; to?: string; cc?: string }): string {
  const normalizedBody = body.replace(/\r\n|\r|\n/g, "\r\n");
  const parts = [`subject=${encodeURIComponent(subject)}`, `body=${encodeURIComponent(normalizedBody)}`];
  if (cc) {
    parts.push(`cc=${encodeURIComponent(cc)}`);
  }
  const query = parts.join("&");
  return `mailto:${encodeURIComponent(to)}?${query}`;
}

/** Subject format matching the iOS DoctorDailyReportService snapshot subject. */
export function doctorReportMailSubject(doctorName: string, reportDate: string): string {
  const cleanedDoctor = doctorName.trim();
  return cleanedDoctor
    ? `CCM Daily Case Status Report - ${cleanedDoctor} - ${reportDate}`
    : `CCM Daily Case Status Report - ${reportDate}`;
}

/** Subject format matching the iOS CDL late-case mail draft subject. */
export function cdlLateRequestMailSubject(reportDate: string): string {
  return `CDL Late Cases Status Request - ${reportDate}`;
}
