import { describe, expect, it } from "vitest";
import { myOwedAndOwe } from "../balance-summary";

// One group, three people. Pairwise ("actual"): Raghav owes Pavan 5,125;
// Kiran owes Raghav 20,810. Simplified, Raghav is a net creditor of 15,685,
// so he owes nobody: Kiran pays Pavan 5,125 and Raghav 15,685 directly.
const rows = [
  { group_id: "g", creditor_id: "pavan", debtor_id: "raghav", net_amount: 5125 },
  { group_id: "g", creditor_id: "raghav", debtor_id: "kiran", net_amount: 20810 },
];

describe("myOwedAndOwe", () => {
  it("actual basis sums the raw pairwise rows", () => {
    expect(myOwedAndOwe(rows, "raghav", "actual")).toEqual({ owedPaise: 2_081_000, owePaise: 512_500 });
  });

  it("simplified basis matches the Balances settle-up list", () => {
    expect(myOwedAndOwe(rows, "raghav", "simplified")).toEqual({ owedPaise: 1_568_500, owePaise: 0 });
    expect(myOwedAndOwe(rows, "kiran")).toEqual({ owedPaise: 0, owePaise: 2_081_000 });
  });

  it("net is the same on both bases", () => {
    for (const who of ["raghav", "kiran", "pavan"]) {
      const a = myOwedAndOwe(rows, who, "actual");
      const s = myOwedAndOwe(rows, who, "simplified");
      expect(a.owedPaise - a.owePaise).toBe(s.owedPaise - s.owePaise);
    }
  });

  it("simplifies within each group, not across groups", () => {
    const two = [
      { group_id: "g1", creditor_id: "me", debtor_id: "x", net_amount: 100 },
      { group_id: "g2", creditor_id: "x", debtor_id: "me", net_amount: 40 },
    ];
    expect(myOwedAndOwe(two, "me")).toEqual({ owedPaise: 10_000, owePaise: 4_000 });
  });
});
