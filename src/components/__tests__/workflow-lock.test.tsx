import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

// Item 9: no way to change group from a workflow screen.

let pathname = "/groups/g1/expenses/new";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/actions/expense", () => ({ addExpense: vi.fn(), editExpense: vi.fn() }));
vi.mock("@/components/tag-picker", () => ({ TagPicker: () => null }));
vi.mock("@/components/ui/theme-toggle", () => ({ ThemeToggle: () => null }));

import { Sidebar } from "../ui/sidebar";
import { TabBar } from "../ui/tab-bar";
import { MobileTopBar } from "../ui/mobile-top-bar";
import { WorkflowHeader } from "../workflow-header";
import { ExpenseEditor } from "../expense-editor";

const sidebarProps = {
  tenantName: "PRK",
  tenantMemberCount: 3,
  userName: "Pavan",
  userId: "u1",
  userRoleLabel: "Member",
  totalYouOwe: 0,
  totalOwedToYou: 0,
  isTenantAdmin: false,
  hasMultipleTenants: true,
  groups: [
    { id: "g1", name: "South Plot", memberCount: 2 },
    { id: "g7", name: "Orchard", memberCount: 3 },
  ],
};

const hrefs = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("a[href]")).map((a) => a.getAttribute("href"));

afterEach(cleanup);

describe("navigation on a workflow screen", () => {
  beforeEach(() => {
    pathname = "/groups/g1/expenses/new";
  });

  it("sidebar: no Groups link, no Log expense, no tenant switcher", () => {
    const { container } = render(<Sidebar {...sidebarProps} />);
    const links = hrefs(container);
    expect(links).not.toContain("/groups");
    expect(links).not.toContain("/tenants");
    expect(screen.queryByText("Log expense")).toBeNull();
    expect(screen.getByText("All groups").closest("[aria-disabled='true']")).not.toBeNull();
    // The group panel stays (you can see where you are) but can't switch.
    expect(screen.getByRole("region", { name: "Current group: South Plot" })).toBeTruthy();
    expect(screen.getByText("Switch").closest("[aria-disabled='true']")).not.toBeNull();
    // Overview / Balances / Timeline / Reports stay available.
    for (const keep of ["/", "/balances", "/timeline", "/reports"]) expect(links).toContain(keep);
  });

  it("bottom tab bar: Groups disabled", () => {
    const { container } = render(<TabBar />);
    expect(hrefs(container)).not.toContain("/groups");
    expect(screen.getByText("Groups").closest("[aria-disabled='true']")).not.toBeNull();
  });

  it("mobile top bar: tenant switcher disabled", () => {
    const { container } = render(<MobileTopBar tenantName="PRK" />);
    expect(hrefs(container)).not.toContain("/tenants");
  });

  it("everything is back to normal off a workflow screen", () => {
    pathname = "/groups/g1";
    const { container } = render(<Sidebar {...sidebarProps} />);
    expect(hrefs(container)).toEqual(expect.arrayContaining(["/groups", "/tenants", "/groups/g1/expenses/new", "/groups/g1/settle"]));
    expect(screen.getByText("Log expense")).toBeTruthy();
  });

  it("the workflow header names the group and only links back to it", () => {
    const { container } = render(<WorkflowHeader groupId="g1" groupName="Farm Expense" title="Edit Expense" />);
    expect(screen.getByRole("heading", { level: 1, name: "Edit Expense" })).toBeTruthy();
    expect(container.textContent).toContain("Farm Expense");
    expect(hrefs(container)).toEqual(["/groups/g1"]);
  });

  it("the expense form offers no group selector and no links to groups", () => {
    const { container } = render(
      <ExpenseEditor
        mode="add"
        groupId="g1"
        tenantId="t1"
        members={[
          { userId: "u1", displayName: "Pavan", ownershipPct: 50 },
          { userId: "u2", displayName: "Kiran", ownershipPct: 50 },
        ]}
        currentUserId="u1"
        availableTags={[]}
        today="2026-12-05"
      />,
    );
    expect(hrefs(container)).toEqual([]);
    expect(container.querySelector('[name="groupId"]')?.getAttribute("type")).toBe("hidden");
    // The only <select>s are payer pickers listing group members.
    const options = Array.from(container.querySelectorAll("select option")).map((o) => o.textContent);
    expect(options.every((o) => o === "Pavan" || o === "Kiran")).toBe(true);
  });

  it("sidebar Log expense opens the active group's form, or the picker", () => {
    pathname = "/";
    document.cookie = "active_group_id=g7; path=/";
    const { container, unmount } = render(<Sidebar {...sidebarProps} />);
    expect(hrefs(container)).toContain("/groups/g7/expenses/new");
    expect(screen.getByRole("region", { name: "Current group: Orchard" })).toBeTruthy();
    unmount();
    document.cookie = "active_group_id=; path=/; max-age=0";
    const again = render(<Sidebar {...sidebarProps} />);
    expect(screen.getByText("No group selected.")).toBeTruthy();
    expect(screen.getByText("Choose a group").closest("a")?.getAttribute("href")).toBe("/groups");
    again.unmount();
  });

  it("mobile bottom nav has Log expense, following the same rules", () => {
    pathname = "/balances";
    document.cookie = "active_group_id=g7; path=/";
    const a = render(<TabBar />);
    expect(screen.getByRole("link", { name: "Log expense" }).getAttribute("href")).toBe("/groups/g7/expenses/new");
    a.unmount();
    pathname = "/groups/g7/settle";
    const b = render(<TabBar />);
    expect(screen.queryByRole("link", { name: "Log expense" })).toBeNull();
    expect(screen.getByLabelText("Log expense").getAttribute("aria-disabled")).toBe("true");
    b.unmount();
    document.cookie = "active_group_id=; path=/; max-age=0";
  });

  it("mobile top bar names the current group", () => {
    pathname = "/groups/g1";
    render(<MobileTopBar tenantName="PRK" groups={sidebarProps.groups} />);
    expect(screen.getByRole("link", { name: "Current group: South Plot" }).getAttribute("href")).toBe("/groups/g1");
  });
});
