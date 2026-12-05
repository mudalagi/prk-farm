import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  ViewTransition: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/auth", () => ({ requireUserAndTenant: async () => ({ user: { id: "u1" }, tenantId: "t1" }) }));
const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (cookieJar.has(k) ? { value: cookieJar.get(k) } : undefined) }),
}));

// 30 expenses across Dec 2026 back into 2025.
const rows = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 11, 20 - i * 15));
  return {
    id: `e${i}`,
    group_id: "g1",
    description: `Expense ${i}`,
    amount: 100,
    date: d.toISOString().slice(0, 10),
    paid_by: "u1",
    is_settlement: false,
    profiles: { display_name: "Pavan" },
    expense_payers: [],
    groups: { name: "Farm" },
  };
});

// Two farm activities in Dec 2026: a pump set change with a next-due date,
// and a fertiliser dose with quantity and a linked expense.
const activities = [
  {
    id: "a1",
    group_id: "g1",
    category: "pump_set",
    title: "Pump set replaced",
    date: "2026-12-10",
    notes: "5 HP, new starter",
    quantity: null,
    unit: null,
    follow_up_on: "2099-01-01",
    created_at: "2026-12-10T10:00:00Z",
    created_by: "u1",
    profiles: { display_name: "Pavan M" },
    groups: { name: "Farm" },
    expenses: null,
  },
  {
    id: "a2",
    group_id: "g1",
    category: "fertiliser",
    title: "Urea for coconut",
    date: "2026-12-05",
    notes: null,
    quantity: 6,
    unit: "bags",
    follow_up_on: null,
    created_at: "2026-12-05T10:00:00Z",
    created_by: "u1",
    profiles: { display_name: "Pavan M" },
    groups: { name: "Farm" },
    expenses: { amount: 4200 },
  },
];

function chain(data: unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "order"]) c[m] = () => c;
  c.then = (resolve: (r: unknown) => unknown) => resolve({ data, error: null });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (t: string) =>
      chain(t === "groups" ? [{ id: "g1", name: "Farm" }] : t === "expenses" ? rows : t === "farm_activities" ? activities : []),
  }),
}));

import TimelinePage from "../page";

afterEach(() => {
  cleanup();
  cookieJar.clear();
});

describe("Timeline", () => {
  it("renders every card visible, animating only the first few", async () => {
    const { container } = render(await TimelinePage());
    expect(screen.getAllByText(/^Expense \d+$/)).toHaveLength(30);
    expect(container.querySelectorAll("a.rise").length).toBeLessThanOrEqual(8);
    // No long stagger: the largest delay is short.
    const delays = Array.from(container.querySelectorAll<HTMLElement>("a.rise")).map((a) => parseInt(a.style.animationDelay));
    expect(Math.max(...delays)).toBeLessThan(400);
  });

  it("separates years", async () => {
    render(await TimelinePage());
    expect(screen.getByRole("heading", { level: 2, name: "2026" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "2025" })).toBeTruthy();
  });

  it("shows farm activities alongside expenses, without touching the money total", async () => {
    const { container } = render(await TimelinePage());
    const cards = () => Array.from(container.querySelectorAll<HTMLAnchorElement>('a[data-kind="activity"]'));
    expect(cards().map((a) => a.textContent)).toEqual([
      expect.stringContaining("Pump set replaced"),
      expect.stringContaining("Urea for coconut"),
    ]);
    expect(screen.getByText("6 bags")).toBeTruthy();
    expect(screen.getByText("cost · ₹4,200")).toBeTruthy();
    // Activities link to their own page, not the expense list.
    // Activities link to their own page, not the expense list.
    expect(cards()[0].getAttribute("href")).toBe("/groups/g1/activities/a1/edit");
    // 30 × ₹100: the linked ₹4,200 isn't added again.
    expect(screen.getByText("₹3,000")).toBeTruthy();
  });

  it("lists open follow-ups under Coming up", async () => {
    render(await TimelinePage());
    const section = screen.getByRole("region", { name: "Coming up" });
    expect(section.textContent).toContain("Pump set replaced");
    expect(section.textContent).not.toContain("Urea");
  });

  it("filters to activities only", async () => {
    const { container } = render(await TimelinePage({ searchParams: Promise.resolve({ show: "activities" }) }));
    expect(screen.queryAllByText(/^Expense \d+$/)).toHaveLength(0);
    expect(container.querySelectorAll('a[data-kind="activity"]')).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Activities" }).getAttribute("aria-current")).toBe("page");
  });

  it("filters to money only", async () => {
    render(await TimelinePage({ searchParams: Promise.resolve({ show: "money" }) }));
    expect(screen.getAllByText(/^Expense \d+$/)).toHaveLength(30);
    expect(screen.queryByText("Pump set replaced")).toBeNull();
    expect(screen.queryByRole("region", { name: "Coming up" })).toBeNull();
  });

  it("Log activity goes to the active group, or the group picker without one", async () => {
    render(await TimelinePage());
    expect(screen.getByRole("link", { name: "Log activity" }).getAttribute("href")).toBe("/groups");
    cleanup();
    cookieJar.set("active_group_id", "g1");
    render(await TimelinePage());
    expect(screen.getByRole("link", { name: "Log activity" }).getAttribute("href")).toBe("/groups/g1/activities/new");
  });
});
