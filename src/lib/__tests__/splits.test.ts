import { describe, expect, it } from "vitest";
import { computeSplits, splitByPercentages } from "../splits";
import { toPaise } from "../money";
import { simplifyTransfers } from "../simplify-transfers";

const sumPaise = (xs: { share_amount: number }[]) => xs.reduce((a, s) => a + toPaise(s.share_amount), 0);
const three = [
  { user_id: "a", ownership_pct: 33.33 },
  { user_id: "b", ownership_pct: 33.33 },
  { user_id: "c", ownership_pct: 33.34 },
];

describe("computeSplits", () => {
  it("₹100 split equally 3 ways: 33.34 + 33.33 + 33.33 = 100.00", () => {
    const s = computeSplits(100, three, "equal");
    expect(s.map((x) => x.share_amount)).toEqual([33.34, 33.33, 33.33]);
    expect(s.map((x) => x.share_pct)).toEqual([33.34, 33.33, 33.33]);
    expect(sumPaise(s)).toBe(10_000);
  });

  it("ownership % splits always sum to the amount", () => {
    for (const amount of [100, 99.99, 1000.01, 60000, 0.07, 123456.78]) {
      expect(sumPaise(computeSplits(amount, three, "ownership")), String(amount)).toBe(toPaise(amount));
    }
    const s = computeSplits(99.99, [
      { user_id: "a", ownership_pct: 50 },
      { user_id: "b", ownership_pct: 30 },
      { user_id: "c", ownership_pct: "20.00" },
    ], "ownership");
    expect(s.map((x) => x.share_amount)).toEqual([49.99, 30, 20]);
  });

  it("re-splitting an edited amount by the stored percentages still sums exactly", () => {
    const stored = computeSplits(100, three, "equal");
    expect(sumPaise(splitByPercentages(toPaise(250.01), stored))).toBe(25001);
  });

  it("an exactly-split expense leaves no paise behind in balances", () => {
    // Payer a paid ₹100 split 3 ways; b and c owe a. Settling the suggested
    // transfers clears everything (no ₹0.01 residue).
    const s = computeSplits(100, three, "equal");
    const owed = s.filter((x) => x.user_id !== "a");
    const transfers = simplifyTransfers(owed.map((x) => ({ creditor_id: "a", debtor_id: x.user_id, net_amount: x.share_amount })));
    expect(transfers.reduce((t, x) => t + toPaise(x.amount), 0)).toBe(10_000 - toPaise(s[0].share_amount));
  });
});

describe("simplifyTransfers in paise", () => {
  it("returns exact amounts (no whole-rupee rounding mid-calculation)", () => {
    const t = simplifyTransfers([
      { creditor_id: "a", debtor_id: "b", net_amount: "20810.40" },
      { creditor_id: "c", debtor_id: "a", net_amount: "5125.45" },
    ]);
    // a is owed 20810.40 and owes 5125.45 → b pays: a 15684.95, c 5125.45.
    expect(t).toContainEqual({ from: "b", to: "a", amount: 15684.95 });
    expect(t).toContainEqual({ from: "b", to: "c", amount: 5125.45 });
    expect(t.reduce((s, x) => s + toPaise(x.amount), 0)).toBe(toPaise(20810.4));
  });
});

describe("inferSplitMethod", () => {
  it("recognises equal, ownership and custom splits", async () => {
    const { inferSplitMethod } = await import("../splits");
    const owners = [
      { user_id: "a", ownership_pct: 50 },
      { user_id: "b", ownership_pct: 30 },
      { user_id: "c", ownership_pct: 20 },
    ];
    expect(inferSplitMethod(computeSplits(100, owners, "equal"), owners)).toBe("equal");
    expect(inferSplitMethod(computeSplits(100, owners, "ownership"), owners)).toBe("ownership");
    expect(inferSplitMethod([{ user_id: "a", share_pct: 90 }, { user_id: "b", share_pct: 10 }], owners)).toBe("custom");
    // A member who has since left the group → custom.
    expect(inferSplitMethod([...computeSplits(100, owners, "ownership"), { user_id: "gone", share_pct: 0 }], owners)).toBe("custom");
  });
});
