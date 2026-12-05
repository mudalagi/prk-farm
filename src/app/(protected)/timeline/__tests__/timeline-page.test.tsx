import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  ViewTransition: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/auth", () => ({ requireUserAndTenant: async () => ({ user: { id: "u1" }, tenantId: "t1" }) }));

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

function chain(data: unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "order"]) c[m] = () => c;
  c.then = (resolve: (r: unknown) => unknown) => resolve({ data, error: null });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (t: string) => chain(t === "groups" ? [{ id: "g1", name: "Farm" }] : t === "expenses" ? rows : []),
  }),
}));

import TimelinePage from "../page";

afterEach(cleanup);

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
});
