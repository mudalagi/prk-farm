import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/groups/g1/expenses/new", useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/actions/expense", () => ({ addExpense: vi.fn(), editExpense: vi.fn() }));
vi.mock("@/actions/tags", () => ({ createTagAction: vi.fn(), updateTagAction: vi.fn() }));

import { ExpenseEditor } from "../expense-editor";

afterEach(cleanup);

function renderEditor() {
  return render(
    <ExpenseEditor
      mode="add"
      groupId="g1"
      tenantId="t"
      members={[{ userId: "u1", displayName: "Pavan", ownershipPct: 100 }]}
      currentUserId="u1"
      availableTags={[]}
      today="2026-12-05"
    />,
  );
}

describe("split method radio group", () => {
  it("is a labelled radio group exposing the selected option", () => {
    renderEditor();
    const group = screen.getByRole("radiogroup", { name: "Split method" });
    const radios = Array.from(group.querySelectorAll('[role="radio"]'));
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    // One Tab stop: the checked option.
    expect(radios.map((r) => r.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
  });

  it("arrow keys move the selection", () => {
    renderEditor();
    fireEvent.keyDown(screen.getByRole("radio", { name: /By ownership/ }), { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: /Split equally/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.keyDown(screen.getByRole("radio", { name: /Split equally/ }), { key: "ArrowLeft" });
    expect(screen.getByRole("radio", { name: /By ownership/ }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("tags field", () => {
  it("is a labelled group with a keyboard-reachable Add tags button", () => {
    renderEditor();
    expect(screen.getByRole("group", { name: "Tags" })).toBeTruthy();
    const add = screen.getByRole("button", { name: "Add tags" });
    expect(add.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(add);
    expect(add.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Search or create a tag" })).toBeTruthy();
  });
});
