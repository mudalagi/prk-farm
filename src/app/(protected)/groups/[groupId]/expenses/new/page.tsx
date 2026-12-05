import { requireUserAndTenant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";
import { ExpenseEditor } from "@/components/expense-editor";
import { getViewerTimeZone } from "@/lib/timezone-server";
import { ymdInTimeZone } from "@/lib/timezone";
import type { Tag } from "@/lib/types";

export default async function NewExpensePage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  const { user, tenantId } = await requireUserAndTenant();

  const supabase = await createClient();

  const [groupRes, membersRes, tagsRes] = await Promise.all([
    supabase.from("groups").select("id, name").eq("id", groupId).single(),
    supabase
      .from("group_members")
      .select("user_id, ownership_pct, profiles(display_name)")
      .eq("group_id", groupId),
    supabase
      .from("tags")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("name"),
  ]);

  if (!groupRes.data) notFound();
  const group = groupRes.data;

  const memberOptions = (membersRes.data ?? []).map((m) => ({
    userId: m.user_id,
    displayName:
      (m.profiles as unknown as { display_name: string })?.display_name ??
      "Unknown",
    ownershipPct: Number(m.ownership_pct),
  }));
  const today = ymdInTimeZone(await getViewerTimeZone());

  const tags = (tagsRes.data ?? []) as Tag[];

  return (
    <ViewTransition
      enter={{ "nav-forward": "slide-from-right", "nav-back": "slide-from-left", default: "none" }}
      exit={{ "nav-forward": "slide-to-left", "nav-back": "slide-to-right", default: "none" }}
      default="none"
    >
    <main className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 py-8 sm:py-10">
      <h1 className="font-display text-2xl font-bold text-ink">Add Expense</h1>
      <p className="mt-1 text-sm text-ink-muted">to {group.name}</p>
      <ExpenseEditor
        mode="add"
        groupId={groupId}
        members={memberOptions}
        currentUserId={user.id}
        tenantId={tenantId}
        availableTags={tags}
        today={today}
      />
    </main>
    </ViewTransition>
  );
}
