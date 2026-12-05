import { describe, expect, it } from "vitest";
import { groupIdFromPath, isWorkflowPath, safeGroupNext, switchGroupUrl, workflowGroupId } from "../workflow";

describe("workflowGroupId", () => {
  it("recognises every group workflow screen", () => {
    expect(workflowGroupId("/groups/g1/expenses/new")).toBe("g1");
    expect(workflowGroupId("/groups/g1/expenses/e9/edit")).toBe("g1");
    expect(workflowGroupId("/groups/g1/settle")).toBe("g1");
    expect(workflowGroupId("/groups/g1/edit")).toBe("g1");
    expect(workflowGroupId("/groups/g1/members/")).toBe("g1");
  });

  it("doesn't treat the group page, lists or other pages as workflows", () => {
    for (const p of ["/groups/g1", "/groups", "/groups/new", "/", "/balances", "/timeline", "/reports"]) {
      expect(isWorkflowPath(p), p).toBe(false);
    }
  });

  it("groupIdFromPath covers the group page too", () => {
    expect(groupIdFromPath("/groups/g1")).toBe("g1");
    expect(groupIdFromPath("/groups/g1/settle")).toBe("g1");
    expect(groupIdFromPath("/groups/new")).toBeNull();
    expect(groupIdFromPath("/groups")).toBeNull();
  });
});

describe("safeGroupNext", () => {
  it("allows only paths inside the same group", () => {
    expect(safeGroupNext("g1", "/groups/g1/expenses/new")).toBe("/groups/g1/expenses/new");
    expect(safeGroupNext("g1", "/groups/g1/settle?x=1")).toBe("/groups/g1/settle?x=1");
  });

  it("falls back to the group page for anything else (no open redirect)", () => {
    for (const bad of ["/groups/g2/settle", "https://evil.example/", "//evil.example/x", "/balances", "", null, undefined]) {
      expect(safeGroupNext("g1", bad as string), String(bad)).toBe("/groups/g1");
    }
  });

  it("builds the picker URL for a deep link", () => {
    expect(switchGroupUrl("g2", "/groups/g2/expenses/new")).toBe(
      "/groups?switch=g2&next=%2Fgroups%2Fg2%2Fexpenses%2Fnew",
    );
  });
});

describe("logExpenseHref", () => {
  it("opens the active group's form, or the picker when there is none", async () => {
    const { logExpenseHref } = await import("../workflow");
    expect(logExpenseHref("g1")).toBe("/groups/g1/expenses/new");
    expect(logExpenseHref(null)).toBe("/groups");
    expect(logExpenseHref(undefined)).toBe("/groups");
  });
});
