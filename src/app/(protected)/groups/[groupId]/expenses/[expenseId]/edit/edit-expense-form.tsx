"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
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
  groupTagIds?: string[];
};

// Same fields as Add Expense (shared ExpenseEditor), plus Delete with a
// confirmation step. Deletes are permanent: there is no soft delete.
export function EditExpenseForm({ initial, groupId, members, currentUserId, tenantId, availableTags, groupTagIds }: Props) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="space-y-6">
      <ExpenseEditor
        mode="edit"
        groupId={groupId}
        tenantId={tenantId}
        members={members}
        currentUserId={currentUserId}
        availableTags={availableTags}
        groupTagIds={groupTagIds}
        initial={initial}
        today={initial.date}
      />

      {!confirming ? (
        <button type="button" className="btn btn-danger w-full" onClick={() => setConfirming(true)}>
          Delete Expense
        </button>
      ) : (
        <form
          action={deleteExpenseAction}
          role="alertdialog"
          aria-labelledby="delete-expense-title"
          aria-describedby="delete-expense-desc"
          className="rounded-xl border border-danger/20 bg-danger-wash px-4 py-4 space-y-3"
        >
          <input type="hidden" name="expenseId" value={initial.expenseId} />
          <input type="hidden" name="groupId" value={groupId} />
          <p id="delete-expense-title" className="text-[14px] font-medium text-ink">
            Delete &ldquo;{initial.description}&rdquo;?
          </p>
          <p id="delete-expense-desc" className="text-[13px] text-ink-muted">
            This permanently removes the expense and its splits from everyone&apos;s balances. It can&apos;t be
            undone.
          </p>
          <div className="flex gap-2">
            <DeleteButton />
            <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)} autoFocus>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function DeleteButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-danger" disabled={pending}>
      {pending ? "Deleting…" : "Delete permanently"}
    </button>
  );
}
