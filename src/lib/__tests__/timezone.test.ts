import { describe, expect, it } from "vitest";
import {
  addDaysYmd,
  formatDateTimeInTimeZone,
  hourInTimeZone,
  lastNDays,
  resolveTimeZone,
  ymdInTimeZone,
} from "../timezone";

// 5 Dec 2026, 19:15 UTC = 6 Dec 00:45 in Kolkata (UTC+5:30).
const AT = new Date("2026-12-05T19:15:00Z");

describe("timezone helpers", () => {
  it("falls back to Asia/Kolkata for missing or invalid zones", () => {
    expect(resolveTimeZone(undefined)).toBe("Asia/Kolkata");
    expect(resolveTimeZone("Not/AZone")).toBe("Asia/Kolkata");
    expect(resolveTimeZone("Europe/London")).toBe("Europe/London");
  });

  it("gives the calendar date in the viewer's zone, not UTC", () => {
    expect(ymdInTimeZone("UTC", AT)).toBe("2026-12-05");
    expect(ymdInTimeZone("Asia/Kolkata", AT)).toBe("2026-12-06");
    expect(ymdInTimeZone("America/Los_Angeles", AT)).toBe("2026-12-05");
  });

  it("computes 7-day windows inclusive of today", () => {
    expect(lastNDays("Asia/Kolkata", 7, AT)).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    expect(lastNDays("UTC", 7, AT)).toEqual({ start: "2026-11-29", end: "2026-12-05" });
  });

  it("does calendar arithmetic across month and year ends", () => {
    expect(addDaysYmd("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysYmd("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("formats times in the zone (the 'Generated …' bug was UTC)", () => {
    expect(hourInTimeZone("Asia/Kolkata", AT)).toBe(0);
    expect(formatDateTimeInTimeZone("Asia/Kolkata", AT)).toBe("6 December 2026 at 00:45");
    expect(formatDateTimeInTimeZone("UTC", AT)).toBe("5 December 2026 at 19:15");
  });
});
