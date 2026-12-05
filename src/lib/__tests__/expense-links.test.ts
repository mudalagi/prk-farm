import { describe, expect, it } from "vitest";
import { expenseAnchorId, expenseHref } from "../expense-links";

describe("expense links", () => {
  it("point at the row on the group page", () => {
    expect(expenseHref("g1", "e9")).toBe("/groups/g1#expense-e9");
    expect(expenseAnchorId("e9")).toBe("expense-e9");
  });
});
