import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { WorkflowHeader } from "@/components/workflow-header";
import { ActivityForm, type ActivityInitial } from "@/components/activity-form";
import { requireWorkflowGroup } from "@/lib/group-context-server";
import { activityExpenseOptions } from "@/lib/activity-expenses-server";
import { canManageTenant } from "@/lib/platform";
import { categoryInfo, isActivityCategory } from "@/lib/activities";
import { formatUpdatedAt } from "@/lib/format";
import { getViewerTimeZone } from "@/lib/timezone-server";
import { ymdInTimeZone } from "@/lib/timezone";

export default async function EditActivityPage({
  params,
}: {
  params: Promise<{ groupId: string; activityId: string }>;
}) {
  const { groupId, activityId } = await params;
  const { user, tenantId, group } = await requireWorkflowGroup(
    groupId,
    `/groups/${groupId}/activities/${activityId}/edit`,
  );

  const supabase = await createClient();
  const [{ data: row }, expenses, isAdmin, tz] = await Promise.all([
    supabase
      .from("farm_activities")
      .select(
        "id, category, title, date, notes, quantity, unit, follow_up_on, expense_id, created_by, created_at, profiles!farm_activities_created_by_fkey(display_name)",
      )
      .eq("id", activityId)
      .eq("group_id", groupId)
      .maybeSingle(),
    activityExpenseOptions(groupId),
    canManageTenant(tenantId),
    getViewerTimeZone(),
  ]);
  if (!row) notFound();

  const initial: ActivityInitial = {
    id: row.id,
    category: isActivityCategory(row.category) ? row.category : "other",
    title: row.title,
    date: row.date,
    notes: row.notes,
    quantity: row.quantity === null ? null : Number(row.quantity),
    unit: row.unit,
    follow_up_on: row.follow_up_on,
    expense_id: row.expense_id,
  };
  const canEdit = row.created_by === user.id || isAdmin;
  const by = (row.profiles as unknown as { display_name: string } | null)?.display_name ?? "a former member";

  return (
    <main className="mx-auto w-full max-w-[480px] px-5 sm:px-8 py-8 sm:py-10">
      <WorkflowHeader
        groupId={groupId}
        groupName={group.name}
        title={canEdit ? "Edit activity" : categoryInfo(initial.category).label}
        preposition="in"
        description={`Logged by ${by}, ${formatUpdatedAt(row.created_at, tz)}`}
      />
      <ActivityForm
        groupId={groupId}
        today={ymdInTimeZone(tz)}
        expenses={expenses}
        initial={initial}
        canEdit={canEdit}
      />
    </main>
  );
}
