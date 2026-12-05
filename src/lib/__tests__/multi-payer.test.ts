import { describe, expect, it } from "vitest";
import { memberNetsPaise, payerLabel, payersOf, primaryPayer, validatePayers } from "../payers";
import { findDuplicate, normalizeDescription } from "../duplicates";
import { computeSplits, customSplits } from "../splits";
import { simplifyNetPaise } from "../simplify-transfers";

const members = [
  { user_id: "kiran", ownership_pct: 50 },
  { user_id: "pavan", ownership_pct: 25 },
  { user_id: "raghav", ownership_pct: 25 },
];

describe("payersOf", () => {
  it("treats an expense without payer rows as one payer of the full amount", () => {
    expect(payersOf({ amount: "60000.00", paid_by: "kiran" })).toEqual([{ user_id: "kiran", paidPaise: 6_000_000 }]);
    expect(payersOf({ amount: 100, paid_by: "kiran", expense_payers: [] })).toEqual([{ user_id: "kiran", paidPaise: 10_000 }]);
  });

  it("uses the payer rows when present", () => {
    const e = { amount: 60000, paid_by: "kiran", expense_payers: [{ user_id: "kiran", amount: 30000 }, { user_id: "pavan", amount: "30000.00" }] };
    expect(payersOf(e)).toEqual([
      { user_id: "kiran", paidPaise: 3_000_000 },
      { user_id: "pavan", paidPaise: 3_000_000 },
    ]);
  });

  it("primary payer is the largest (ties: first)", () => {
    expect(primaryPayer([{ user_id: "a", paidPaise: 1 }, { user_id: "b", paidPaise: 5 }])).toBe("b");
    expect(primaryPayer([{ user_id: "a", paidPaise: 5 }, { user_id: "b", paidPaise: 5 }])).toBe("a");
    expect(payerLabel("Kiran", 2)).toBe("Kiran +1");
    expect(payerLabel("Kiran", 1)).toBe("Kiran");
  });
});

describe("split-payer balances", () => {
  it("credits each payer with their own amount", () => {
    // ₹60,000 paid half each by Kiran and Pavan, split by ownership 50/25/25.
    const e = {
      amount: 60000,
      paid_by: "kiran",
      expense_payers: [{ user_id: "kiran", amount: 30000 }, { user_id: "pavan", amount: 30000 }],
      splits: computeSplits(60000, members, "ownership"),
    };
    const net = memberNetsPaise([e]);
    expect(net.get("kiran")).toBe(3_000_000 - 3_000_000); // paid 30k, share 30k
    expect(net.get("pavan")).toBe(3_000_000 - 1_500_000); // paid 30k, share 15k
    expect(net.get("raghav")).toBe(-1_500_000); // paid 0, share 15k
    // Settling: Raghav pays Pavan ₹15,000; Kiran is square.
    expect(simplifyNetPaise(net)).toEqual([{ from: "raghav", to: "pavan", amount: 15000 }]);
  });

  it("matches the old single-payer result when there is one payer", () => {
    const single = { amount: 60000, paid_by: "kiran", splits: computeSplits(60000, members, "ownership") };
    const net = memberNetsPaise([single]);
    expect(net.get("kiran")).toBe(6_000_000 - 3_000_000);
    expect(net.get("pavan")).toBe(-1_500_000);
    expect(net.get("raghav")).toBe(-1_500_000);
  });

  it("nets always sum to zero", () => {
    const e = {
      amount: 1000.01,
      paid_by: "a",
      expense_payers: [{ user_id: "kiran", amount: 333.33 }, { user_id: "raghav", amount: 666.68 }],
      splits: computeSplits(1000.01, members, "equal"),
    };
    const total = [...memberNetsPaise([e]).values()].reduce((a, b) => a + b, 0);
    expect(total).toBe(0);
  });
});

describe("validatePayers", () => {
  const ids = new Set(["kiran", "pavan"]);
  it("requires amounts summing to the total", () => {
    expect(validatePayers([{ user_id: "kiran", paidPaise: 3000 }, { user_id: "pavan", paidPaise: 7000 }], 10_000, ids)).toBeNull();
    expect(validatePayers([{ user_id: "kiran", paidPaise: 3000 }], 10_000, ids)).toMatch(/₹70\.00 short/);
    expect(validatePayers([{ user_id: "kiran", paidPaise: 12_000 }], 10_000, ids)).toMatch(/₹20\.00 over/);
  });
  it("rejects non-members, duplicates and zero amounts", () => {
    expect(validatePayers([{ user_id: "stranger", paidPaise: 10_000 }], 10_000, ids)).toMatch(/member/);
    expect(validatePayers([{ user_id: "kiran", paidPaise: 5000 }, { user_id: "kiran", paidPaise: 5000 }], 10_000, ids)).toMatch(/more than once/);
    expect(validatePayers([{ user_id: "kiran", paidPaise: 10_000 }, { user_id: "pavan", paidPaise: 0 }], 10_000, ids)).toMatch(/more than zero/);
    expect(validatePayers([], 10_000, ids)).toMatch(/who paid/);
  });
});

describe("customSplits", () => {
  it("accepts amounts that sum to the total and derives percentages summing to 100", () => {
    const r = customSplits(10_000, [
      { user_id: "a", amountPaise: 5000 },
      { user_id: "b", amountPaise: 3333 },
      { user_id: "c", amountPaise: 1667 },
    ]);
    if ("error" in r) throw new Error(r.error);
    expect(r.splits.map((s) => s.share_amount)).toEqual([50, 33.33, 16.67]);
    expect(Math.round(r.splits.reduce((a, s) => a + s.share_pct, 0) * 100)).toBe(10_000);
  });
  it("rejects totals that don't match and drops zero shares", () => {
    expect(customSplits(10_000, [{ user_id: "a", amountPaise: 9_000 }])).toEqual({ error: "Shares are ₹10.00 short of the total" });
    const r = customSplits(10_000, [{ user_id: "a", amountPaise: 10_000 }, { user_id: "b", amountPaise: 0 }]);
    expect("splits" in r && r.splits.map((s) => s.user_id)).toEqual(["a"]);
  });
});

describe("findDuplicate", () => {
  const existing = [
    {
      id: "e1",
      description: "Borewell expense",
      amountPaise: 6_000_000,
      date: "2026-05-17",
      payers: [{ user_id: "kiran", paidPaise: 6_000_000 }],
    },
  ];
  const base = { description: "Borewell expense", amountPaise: 6_000_000, date: "2026-05-17" };

  it("does NOT fire when the payers differ (the genuine half-each case)", () => {
    expect(findDuplicate({ ...base, payers: [{ user_id: "pavan", paidPaise: 6_000_000 }] }, existing)).toBeNull();
    expect(
      findDuplicate({ ...base, payers: [{ user_id: "kiran", paidPaise: 3_000_000 }, { user_id: "pavan", paidPaise: 3_000_000 }] }, existing),
    ).toBeNull();
  });

  it("fires only when payer, amount, date (±1 day) and description all match", () => {
    const same = [{ user_id: "kiran", paidPaise: 6_000_000 }];
    expect(findDuplicate({ ...base, payers: same }, existing)?.id).toBe("e1");
    expect(findDuplicate({ ...base, description: "  BOREWELL   Expense ", payers: same }, existing)?.id).toBe("e1");
    expect(findDuplicate({ ...base, date: "2026-05-18", payers: same }, existing)?.id).toBe("e1");
    expect(findDuplicate({ ...base, date: "2026-05-16", payers: same }, existing)?.id).toBe("e1");
    expect(findDuplicate({ ...base, date: "2026-05-19", payers: same }, existing)).toBeNull();
    expect(findDuplicate({ ...base, amountPaise: 5_999_999, payers: same }, existing)).toBeNull();
    expect(findDuplicate({ ...base, description: "Borewell expenses", payers: same }, existing)).toBeNull();
  });

  it("ignores payer order", () => {
    const two = [{ ...existing[0], payers: [{ user_id: "a", paidPaise: 1 }, { user_id: "b", paidPaise: 5_999_999 }] }];
    expect(findDuplicate({ ...base, payers: [{ user_id: "b", paidPaise: 5_999_999 }, { user_id: "a", paidPaise: 1 }] }, two)?.id).toBe("e1");
  });

  it("normalizes descriptions", () => {
    expect(normalizeDescription("  Diesel   for  tractor ")).toBe("diesel for tractor");
  });
});
