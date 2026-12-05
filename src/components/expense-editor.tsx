"use client";

// Add / Edit Expense form (one component, so both screens have the same
// fields and styling). Supports several payers with their own amounts and
// three split methods; both sets of amounts must sum to the total before
// Save is enabled. The server re-validates everything (actions/expense.ts).
import { useActionState, useId, useMemo, useRef, useState } from "react";
import { addExpense, editExpense, type ExpenseActionResult } from "@/actions/expense";
import { TagPicker } from "@/components/tag-picker";
import { useUnsavedChanges } from "@/components/unsaved-changes";
import { formatCalendarDate, formatInr } from "@/lib/format";
import { toPaise } from "@/lib/money";
import { SPLIT_METHODS, computeSplits, type SplitMethod } from "@/lib/splits";
import { allocatePaise } from "@/lib/money";
import { expenseHref } from "@/lib/expense-links";
import type { Tag } from "@/lib/types";

export type EditorMember = { userId: string; displayName: string; ownershipPct: number };

export type ExpenseEditorInitial = {
  expenseId: string;
  description: string;
  amount: number;
  date: string;
  payers: { userId: string; amount: number }[];
  splitMethod: SplitMethod;
  customSplits: { userId: string; amount: number }[];
  tagIds: string[];
  /** The description shown is derived (a settlement's "Kiran → Pavan"); keep the stored text unless edited. */
  descriptionIsDerived?: boolean;
};

type Props = {
  mode: "add" | "edit";
  groupId: string;
  tenantId: string;
  members: EditorMember[];
  currentUserId: string;
  availableTags: Tag[];
  /** Tags already used in this group (suggested first). */
  groupTagIds?: string[];
  initial?: ExpenseEditorInitial;
  /** Default date for a new expense: today in the viewer's time zone (YYYY-MM-DD). */
  today: string;
  /** Called whenever the form becomes dirty / clean (unsaved-changes guard). */
  onDirtyChange?: (dirty: boolean) => void;
};

type Row = { userId: string; amount: string };

const amountStr = (n: number) => (Number.isFinite(n) && n !== 0 ? String(n) : "");

export function ExpenseEditor({
  mode,
  groupId,
  tenantId,
  members,
  currentUserId,
  availableTags,
  groupTagIds,
  initial,
  today,
  onDirtyChange,
}: Props) {
  const action = mode === "add" ? addExpense : editExpense;
  const [state, formAction, pending] = useActionState<ExpenseActionResult, FormData>(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const ids = useId();

  const defaultPayer = members.some((m) => m.userId === currentUserId) ? currentUserId : members[0]?.userId ?? "";
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState(amountStr(initial?.amount ?? 0));
  const [date, setDate] = useState(initial?.date ?? today);
  const [payers, setPayers] = useState<Row[]>(
    initial?.payers.length
      ? initial.payers.map((p) => ({ userId: p.userId, amount: amountStr(p.amount) }))
      : [{ userId: defaultPayer, amount: "" }],
  );
  const [splitMethod, setSplitMethod] = useState<SplitMethod>(initial?.splitMethod ?? "ownership");
  const [splitChanged, setSplitChanged] = useState(false);
  const [custom, setCustom] = useState<Record<string, string>>(() =>
    Object.fromEntries((initial?.customSplits ?? []).map((c) => [c.userId, amountStr(c.amount)])),
  );

  const unsaved = useUnsavedChanges();
  // Typing is picked up by data-guard; clicks (payers, split method) aren't
  // input events, so they mark the form dirty explicitly.
  const markDirty = () => {
    unsaved.markDirty("expense");
    onDirtyChange?.(true);
  };

  const totalPaise = toPaise(amount);
  const multiPayer = payers.length > 1;
  // One payer always pays the full amount.
  const payerPaise = multiPayer ? payers.map((p) => toPaise(p.amount)) : [totalPaise];
  const payerRemaining = totalPaise - payerPaise.reduce((a, b) => a + b, 0);
  const customRemaining =
    totalPaise - members.reduce((a, m) => a + toPaise(custom[m.userId] ?? ""), 0);

  const payersJson = JSON.stringify(
    payers.map((p, i) => ({ userId: p.userId, amount: payerPaise[i] / 100 })),
  );
  const customJson = JSON.stringify(
    members
      .filter((m) => toPaise(custom[m.userId] ?? "") > 0)
      .map((m) => ({ userId: m.userId, amount: toPaise(custom[m.userId]) / 100 })),
  );

  const payerProblem =
    new Set(payers.map((p) => p.userId)).size !== payers.length ? "Each payer can only be listed once" : null;
  const blocked =
    totalPaise <= 0 ||
    !!payerProblem ||
    (multiPayer && payerRemaining !== 0) ||
    (splitMethod === "custom" && customRemaining !== 0);

  const unusedMembers = useMemo(
    () => members.filter((m) => !payers.some((p) => p.userId === m.userId)),
    [members, payers],
  );

  function setPayer(i: number, patch: Partial<Row>) {
    markDirty();
    setPayers((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  function addPayer() {
    if (!unusedMembers[0]) return;
    markDirty();
    setPayers((rows) => {
      // Going from one payer to two: start the first one at the full amount
      // so the remaining amount reads naturally.
      const first = rows.length === 1 && !rows[0].amount ? [{ ...rows[0], amount: amount }] : rows;
      return [...first, { userId: unusedMembers[0].userId, amount: "" }];
    });
  }

  function removePayer(i: number) {
    markDirty();
    setPayers((rows) => rows.filter((_, j) => j !== i));
  }

  function chooseSplit(m: SplitMethod) {
    markDirty();
    setSplitMethod(m);
    setSplitChanged(true);
  }

  function saveAnyway() {
    if (confirmRef.current) confirmRef.current.value = "1";
    formRef.current?.requestSubmit();
  }

  const splitGroupLabel = `${ids}-split-label`;

  return (
    <div className="mt-6 space-y-6">
      <form
        ref={formRef}
        action={formAction}
        className="space-y-5"
        data-guard="expense"
      >
        <input type="hidden" name="groupId" value={groupId} />
        {initial && <input type="hidden" name="expenseId" value={initial.expenseId} />}
        {initial?.descriptionIsDerived && (
          <input type="hidden" name="keepDescription" value={description === initial.description ? "1" : "0"} />
        )}
        <input type="hidden" name="payers" value={payersJson} />
        <input type="hidden" name="splitMethod" value={splitMethod} />
        <input type="hidden" name="customSplits" value={customJson} />
        <input type="hidden" name="splitChanged" value={mode === "add" || splitChanged ? "1" : "0"} />
        <input ref={confirmRef} type="hidden" name="confirmDuplicate" defaultValue="0" />

        <div>
          <label htmlFor={`${ids}-description`} className="section-label mb-2 block">
            Description
          </label>
          <input
            type="text"
            id={`${ids}-description`}
            name="description"
            required
            placeholder="e.g., Fertilizer purchase"
            className="input-warm"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (confirmRef.current) confirmRef.current.value = "0";
            }}
          />
        </div>

        <div>
          <label htmlFor={`${ids}-amount`} className="section-label mb-2 block">
            Amount (INR)
          </label>
          <input
            type="number"
            id={`${ids}-amount`}
            name="amount"
            required
            min="0.01"
            step="0.01"
            inputMode="decimal"
            placeholder="0.00"
            className="input-warm"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              if (confirmRef.current) confirmRef.current.value = "0";
            }}
          />
        </div>

        <div>
          <label htmlFor={`${ids}-date`} className="section-label mb-2 block">
            Date
          </label>
          <input
            type="date"
            id={`${ids}-date`}
            name="date"
            required
            className="input-warm"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              if (confirmRef.current) confirmRef.current.value = "0";
            }}
          />
        </div>

        {/* Paid by — one or more payers */}
        <fieldset className="space-y-2">
          <legend className="section-label mb-2 block">Paid by</legend>
          {payers.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <select
                aria-label={multiPayer ? `Payer ${i + 1}` : "Paid by"}
                className="input-warm flex-1"
                value={p.userId}
                onChange={(e) => setPayer(i, { userId: e.target.value })}
              >
                {members
                  .filter((m) => m.userId === p.userId || !payers.some((q) => q.userId === m.userId))
                  .map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
              </select>
              {multiPayer && (
                <>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0.00"
                    aria-label={`Amount paid by ${members.find((m) => m.userId === p.userId)?.displayName ?? "payer"}`}
                    className="input-warm w-32"
                    value={p.amount}
                    onChange={(e) => setPayer(i, { amount: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => removePayer(i)}
                    aria-label={`Remove payer ${members.find((m) => m.userId === p.userId)?.displayName ?? i + 1}`}
                  >
                    ×
                  </button>
                </>
              )}
            </div>
          ))}
          <div className="flex items-center justify-between gap-3">
            {unusedMembers.length > 0 && (
              <button type="button" className="btn btn-ghost" onClick={addPayer}>
                + Add another payer
              </button>
            )}
            {multiPayer && totalPaise > 0 && (
              <Remaining paise={payerRemaining} what="payers" />
            )}
          </div>
          {payerProblem && <p className="text-[13px] text-danger">{payerProblem}</p>}
        </fieldset>

        <TagPicker
          tenantId={tenantId}
          availableTags={availableTags}
          selectedTagIds={initial?.tagIds}
          groupTagIds={groupTagIds}
        />

        {/* Split method — a radio group */}
        <div>
          <div id={splitGroupLabel} className="section-label mb-3 block">
            Split method
          </div>
          <div role="radiogroup" aria-labelledby={splitGroupLabel} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {SPLIT_METHODS.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={splitMethod === m.id}
                // Radio-group keyboard pattern: one Tab stop (the checked
                // option); arrow keys move and select.
                tabIndex={splitMethod === m.id ? 0 : -1}
                onKeyDown={(e) => {
                  const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                  if (!step) return;
                  e.preventDefault();
                  const next = SPLIT_METHODS[(idx + step + SPLIT_METHODS.length) % SPLIT_METHODS.length];
                  chooseSplit(next.id);
                  const group = e.currentTarget.parentElement;
                  requestAnimationFrame(() =>
                    group?.querySelector<HTMLButtonElement>(`[data-split="${next.id}"]`)?.focus(),
                  );
                }}
                data-split={m.id}
                onClick={() => chooseSplit(m.id)}
                className={`rounded-xl px-4 py-3 text-[13px] font-medium text-center transition-all border ${
                  splitMethod === m.id
                    ? "border-primary bg-primary-wash text-primary"
                    : "border-border bg-surface-warm text-ink-faint hover:text-ink-muted hover:border-border-strong"
                }`}
              >
                {m.label}
                <span className="block text-[11px] mt-0.5 opacity-60">{m.hint}</span>
              </button>
            ))}
          </div>
          {mode === "edit" && !splitChanged && (
            <p className="mt-2 text-[12px] text-ink-muted">
              Keeping the split this expense was saved with. Choose a method to re-split it.
            </p>
          )}
        </div>

        {/* Live preview of each member's share (same maths as the server). */}
        {totalPaise > 0 && splitMethod !== "custom" && (
          <SharePreview
            shares={previewShares(totalPaise, splitMethod, members, mode === "edit" && !splitChanged ? initial : undefined)}
            members={members}
          />
        )}

        {splitMethod === "custom" && (
          <fieldset className="space-y-2">
            <legend className="section-label mb-2 block">Each member&apos;s share</legend>
            {members.map((m) => (
              <div key={m.userId} className="flex items-center gap-2">
                <label htmlFor={`${ids}-share-${m.userId}`} className="flex-1 text-[13px] text-ink">
                  {m.displayName}
                </label>
                <input
                  id={`${ids}-share-${m.userId}`}
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0.00"
                  className="input-warm w-32"
                  value={custom[m.userId] ?? ""}
                  onChange={(e) => {
                    markDirty();
                    setSplitChanged(true);
                    setCustom((c) => ({ ...c, [m.userId]: e.target.value }));
                  }}
                />
              </div>
            ))}
            {totalPaise > 0 && (
              <div className="flex justify-end">
                <Remaining paise={customRemaining} what="shares" />
              </div>
            )}
          </fieldset>
        )}

        {state?.duplicate && (
          <div
            role="alert"
            className="rounded-xl border border-border-strong bg-surface-warm px-4 py-3 text-[13px] text-ink space-y-2"
          >
            <p>
              Looks like a duplicate of &ldquo;{state.duplicate.description}&rdquo; (
              {formatInr(state.duplicate.amount, { decimals: 2 })}, {formatCalendarDate(state.duplicate.date)}) — same
              payer, amount and description within a day.
            </p>
            <div className="flex gap-2">
              <button type="button" className="btn btn-primary btn-press" onClick={saveAnyway} disabled={pending}>
                Save anyway
              </button>
              <a className="btn btn-ghost" href={expenseHref(groupId, state.duplicate.id)}>
                View existing
              </a>
            </div>
          </div>
        )}

        {state?.error && (
          <div role="alert" className="rounded-xl bg-danger-wash border border-danger/10 px-4 py-3 text-[13px] text-danger">
            {state.error}
          </div>
        )}

        <button type="submit" disabled={pending || blocked} className="btn btn-primary btn-press w-full">
          {pending
            ? mode === "add"
              ? "Adding..."
              : "Saving..."
            : mode === "add"
              ? "Add Expense"
              : "Update Expense"}
        </button>
      </form>
    </div>
  );
}

function Remaining({ paise, what }: { paise: number; what: "payers" | "shares" }) {
  const zero = paise === 0;
  const label = zero
    ? `${what === "payers" ? "Payers" : "Shares"} add up`
    : paise > 0
      ? `${formatInr(paise / 100, { decimals: 2 })} remaining`
      : `${formatInr(-paise / 100, { decimals: 2 })} over`;
  return (
    <span aria-live="polite" className={`mono tnum text-[12px] ${zero ? "text-ink-muted" : "text-danger"}`}>
      {label}
    </span>
  );
}

/**
 * Each member's share in paise for the preview. On Edit with the split
 * untouched, the stored split is kept and re-scaled to the new amount.
 */
function previewShares(
  totalPaise: number,
  method: Exclude<SplitMethod, "custom">,
  members: EditorMember[],
  keep?: ExpenseEditorInitial,
): { userId: string; paise: number }[] {
  if (keep && keep.customSplits.length > 0) {
    const parts = allocatePaise(totalPaise, keep.customSplits.map((c) => toPaise(c.amount)));
    return keep.customSplits.map((c, i) => ({ userId: c.userId, paise: parts[i] }));
  }
  const splits = computeSplits(
    totalPaise / 100,
    members.map((m) => ({ user_id: m.userId, ownership_pct: m.ownershipPct })),
    method,
  );
  return splits.map((s) => ({ userId: s.user_id, paise: toPaise(s.share_amount) }));
}

function SharePreview({ shares, members }: { shares: { userId: string; paise: number }[]; members: EditorMember[] }) {
  const name = (id: string) => members.find((m) => m.userId === id)?.displayName ?? "Former member";
  return (
    <div aria-live="polite" className="rounded-xl border border-border bg-surface-warm px-4 py-3">
      <div className="eyebrow mb-2">Each member&apos;s share</div>
      <ul className="space-y-1">
        {shares.map((s) => (
          <li key={s.userId} className="flex justify-between text-[13px] text-ink">
            <span>{name(s.userId)}</span>
            <span className="mono tnum">{formatInr(s.paise / 100, { decimals: 2 })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
