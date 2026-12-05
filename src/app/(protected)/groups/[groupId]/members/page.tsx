import { createClient } from "@/lib/supabase/server";
import { canManageTenant } from "@/lib/platform";
import { notFound, redirect } from "next/navigation";
import { MembersForm } from "./members-form";
import { WorkflowHeader } from "@/components/workflow-header";
import { requireWorkflowGroup } from "@/lib/group-context-server";

export default async function GroupMembersPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  const { tenantId } = await requireWorkflowGroup(groupId, `/groups/${groupId}/members`);

  const isAdmin = await canManageTenant(tenantId);
  if (!isAdmin) redirect(`/groups/${groupId}`);

  const supabase = await createClient();

  const [groupRes, membersRes] = await Promise.all([
    supabase
      .from("groups")
      .select("id, name")
      .eq("id", groupId)
      .eq("tenant_id", tenantId)
      .single(),
    supabase
      .from("group_members")
      .select("user_id, ownership_pct, profiles(id, display_name, email)")
      .eq("group_id", groupId),
  ]);

  if (!groupRes.data) notFound();
  const group = groupRes.data;

  type MemberRaw = {
    user_id: string;
    ownership_pct: number;
    profiles: { id: string; display_name: string; email: string } | null;
  };

  const initialMembers = ((membersRes.data ?? []) as unknown as MemberRaw[])
    .filter((m) => m.profiles)
    .map((m) => ({
      userId: m.user_id,
      email: m.profiles!.email,
      displayName: m.profiles!.display_name,
      ownershipPct: Number(m.ownership_pct),
    }));

  return (
    <main className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 py-8 sm:py-10">
      <WorkflowHeader
        groupId={groupId}
        groupName={group.name}
        title="Members & Ownership"
        preposition="in"
        description="Add or remove members and set ownership percentages."
      />

      <MembersForm groupId={groupId} initialMembers={initialMembers} />
    </main>
  );
}
