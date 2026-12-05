import { WorkflowHeader } from "@/components/workflow-header";
import { ActivityForm } from "@/components/activity-form";
import { requireWorkflowGroup } from "@/lib/group-context-server";
import { activityExpenseOptions } from "@/lib/activity-expenses-server";
import { getViewerTimeZone } from "@/lib/timezone-server";
import { ymdInTimeZone } from "@/lib/timezone";

export default async function NewActivityPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { group } = await requireWorkflowGroup(groupId, `/groups/${groupId}/activities/new`);
  const [expenses, tz] = await Promise.all([activityExpenseOptions(groupId), getViewerTimeZone()]);

  return (
    <main className="mx-auto w-full max-w-[480px] px-5 sm:px-8 py-8 sm:py-10">
      <WorkflowHeader
        groupId={groupId}
        groupName={group.name}
        title="Log activity"
        preposition="for"
        description="Work done on the farm. It goes on the Timeline for everyone in the group."
      />
      <ActivityForm groupId={groupId} today={ymdInTimeZone(tz)} expenses={expenses} />
    </main>
  );
}
