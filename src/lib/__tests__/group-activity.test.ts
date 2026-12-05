import { describe, expect, it } from "vitest";
import { byLatestActivity, latestActivity, latestActivityByGroup } from "../group-activity";

describe("latestActivity", () => {
  it("uses the newest expense when it's later than the group row", () => {
    // Live site: group row 8 Jun, latest expense 16 Nov.
    const got = latestActivity("2026-06-08T10:00:00Z", [
      { created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" },
      { created_at: "2026-11-16T09:30:00Z", updated_at: "2026-11-16T09:30:00Z" },
    ]);
    expect(got).toBe("2026-11-16T09:30:00Z");
  });

  it("counts edits (updated_at) as well as new rows", () => {
    expect(
      latestActivity("2026-06-08T10:00:00Z", [{ created_at: "2026-07-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" }]),
    ).toBe("2026-12-01T00:00:00Z");
  });

  it("keeps the group's own date when it's newest or there are no expenses", () => {
    expect(latestActivity("2026-12-02T00:00:00Z", [{ created_at: "2026-11-16T00:00:00Z" }])).toBe("2026-12-02T00:00:00Z");
    expect(latestActivity("2026-06-08T10:00:00Z", [])).toBe("2026-06-08T10:00:00Z");
  });

  it("ignores missing or invalid timestamps", () => {
    expect(latestActivity("2026-06-08T10:00:00Z", [{ updated_at: null, created_at: "nope" }])).toBe("2026-06-08T10:00:00Z");
  });
});

describe("latestActivityByGroup / byLatestActivity", () => {
  it("computes per group and sorts newest first", () => {
    const groups = [
      { id: "a", updated_at: "2026-11-01T00:00:00Z" },
      { id: "b", updated_at: "2026-06-08T00:00:00Z" },
    ];
    const activity = latestActivityByGroup(groups, [
      { group_id: "b", created_at: "2026-11-16T00:00:00Z" },
      { group_id: "a", created_at: "2026-10-01T00:00:00Z" },
    ]);
    expect(activity.get("a")).toBe("2026-11-01T00:00:00Z");
    expect(activity.get("b")).toBe("2026-11-16T00:00:00Z");
    expect(byLatestActivity(groups, activity).map((g) => g.id)).toEqual(["b", "a"]);
  });
});
