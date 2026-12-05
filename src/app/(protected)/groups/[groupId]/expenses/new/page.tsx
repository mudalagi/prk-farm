import { createClient } from "@/lib/supabase/server";
import { ViewTransition } from "react";
import { ExpenseEditor } from "@/components/expense-editor";
import { WorkflowHeader } from "@/components/workflow-header";
import { requireWorkflowGroup } from "@/lib/group-context-server";
import { getViewerTimeZone } from "@/lib/timezone-server";
import { ymdInTimeZone } from "@/lib/timezone";
import type { Tag } from "@/lib/types";

export default async function NewExpensePage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  // Membership + active-group checks (deep links to another group's
  // workflow go to the group picker).
  const { user, tenantId, group } = await requireWorkflowGroup(groupId, `/groups/${groupId}/expenses/new`);

  const supabase = await createClient();

  const [membersRes, tagsRes] = await Promise.all([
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


  const memberOptions = (membersRes.data ?? []).map((m) => ({
    userId: m.user_id,
    displayName:
      (m.profiles as unknown as { display_name: string })?.display_name ??
      "Unknown",
    ownershipPct: Number(m.ownership_pct),
  }));
  const today = ymdInTimeZone(await getViewerTimeZone());

  const tags = (tagsRes.data ?? []) as Tag[];
  // Tags already used in this group, suggested first in the picker.
  const { data: groupTagRows } = await supabase
    .from("expense_tags")
    .select("tag_id, expenses!inner(group_id)")
    .eq("expenses.group_id", groupId);
  const groupTagIds = [...new Set((groupTagRows ?? []).map((r) => r.tag_id as string))];

  return (
    <ViewTransition
      enter={{ "nav-forward": "slide-from-right", "nav-back": "slide-from-left", default: "none" }}
      exit={{ "nav-forward": "slide-to-left", "nav-back": "slide-to-right", default: "none" }}
      default="none"
    >
    <main className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 py-8 sm:py-10">
      <WorkflowHeader groupId={groupId} groupName={group.name} title="Add Expense" preposition="to" />
      <ExpenseEditor
        mode="add"
        groupId={groupId}
        members={memberOptions}
        currentUserId={user.id}
        tenantId={tenantId}
        availableTags={tags}
        groupTagIds={groupTagIds}
        today={today}
      />
    </main>
    </ViewTransition>
  );
}
