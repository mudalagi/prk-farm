import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/groups/g1/expenses/e1/edit", useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/actions/expense", () => ({ addExpense: vi.fn(), editExpense: vi.fn(), deleteExpenseAction: vi.fn() }));
vi.mock("@/components/tag-picker", () => ({ TagPicker: () => <div className="section-label">Tags</div> }));

import { ExpenseEditor } from "../expense-editor";
import { EditExpenseForm } from "@/app/(protected)/groups/[groupId]/expenses/[expenseId]/edit/edit-expense-form";

afterEach(cleanup);

const members = [
  { userId: "u1", displayName: "Pavan", ownershipPct: 50 },
  { userId: "u2", displayName: "Kiran", ownershipPct: 50 },
];
const initial = {
  expenseId: "e1",
  description: "Diesel",
  amount: 100,
  date: "2026-11-16",
  payers: [{ userId: "u1", amount: 100 }],
  splitMethod: "equal" as const,
  customSplits: [],
  tagIds: [],
};

const labels = (c: HTMLElement) => Array.from(c.querySelectorAll(".section-label")).map((l) => l.textContent?.trim());

describe("Edit Expense matches Add Expense", () => {
  it("has the same fields and label style", () => {
    const add = render(
      <ExpenseEditor mode="add" groupId="g1" tenantId="t" members={members} currentUserId="u1" availableTags={[]} today="2026-12-05" />,
    );
    const addLabels = labels(add.container);
    add.unmount();
    const edit = render(
      <EditExpenseForm initial={initial} groupId="g1" members={members} currentUserId="u1" tenantId="t" availableTags={[]} />,
    );
    expect(labels(edit.container)).toEqual(addLabels);
    expect(addLabels).toEqual(expect.arrayContaining(["Description", "Amount (INR)", "Date", "Paid by", "Tags", "Split method"]));
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual([
      expect.stringContaining("By ownership %"),
      expect.stringContaining("Split equally"),
      expect.stringContaining("Custom amounts"),
    ]);
  });

  it("asks before deleting and says it can't be undone", () => {
    render(<EditExpenseForm initial={initial} groupId="g1" members={members} currentUserId="u1" tenantId="t" availableTags={[]} />);
    expect(screen.queryByText("Delete permanently")).toBeNull();
    fireEvent.click(screen.getByText("Delete Expense"));
    expect(screen.getByRole("alertdialog").textContent).toMatch(/can.t be undone/);
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
