"use client";

import { startTransition, useActionState, useId, useState } from "react";
import { createActivity, deleteActivity, updateActivity, type ActivityResult } from "@/actions/activity";
import { ACTIVITY_SECTIONS, categoryInfo, type ActivityCategory } from "@/lib/activities";
import { formatCalendarDate, formatInr } from "@/lib/format";

export type ActivityExpenseOption = { id: string; description: string; amount: number; date: string };

export type ActivityInitial = {
  id: string;
  category: ActivityCategory;
  title: string;
  date: string;
  notes: string | null;
  quantity: number | null;
  unit: string | null;
  follow_up_on: string | null;
  expense_id: string | null;
};

type Props = {
  groupId: string;
  /** Today in the viewer's time zone (YYYY-MM-DD). */
  today: string;
  expenses: ActivityExpenseOption[];
  initial?: ActivityInitial;
  /** Edit mode only: false shows the entry read-only. */
  canEdit?: boolean;
};

// Log Activity / Edit Activity. One form for both, like ExpenseEditor.
export function ActivityForm({ groupId, today, expenses, initial, canEdit = true }: Props) {
  const editing = !!initial;
  const [state, formAction, pending] = useActionState<ActivityResult, FormData>(
    editing ? updateActivity : createActivity,
    undefined,
  );
  const [category, setCategory] = useState<ActivityCategory>(initial?.category ?? "planting");
  // Controlled fields, submitted via onSubmit rather than <form action>:
  // React 19 resets a form after its action runs, which wipes the fields
  // when the server returns a validation error (and resets <select>s even
  // when they're controlled).
  const [f, setF] = useState({
    title: initial?.title ?? "",
    date: initial?.date ?? today,
    quantity: initial?.quantity != null ? String(initial.quantity) : "",
    unit: initial?.unit ?? "",
    notes: initial?.notes ?? "",
    follow_up_on: initial?.follow_up_on ?? "",
    expense_id: initial?.expense_id ?? "",
  });
  const bind = (name: keyof typeof f) => ({
    name,
    value: f[name],
    onChange: (e: { target: { value: string } }) => setF((prev) => ({ ...prev, [name]: e.target.value })),
  });
  const info = categoryInfo(category);
  const unitsId = useId();
  const disabled = !canEdit;

  return (
    <div className="mt-6 space-y-6">
      <form
        className="space-y-5"
        data-guard="activity"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => formAction(data));
        }}
      >
        <input type="hidden" name="groupId" value={groupId} />
        {initial && <input type="hidden" name="activityId" value={initial.id} />}

        <div>
          <label htmlFor="category" className="section-label mb-2 block">
            What kind of work
          </label>
          <select
            id="category"
            name="category"
            required
            disabled={disabled}
            value={category}
            onChange={(e) => setCategory(e.target.value as ActivityCategory)}
            className="input-warm"
          >
            {ACTIVITY_SECTIONS.map((s) => (
              <optgroup key={s.label} label={s.label}>
                {s.categories.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="title" className="section-label mb-2 block">
            What was done
          </label>
          <input
            id="title"
            {...bind("title")}
            maxLength={120}
            disabled={disabled}
            placeholder={info.example}
            className="input-warm"
          />
          <p style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 6 }}>
            Optional. Left blank, it&rsquo;s logged as &ldquo;{info.label}&rdquo;.
          </p>
        </div>

        <div>
          <label htmlFor="date" className="section-label mb-2 block">
            Date
          </label>
          <input
            id="date"
            {...bind("date")}
            type="date"
            required
            disabled={disabled}
            className="input-warm"
          />
        </div>

        <fieldset style={{ border: 0, padding: 0, minWidth: 0 }}>
          <legend className="section-label mb-2 block">Quantity (optional)</legend>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <input
              id="quantity"
              {...bind("quantity")}
              type="number"
              min="0.01"
              step="any"
              inputMode="decimal"
              aria-label="Quantity"
              disabled={disabled}
              placeholder="e.g. 200"
              className="input-warm"
            />
            <input
              id="unit"
              {...bind("unit")}
              maxLength={24}
              aria-label="Unit"
              list={unitsId}
              disabled={disabled}
              placeholder={info.units[0] ?? "unit"}
              className="input-warm"
            />
            <datalist id={unitsId}>
              {info.units.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
        </fieldset>

        <div>
          <label htmlFor="notes" className="section-label mb-2 block">
            Notes (optional)
          </label>
          <textarea
            id="notes"
            {...bind("notes")}
            rows={3}
            maxLength={2000}
            disabled={disabled}
            placeholder="Who did it, brand or variety, which rows, anything to remember"
            className="input-warm"
            style={{ height: "auto", paddingTop: 10, paddingBottom: 10 }}
          />
        </div>

        <div>
          <label htmlFor="follow_up_on" className="section-label mb-2 block">
            Next due (optional)
          </label>
          <input
            id="follow_up_on"
            {...bind("follow_up_on")}
            type="date"
            disabled={disabled}
            className="input-warm"
          />
          <p style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 6 }}>
            Next dose, service or bill. It shows under &ldquo;Coming up&rdquo; on the Timeline until someone
            logs the next {info.label.toLowerCase()} entry for this group.
          </p>
        </div>

        <div>
          <label htmlFor="expense_id" className="section-label mb-2 block">
            Linked expense (optional)
          </label>
          <select
            id="expense_id"
            {...bind("expense_id")}
            disabled={disabled}
            className="input-warm"
          >
            <option value="">No linked expense</option>
            {expenses.map((e) => (
              <option key={e.id} value={e.id}>
                {formatCalendarDate(e.date, { day: "numeric", month: "short", year: "numeric" })} · {e.description} ·{" "}
                {formatInr(e.amount)}
              </option>
            ))}
          </select>
          <p style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 6 }}>
            Shows what it cost. Activities never change balances; log the cost as an expense.
          </p>
        </div>

        {state?.error && (
          <p role="alert" style={{ fontSize: 13, color: "var(--neg)" }}>
            {state.error}
          </p>
        )}

        {canEdit ? (
          <button type="submit" className="btn btn-accent w-full" disabled={pending}>
            {pending ? "Saving…" : editing ? "Save changes" : "Log activity"}
          </button>
        ) : (
          <p style={{ fontSize: 13, color: "var(--ink-3)" }}>
            Only the person who logged this activity, or an admin, can change it.
          </p>
        )}
      </form>

      {initial && canEdit && <DeleteActivity groupId={groupId} activityId={initial.id} title={initial.title} />}
    </div>
  );
}

function DeleteActivity({ groupId, activityId, title }: { groupId: string; activityId: string; title: string }) {
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState<ActivityResult, FormData>(deleteActivity, undefined);

  if (!confirming) {
    return (
      <button type="button" className="btn btn-danger w-full" onClick={() => setConfirming(true)}>
        Delete activity
      </button>
    );
  }
  return (
    <form
      action={action}
      role="alertdialog"
      aria-labelledby="delete-activity-title"
      aria-describedby="delete-activity-desc"
      className="rounded-xl border border-danger/20 bg-danger-wash px-4 py-4 space-y-3"
    >
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="activityId" value={activityId} />
      <p id="delete-activity-title" className="text-[14px] font-medium text-ink">
        Delete &ldquo;{title}&rdquo;?
      </p>
      <p id="delete-activity-desc" className="text-[13px] text-ink-muted">
        This removes the entry from the farm log for everyone. A linked expense is not affected.
      </p>
      {state?.error && (
        <p role="alert" style={{ fontSize: 13, color: "var(--neg)" }}>
          {state.error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-danger" disabled={pending}>
          {pending ? "Deleting…" : "Delete"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)} autoFocus>
          Cancel
        </button>
      </div>
    </form>
  );
}
