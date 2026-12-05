import { beforeEach, describe, expect, it, vi } from "vitest";

// Regression tests for the authorization guards added alongside migration 012.

const getCurrentUserMock = vi.fn();
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => getCurrentUserMock() }));

const getActiveTenantIdMock = vi.fn();
vi.mock("@/lib/tenant", () => ({
  getActiveTenantId: () => getActiveTenantIdMock(),
  setActiveTenantId: vi.fn(),
}));

const canManageTenantMock = vi.fn();
vi.mock("@/lib/platform", () => ({ canManageTenant: () => canManageTenantMock() }));

vi.mock("@/lib/audit", () => ({ logAction: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => { throw new Error(`NEXT_REDIRECT:${path}`); }),
}));

// User client: only rpc() matters for these tests.
const rpcMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ rpc: rpcMock, from: vi.fn() })),
}));

// Admin client: records every call so tests can assert nothing was written.
const adminCreateUser = vi.fn();
const adminRpc = vi.fn();
const adminFrom = vi.fn();
let groupLookup: { data: unknown };
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => ({
    auth: { admin: { createUser: adminCreateUser } },
    rpc: adminRpc,
    from: (table: string) => {
      adminFrom(table);
      const chain: Record<string, unknown> = {};
      chain.select = vi.fn(() => chain);
      chain.eq = vi.fn(() => chain);
      chain.maybeSingle = vi.fn(async () => (table === "groups" ? groupLookup : { data: null }));
      return chain;
    },
  })),
}));

import { setupAdmin } from "../setup";
import { importExpenses, type ImportPayload } from "../import";
import { setOwnership } from "../group";

function fd(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUserMock.mockResolvedValue({ id: "user-1" });
  getActiveTenantIdMock.mockResolvedValue("tenant-1");
  canManageTenantMock.mockResolvedValue(true);
  groupLookup = { data: { id: "grp-1" } };
});

describe("setupAdmin", () => {
  const SETUP = { name: "A", email: "a@example.com", password: "secret123", farmName: "Farm" };

  it("refuses once a user exists", async () => {
    rpcMock.mockResolvedValue({ data: true, error: null });
    expect(await setupAdmin(undefined, fd(SETUP))).toEqual({ error: "Setup has already been completed" });
    expect(adminCreateUser).not.toHaveBeenCalled();
  });

  it("fails closed when the probe errors", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect(await setupAdmin(undefined, fd(SETUP))).toEqual({ error: "Setup has already been completed" });
    expect(adminCreateUser).not.toHaveBeenCalled();
  });

  it("uses has_any_user rather than an RLS-filtered count", async () => {
    rpcMock.mockResolvedValue({ data: true, error: null });
    await setupAdmin(undefined, fd(SETUP));
    expect(rpcMock).toHaveBeenCalledWith("has_any_user");
  });
});

describe("importExpenses", () => {
  const payload: ImportPayload = {
    version: 1,
    group: { id: "g", name: "G" },
    tenant_id: "tenant-1",
    tags: [],
    expenses: [],
  };

  it("rejects non-admin members", async () => {
    canManageTenantMock.mockResolvedValue(false);
    expect(await importExpenses("grp-1", payload)).toEqual({
      error: "Only a tenant admin can import expenses.",
    });
    expect(adminFrom).not.toHaveBeenCalled();
  });
});

describe("setOwnership", () => {
  const allocations = JSON.stringify([{ userId: "user-1", pct: 100 }]);

  it("rejects a group outside the active tenant", async () => {
    groupLookup = { data: null };
    const result = await setOwnership(undefined, fd({ groupId: "other-tenant-grp", allocations }));
    expect(result).toEqual({ error: "Group not found or does not belong to this tenant." });
    expect(adminRpc).not.toHaveBeenCalled();
  });

  it("rejects non-admins before touching the database", async () => {
    canManageTenantMock.mockResolvedValue(false);
    const result = await setOwnership(undefined, fd({ groupId: "grp-1", allocations }));
    expect(result).toEqual({ error: "Only a tenant admin can change ownership." });
    expect(adminFrom).not.toHaveBeenCalled();
  });

  it("rejects duplicate members", async () => {
    const dup = JSON.stringify([{ userId: "user-1", pct: 50 }, { userId: "user-1", pct: 50 }]);
    const result = await setOwnership(undefined, fd({ groupId: "grp-1", allocations: dup }));
    expect(result).toEqual({ error: "A member appears more than once" });
    expect(adminRpc).not.toHaveBeenCalled();
  });
});
