"use client";

import { deleteExpenseAction } from "@/actions/expense";
import { ExpenseEditor, type EditorMember, type ExpenseEditorInitial } from "@/components/expense-editor";
import type { Tag } from "@/lib/types";

type Props = {
  initial: ExpenseEditorInitial;
  groupId: string;
  members: EditorMember[];
  currentUserId: string;
  tenantId: string;
  availableTags: Tag[];
};

// Same fields as Add Expense (shared ExpenseEditor), plus Delete.
export function EditExpenseForm({ initial, groupId, members, currentUserId, tenantId, availableTags }: Props) {
  return (
    <div className="space-y-6">
      <ExpenseEditor
        mode="edit"
        groupId={groupId}
        tenantId={tenantId}
        members={members}
        currentUserId={currentUserId}
        availableTags={availableTags}
        initial={initial}
        today={initial.date}
      />

      <form action={deleteExpenseAction}>
        <input type="hidden" name="expenseId" value={initial.expenseId} />
        <input type="hidden" name="groupId" value={groupId} />
        <button type="submit" className="btn btn-danger w-full">
          Delete Expense
        </button>
      </form>
    </div>
  );
}
