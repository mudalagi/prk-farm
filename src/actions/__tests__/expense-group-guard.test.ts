import { beforeEach, describe, expect, it, vi } from "vitest";

// Server-side group checks (item 9): the hidden groupId is never trusted.

const getCurrentUserMock = vi.fn();
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => getCurrentUserMock() }));
const canManageTenantMock = vi.fn();
vi.mock("@/lib/platform", () => ({ canManageTenant: () => canManageTenantMock() }));
vi.mock("@/lib/audit", () => ({ logAction: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((p: string) => {
    throw new Error(`NEXT_REDIRECT:${p}`);
  }),
}));

// Minimal chainable query builder: every call returns the chain; awaiting it
// (or .single / .maybeSingle) resolves to the table's canned result.
type Result = { data: unknown; error: null };
function table(result: Result) {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "gte", "lte", "order", "insert", "update", "delete"]) chain[m] = vi.fn(() => chain);
  chain.single = vi.fn(async () => result);
  chain.maybeSingle = vi.fn(async () => result);
  chain.then = (resolve: (r: Result) => unknown) => resolve(result);
  return chain;
}

let tables: Record<string, Result>;
const rpc = vi.fn(async () => ({ data: "new-id", error: null }));
const client = {
  from: vi.fn((t: string) => table(tables[t] ?? { data: null, error: null })),
  rpc,
};
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => client) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn(() => client) }));

import { addExpense, deleteExpense, editExpense } from "../expense";

function fd(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

const MEMBERS = [
  { user_id: "me", ownership_pct: 50 },
  { user_id: "kiran", ownership_pct: 50 },
];
const BASE = { description: "Diesel", amount: "100", date: "2026-11-16", splitMethod: "equal" };

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUserMock.mockResolvedValue({ id: "me" });
  canManageTenantMock.mockResolvedValue(false);
  tables = {
    groups: { data: { id: "g1", tenant_id: "t1" }, error: null },
    group_members: { data: MEMBERS, error: null },
    expenses: { data: [], error: null },
    tags: { data: [], error: null },
  };
});

describe("addExpense", () => {
  it("rejects a group the user isn't a member of", async () => {
    tables.group_members = { data: [{ user_id: "kiran", ownership_pct: 100 }], error: null };
    const r = await addExpense(undefined, fd({ ...BASE, groupId: "g2", payers: JSON.stringify([{ userId: "kiran", amount: 100 }]) }));
    expect(r).toEqual({ error: "You are not a member of this group" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects a payer who isn't in the group", async () => {
    const r = await addExpense(undefined, fd({ ...BASE, groupId: "g1", payers: JSON.stringify([{ userId: "stranger", amount: 100 }]) }));
    expect(r).toEqual({ error: "Every payer must be a member of this group" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects custom shares for someone outside the group", async () => {
    const r = await addExpense(
      undefined,
      fd({
        ...BASE,
        groupId: "g1",
        splitMethod: "custom",
        payers: JSON.stringify([{ userId: "me", amount: 100 }]),
        customSplits: JSON.stringify([{ userId: "stranger", amount: 100 }]),
      }),
    );
    expect(r).toEqual({ error: "Every share must belong to a member of this group" });
  });

  it("saves through save_expense when everything belongs to the group", async () => {
    await expect(
      addExpense(undefined, fd({ ...BASE, groupId: "g1", payers: JSON.stringify([{ userId: "me", amount: 100 }]) })),
    ).rejects.toThrow("NEXT_REDIRECT:/groups/g1");
    expect(rpc).toHaveBeenCalledWith("save_expense", expect.objectContaining({ p_group_id: "g1", p_paid_by: "me" }));
  });
});

describe("editExpense / deleteExpense", () => {
  beforeEach(() => {
    tables.expenses = { data: { id: "e1", group_id: "g1", amount: 100, created_by: "me", groups: { tenant_id: "t1" } }, error: null };
  });

  it("editExpense rejects a groupId that isn't the expense's group", async () => {
    const r = await editExpense(undefined, fd({ ...BASE, expenseId: "e1", groupId: "g2", payers: JSON.stringify([{ userId: "me", amount: 100 }]) }));
    expect(r).toEqual({ error: "Expense not found in this group" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("editExpense rejects a missing groupId", async () => {
    const r = await editExpense(undefined, fd({ ...BASE, expenseId: "e1", payers: JSON.stringify([{ userId: "me", amount: 100 }]) }));
    expect(r).toEqual({ error: "Expense not found in this group" });
  });

  it("editExpense rejects a creator who has left the group", async () => {
    tables.group_members = { data: [{ user_id: "kiran", ownership_pct: 100 }], error: null };
    const r = await editExpense(undefined, fd({ ...BASE, expenseId: "e1", groupId: "g1", payers: JSON.stringify([{ userId: "kiran", amount: 100 }]) }));
    expect(r).toEqual({ error: "You are not a member of this group" });
  });

  it("deleteExpense rejects a groupId that isn't the expense's group", async () => {
    expect(await deleteExpense("e1", "g2")).toEqual({ error: "Expense not found in this group" });
  });
});
