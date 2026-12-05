// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

// Item 19: each page's title is an h1. Pages either render <h1> themselves
// or use WorkflowHeader (which renders the h1 for group workflow screens).
const APP = path.resolve(__dirname, "..");
const pages: [string, string[]][] = [
  ["Overview", ["(protected)/page.tsx"]],
  ["Balances", ["(protected)/balances/page.tsx", "(protected)/balances/balances-view.tsx"]],
  ["Timeline", ["(protected)/timeline/page.tsx"]],
  ["Reports", ["(protected)/reports/page.tsx"]],
  ["Group", ["(protected)/groups/[groupId]/page.tsx"]],
  ["Groups", ["(protected)/groups/page.tsx"]],
  ["Add Expense", ["(protected)/groups/[groupId]/expenses/new/page.tsx"]],
  ["Edit Expense", ["(protected)/groups/[groupId]/expenses/[expenseId]/edit/page.tsx"]],
  ["Record Settlement", ["(protected)/groups/[groupId]/settle/page.tsx"]],
  ["Members", ["(protected)/groups/[groupId]/members/page.tsx"]],
  ["Group settings", ["(protected)/groups/[groupId]/edit/page.tsx"]],
  ["Admin", ["(protected)/admin/page.tsx", "(protected)/admin/admin-shell.tsx"]],
  ["Profile", ["(protected)/profile/page.tsx"]],
];

describe("page headings", () => {
  it.each(pages)("%s has an h1", (_, files) => {
    const src = files.map((f) => readFileSync(path.join(APP, f), "utf8")).join("\n");
    const h1s = (src.match(/<h1\b/g) ?? []).length + (src.match(/<WorkflowHeader\b/g) ?? []).length;
    expect(h1s).toBe(1);
  });

  it("WorkflowHeader renders the h1", () => {
    const src = readFileSync(path.join(APP, "../components/workflow-header.tsx"), "utf8");
    expect(src).toMatch(/<h1\b/);
  });
});
