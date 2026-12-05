import { describe, expect, it } from "vitest";
import {
  ACTIVITY_CATEGORIES,
  categoryInfo,
  formatQuantity,
  logActivityHref,
  openFollowUps,
  parseActivityForm,
  parseTimelineShow,
} from "@/lib/activities";
import { isWorkflowPath, workflowGroupId } from "@/lib/workflow";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function fd(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

describe("activity categories", () => {
  it("match the database check constraint exactly", () => {
    const sql = readFileSync(join(process.cwd(), "supabase/migrations/014_farm_activities.sql"), "utf8");
    const list = /category in \(([\s\S]*?)\)\)/.exec(sql)![1];
    const inDb = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
    expect(ACTIVITY_CATEGORIES.map((c) => c.key).sort()).toEqual(inDb);
  });

  it("cover the common farm jobs", () => {
    const labels = ACTIVITY_CATEGORIES.map((c) => c.label).join(" ");
    for (const word of ["Planting", "Fertiliser", "Pump set", "Electricity", "CCTV", "Harvest", "Fencing", "Borewell"]) {
      expect(labels).toContain(word);
    }
  });

  it("unknown keys fall back to Other", () => {
    expect(categoryInfo("nope").key).toBe("other");
  });
});

describe("parseActivityForm", () => {
  const base = { category: "fertiliser", title: "  Urea   dose ", date: "2026-12-05" };

  it("parses a full entry", () => {
    const r = parseActivityForm(
      fd({ ...base, quantity: "1,200.456", unit: " bags ", notes: " row 4 ", follow_up_on: "2027-01-05", expense_id: "" }),
    );
    expect(r).toEqual({
      value: {
        category: "fertiliser",
        title: "Urea dose",
        date: "2026-12-05",
        notes: "row 4",
        quantity: 1200.46,
        unit: "bags",
        follow_up_on: "2027-01-05",
        expense_id: null,
      },
    });
  });

  it("uses the category name when the title is blank", () => {
    const r = parseActivityForm(fd({ category: "pump_set", title: "", date: "2026-12-05" }));
    expect("value" in r && r.value.title).toBe("Pump set");
  });

  it.each([
    [{ ...base, category: "party" }, /kind of activity/],
    [{ ...base, date: "" }, /Date is required/],
    [{ ...base, date: "2026-02-30" }, /Date is required/],
    [{ ...base, quantity: "-3" }, /greater than zero/],
    [{ ...base, quantity: "abc" }, /greater than zero/],
    [{ ...base, unit: "bags" }, /Add a quantity/],
    [{ ...base, follow_up_on: "2026-12-01" }, /can't be before/],
    [{ ...base, expense_id: "not-a-uuid" }, /Linked expense/],
    [{ ...base, title: "x".repeat(121) }, /120 characters/],
  ])("rejects %o", (fields, msg) => {
    const r = parseActivityForm(fd(fields as Record<string, string>));
    expect("error" in r && r.error).toMatch(msg);
  });
});

describe("openFollowUps", () => {
  const row = (id: string, over: Partial<{ group_id: string; category: string; date: string; created_at: string; follow_up_on: string | null }>) => ({
    id,
    group_id: "g1",
    category: "fertiliser",
    date: "2026-11-01",
    created_at: "2026-11-01T00:00:00Z",
    follow_up_on: null as string | null,
    ...over,
  });

  it("is open until a later activity of the same kind is logged in the same group", () => {
    const first = row("a", { follow_up_on: "2026-12-01" });
    expect(openFollowUps([first], "2026-12-05").map((r) => [r.id, r.overdue])).toEqual([["a", true]]);
    // Next dose logged: the reminder closes.
    expect(openFollowUps([first, row("b", { date: "2026-12-02" })], "2026-12-05")).toEqual([]);
    // A different category or group doesn't close it.
    expect(openFollowUps([first, row("c", { date: "2026-12-02", category: "pump_set" })], "2026-12-05")).toHaveLength(1);
    expect(openFollowUps([first, row("d", { date: "2026-12-02", group_id: "g2" })], "2026-12-05")).toHaveLength(1);
  });

  it("sorts by due date and flags only past ones as overdue", () => {
    const r = openFollowUps(
      [
        row("late", { category: "pump_set", follow_up_on: "2027-03-01" }),
        row("soon", { category: "electricity", follow_up_on: "2026-12-05" }),
      ],
      "2026-12-05",
    );
    expect(r.map((x) => [x.id, x.overdue])).toEqual([
      ["soon", false],
      ["late", false],
    ]);
  });
});

describe("helpers", () => {
  it("formats quantities in Indian style", () => {
    expect(formatQuantity(120000, "nuts")).toBe("1,20,000 nuts");
    expect(formatQuantity("3.50", "acres")).toBe("3.5 acres");
    expect(formatQuantity(null, "bags")).toBeNull();
  });

  it("Log activity goes to the active group or the picker", () => {
    expect(logActivityHref("g 1")).toBe("/groups/g%201/activities/new");
    expect(logActivityHref(null)).toBe("/groups");
  });

  it("parses the timeline filter", () => {
    expect(parseTimelineShow("activities")).toBe("activities");
    expect(parseTimelineShow("money")).toBe("money");
    expect(parseTimelineShow(["money"])).toBe("all");
    expect(parseTimelineShow(undefined)).toBe("all");
  });

  it("activity forms are group workflows (group switching locked)", () => {
    expect(workflowGroupId("/groups/g1/activities/new")).toBe("g1");
    expect(isWorkflowPath("/groups/g1/activities/a1/edit")).toBe(true);
    expect(isWorkflowPath("/groups/g1/activities")).toBe(false);
  });
});
