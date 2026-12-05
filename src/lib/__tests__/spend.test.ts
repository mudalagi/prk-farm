import { describe, expect, it } from "vitest";
import { isSpend, spendByGroup, spendRows, totalSpent } from "../spend";

describe("totalSpent", () => {
  it("excludes settlements", () => {
    // The live-site discrepancy: ₹2,58,66,427 including a ₹1,00,469 settlement.
    const rows = [
      { amount: 25765958, is_settlement: false },
      { amount: 100469, is_settlement: true },
    ];
    expect(totalSpent(rows)).toBe(25765958);
  });

  it("treats a missing is_settlement flag as spend (rows from before migration 010)", () => {
    expect(totalSpent([{ amount: 500 }, { amount: "250.50", is_settlement: null }])).toBe(750.5);
  });

  it("sums exactly in paise", () => {
    expect(totalSpent([{ amount: 0.1 }, { amount: 0.2 }])).toBe(0.3);
    expect(totalSpent(Array.from({ length: 1000 }, () => ({ amount: "33.33" })))).toBe(33330);
  });

  it("is 0 for no rows or only settlements", () => {
    expect(totalSpent([])).toBe(0);
    expect(totalSpent([{ amount: 10, is_settlement: true }])).toBe(0);
  });
});

describe("spendByGroup", () => {
  it("totals and counts per group without settlements", () => {
    const m = spendByGroup([
      { group_id: "a", amount: 100 },
      { group_id: "a", amount: 50, is_settlement: true },
      { group_id: "b", amount: "19.99" },
      { group_id: "a", amount: "0.01" },
    ]);
    expect(m.get("a")).toEqual({ total: 100.01, count: 2 });
    expect(m.get("b")).toEqual({ total: 19.99, count: 1 });
  });

  it("omits groups that only have settlements", () => {
    expect(spendByGroup([{ group_id: "a", amount: 5, is_settlement: true }]).has("a")).toBe(false);
  });
});

describe("isSpend / spendRows", () => {
  it("filters settlements out", () => {
    const rows = [{ id: 1 }, { id: 2, is_settlement: true }, { id: 3, is_settlement: false }];
    expect(spendRows(rows).map((r) => r.id)).toEqual([1, 3]);
    expect(isSpend({ is_settlement: true })).toBe(false);
  });
});
