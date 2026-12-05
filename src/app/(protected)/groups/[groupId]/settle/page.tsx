import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { SettleForm } from "./settle-form";
import { WorkflowHeader } from "@/components/workflow-header";
import { getViewerTimeZone } from "@/lib/timezone-server";
import { ymdInTimeZone } from "@/lib/timezone";
import { requireWorkflowGroup } from "@/lib/group-context-server";
import { simplifyTransfers, type BalanceRow } from "@/lib/simplify-transfers";

export default async function SettlePage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  const { user, tenantId } = await requireWorkflowGroup(groupId, `/groups/${groupId}/settle`);

  const supabase = await createClient();

  const [groupRes, membersRes, balancesRes] = await Promise.all([
    supabase
      .from("groups")
      .select("id, name")
      .eq("id", groupId)
      .eq("tenant_id", tenantId)
      .single(),
    supabase
      .from("group_members")
      .select("user_id, profiles(id, display_name)")
      .eq("group_id", groupId),
    supabase
      .from("group_balances")
      .select("creditor_id, debtor_id, net_amount")
      .eq("group_id", groupId),
  ]);

  if (!groupRes.data) notFound();
  const group = groupRes.data;

  type MemberRaw = {
    user_id: string;
    profiles: { id: string; display_name: string } | null;
  };

  const members = ((membersRes.data ?? []) as unknown as MemberRaw[])
    .filter((m) => m.profiles)
    .map((m) => ({ id: m.user_id, name: m.profiles!.display_name }));

  const rawBalances = (balancesRes.data ?? []) as BalanceRow[];

  // Build map: "fromId:toId" → simplified settlement amount
  const balanceMap: Record<string, number> = {};
  for (const t of simplifyTransfers(rawBalances)) {
    balanceMap[`${t.from}:${t.to}`] = t.amount;
  }

  return (
    <main className="mx-auto w-full max-w-[480px] px-5 sm:px-8 py-8 sm:py-10">
      <WorkflowHeader
        groupId={groupId}
        groupName={group.name}
        title="Record Settlement"
        preposition="in"
        description="Record a direct payment between members. This adjusts balances without adding to total farm expenses."
      />

      <SettleForm
        groupId={groupId}
        members={members}
        currentUserId={user.id}
        balanceMap={balanceMap}
        today={ymdInTimeZone(await getViewerTimeZone())}
      />
    </main>
  );
}
