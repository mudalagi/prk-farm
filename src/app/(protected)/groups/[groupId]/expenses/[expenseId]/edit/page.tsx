import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";
import { EditExpenseForm } from "./edit-expense-form";
import { WorkflowHeader } from "@/components/workflow-header";
import { requireWorkflowGroup } from "@/lib/group-context-server";
import type { Tag } from "@/lib/types";
import type { ExpenseEditorInitial } from "@/components/expense-editor";
import { payersOf } from "@/lib/payers";
import { fromPaise } from "@/lib/money";
import { inferSplitMethod } from "@/lib/splits";
import { displayDescription, settlementNames } from "@/lib/settlement-label";

export default async function EditExpensePage({
  params,
}: {
  params: Promise<{ groupId: string; expenseId: string }>;
}) {
  const { groupId, expenseId } = await params;
  const { user, tenantId, group } = await requireWorkflowGroup(
    groupId,
    `/groups/${groupId}/expenses/${expenseId}/edit`,
  );

  const supabase = await createClient();

  const [expenseRes, membersRes, tagsRes, expenseTagsRes, splitsRes] = await Promise.all([
    supabase
      .from("expenses")
      .select("id, group_id, description, amount, date, paid_by, is_settlement, expense_payers(user_id, amount)")
      .eq("id", expenseId)
      .eq("group_id", groupId)
      .single(),
    supabase
      .from("group_members")
      .select("user_id, ownership_pct, profiles(display_name)")
      .eq("group_id", groupId),
    supabase.from("tags").select("*").eq("tenant_id", tenantId).order("name"),
    supabase
      .from("expense_tags")
      .select("tag_id")
      .eq("expense_id", expenseId),
    supabase.from("expense_splits").select("user_id, share_pct, share_amount").eq("expense_id", expenseId),
  ]);

  if (!expenseRes.data) notFound();
  const expense = expenseRes.data;

  const memberOptions = (membersRes.data ?? []).map((m) => ({
    userId: m.user_id,
    displayName:
      (m.profiles as unknown as { display_name: string })?.display_name ??
      "Unknown",
    ownershipPct: Number(m.ownership_pct),
  }));
  const storedSplits = (splitsRes.data ?? []) as { user_id: string; share_pct: number; share_amount: number }[];
  const payers = payersOf(expense as unknown as Parameters<typeof payersOf>[0]);
  // Settlements store member ids in the description; show names.
  const names = await settlementNames(
    supabase,
    [expense],
    new Map(memberOptions.map((m) => [m.userId, m.displayName])),
  );
  const shownDescription = displayDescription(expense, (id) => names.get(id));
  const initial: ExpenseEditorInitial = {
    expenseId: expense.id,
    description: shownDescription,
    descriptionIsDerived: shownDescription !== expense.description,
    amount: Number(expense.amount),
    date: expense.date,
    payers: payers.map((p) => ({ userId: p.user_id, amount: fromPaise(p.paidPaise) })),
    splitMethod: inferSplitMethod(
      storedSplits,
      memberOptions.map((m) => ({ user_id: m.userId, ownership_pct: m.ownershipPct })),
    ),
    customSplits: storedSplits.map((sp) => ({ userId: sp.user_id, amount: Number(sp.share_amount) })),
    tagIds: [],
  };

  const tags = (tagsRes.data ?? []) as Tag[];
  // Tags already used in this group, suggested first in the picker.
  const { data: groupTagRows } = await supabase
    .from("expense_tags")
    .select("tag_id, expenses!inner(group_id)")
    .eq("expenses.group_id", groupId);
  const groupTagIds = [...new Set((groupTagRows ?? []).map((r) => r.tag_id as string))];
  const selectedTagIds = (expenseTagsRes.data ?? []).map((r) => r.tag_id);

  return (
    <ViewTransition
      enter={{ "nav-forward": "slide-from-right", "nav-back": "slide-from-left", default: "none" }}
      exit={{ "nav-forward": "slide-to-left", "nav-back": "slide-to-right", default: "none" }}
      default="none"
    >
    <main className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 py-8 sm:py-10">
      <WorkflowHeader groupId={groupId} groupName={group.name} title="Edit Expense" preposition="in" />
      <EditExpenseForm
        initial={{ ...initial, tagIds: selectedTagIds }}
        groupId={groupId}
        members={memberOptions}
        currentUserId={user.id}
        tenantId={tenantId}
        availableTags={tags}
        groupTagIds={groupTagIds}
      />
    </main>
    </ViewTransition>
  );
}
