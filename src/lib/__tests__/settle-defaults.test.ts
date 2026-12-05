import { describe, expect, it } from "vitest";
import { defaultSettlement, overpaymentWarning } from "../settle-defaults";

describe("defaultSettlement", () => {
  it("prefills the largest balance involving the current user, in the right direction", () => {
    // Live site: Raghavendra owes Pavan ₹14,858; the form used to default
    // to From=Pavan, To=Raghavendra and suggest swapping.
    const balances = { "raghav:pavan": 14858, "kiran:pavan": 3000, "kiran:arjun": 50000 };
    expect(defaultSettlement(balances, "pavan", ["pavan", "raghav", "kiran", "arjun"])).toEqual({
      fromId: "raghav",
      toId: "pavan",
      amount: 14858,
    });
  });

  it("works when the current user is the one who owes", () => {
    expect(defaultSettlement({ "pavan:kiran": 500, "pavan:raghav": 900 }, "pavan", [])).toEqual({
      fromId: "pavan",
      toId: "raghav",
      amount: 900,
    });
  });

  it("falls back to the largest balance in the group, then to an empty form", () => {
    expect(defaultSettlement({ "kiran:arjun": 50 }, "admin", ["admin", "kiran"])).toEqual({
      fromId: "kiran",
      toId: "arjun",
      amount: 50,
    });
    expect(defaultSettlement({}, "pavan", ["pavan", "kiran"])).toEqual({ fromId: "pavan", toId: "kiran", amount: null });
  });

  it("never proposes From = To", () => {
    expect(defaultSettlement({ "pavan:pavan": 10 }, "pavan", ["pavan", "kiran"]).toId).toBe("kiran");
  });
});

describe("overpaymentWarning", () => {
  it("warns only when the amount is more than what's outstanding", () => {
    expect(overpaymentWarning(1_500_000, 14858, "Raghav", "Pavan")).toMatch(/₹142 more than Raghav owes Pavan/);
    expect(overpaymentWarning(1_485_800, 14858, "Raghav", "Pavan")).toBeNull();
    expect(overpaymentWarning(100, undefined, "A", "B")).toBeNull();
  });
});
