// Viewer-timezone date helpers. The browser stores its IANA zone in the
// `tz` cookie (components/timezone-cookie.tsx); the server reads it with
// getViewerTimeZone() (lib/timezone-server.ts). When it's unknown (first
// visit, PDF generation, cron) we fall back to India time.

export const TZ_COOKIE = "tz";
export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimeZone(tz: string | null | undefined): string {
  return isValidTimeZone(tz) ? tz : DEFAULT_TIME_ZONE;
}

/** Calendar date ("YYYY-MM-DD") of `at` in `tz`. */
export function ymdInTimeZone(tz: string, at: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

/** "YYYY-MM-DD" shifted by `days` (calendar arithmetic, no time zone involved). */
export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/**
 * The last `n` calendar days ending today in `tz`, inclusive, as YYYY-MM-DD
 * bounds. Expense `date` columns are plain calendar dates, so compare
 * them as strings against these.
 */
export function lastNDays(tz: string, n: number, at: Date = new Date()): { start: string; end: string } {
  const end = ymdInTimeZone(tz, at);
  return { start: addDaysYmd(end, -(n - 1)), end };
}

/** Hour of day (0–23) at `at` in `tz`. */
export function hourInTimeZone(tz: string, at: Date = new Date()): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(at);
  return Number(h);
}

/** "5 December 2026 at 12:45" in `tz` (for "Generated …" stamps). */
export function formatDateTimeInTimeZone(tz: string, at: Date = new Date()): string {
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "long", year: "numeric" }).format(at);
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  return `${date} at ${time}`;
}

/** Short zone label, e.g. "IST" or "GMT+5:30", for showing next to a time. */
export function timeZoneLabel(tz: string, at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat("en-IN", { timeZone: tz, timeZoneName: "short" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? tz;
}
