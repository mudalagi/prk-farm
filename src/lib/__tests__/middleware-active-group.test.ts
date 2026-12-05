// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    rpc: async () => ({ data: null }),
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

describe("middleware records the active group", () => {
  it("on a group's page, before it renders", async () => {
    const { NextRequest } = await import("next/server");
    const { updateSession } = await import("../supabase/middleware");
    const res = await updateSession(new NextRequest("https://farm.example/groups/g1"));
    expect(res.cookies.get("active_group_id")?.value).toBe("g1");
  });

  it("not on workflow screens, /groups/new or the group list", async () => {
    const { NextRequest } = await import("next/server");
    const { updateSession } = await import("../supabase/middleware");
    for (const p of ["/groups/g1/settle", "/groups/g1/expenses/new", "/groups/new", "/groups", "/groups/activate"]) {
      const res = await updateSession(new NextRequest(`https://farm.example${p}`));
      expect(res.cookies.get("active_group_id"), p).toBeUndefined();
    }
  });
});
