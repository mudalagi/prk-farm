"use client";

import { useActionState, useState } from "react";
import { recordSettlement, type SettlementResult } from "@/actions/settlement";
import { defaultSettlement, overpaymentWarning } from "@/lib/settle-defaults";
import { toPaise } from "@/lib/money";

type Member = { id: string; name: string };

type Props = {
  groupId: string;
  members: Member[];
  currentUserId: string;
  balanceMap: Record<string, number>;
  /** Today in the viewer's time zone (YYYY-MM-DD). */
  today: string;
};

export function SettleForm({ groupId, members, currentUserId, balanceMap, today }: Props) {
  const [state, formAction, pending] = useActionState<SettlementResult, FormData>(
    recordSettlement,
    undefined
  );

  // Prefill from the largest outstanding balance involving the user.
  const initial = defaultSettlement(balanceMap, currentUserId, members.map((m) => m.id));
  const [fromId, setFromId] = useState(initial.fromId);
  const [toId, setToId] = useState(initial.toId);
  // null = use the pre-filled balance value; string = user override
  const [editedAmount, setEditedAmount] = useState<string | null>(null);

  // Derive pre-fill from the balance map whenever from/to changes.
  // group_balances stores ONE row per pair with net_amount > 0.
  // Key format: "debtor_id:creditor_id" (from owes to).
  const prefillAmount = balanceMap[`${fromId}:${toId}`];
  const amount = editedAmount ?? (prefillAmount && prefillAmount > 0 ? String(prefillAmount) : "");

  function handleFromChange(id: string) {
    // From and To can't be the same member: picking the current "To" as
    // "From" swaps them.
    if (id === toId) setToId(fromId);
    setFromId(id);
    setEditedAmount(null); // reset user override so pre-fill re-applies
  }

  function handleToChange(id: string) {
    setToId(id);
    setEditedAmount(null);
  }

  const forwardBalance = balanceMap[`${fromId}:${toId}`]; // from owes to → natural settlement
  const reverseBalance = balanceMap[`${toId}:${fromId}`]; // to owes from → reversed direction
  const fromName = members.find((m) => m.id === fromId)?.name ?? "";
  const toName = members.find((m) => m.id === toId)?.name ?? "";
  const overpay = fromId !== toId ? overpaymentWarning(toPaise(amount), forwardBalance, fromName, toName) : null;

  return (
    <form action={formAction} className="mt-6 space-y-5" data-guard="settle">
      <input type="hidden" name="groupId" value={groupId} />

      <div>
        <label htmlFor="fromId" className="section-label mb-2 block">From (who is paying)</label>
        <select
          id="fromId"
          name="fromId"
          required
          value={fromId}
          onChange={(e) => handleFromChange(e.target.value)}
          className="input-warm"
        >
          {members.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="toId" className="section-label mb-2 block">To (who is receiving)</label>
        <select
          id="toId"
          name="toId"
          required
          value={toId}
          onChange={(e) => handleToChange(e.target.value)}
          className="input-warm"
        >
          {members
            .filter((m) => m.id !== fromId)
            .map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
        </select>
      </div>

      <div>
        <label htmlFor="amount" className="section-label mb-2 block">Amount (INR)</label>
        <input
          type="number"
          id="amount"
          name="amount"
          required
          min="0.01"
          step="0.01"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setEditedAmount(e.target.value)}
          className="input-warm"
        />
        {fromId === toId && (
          <p style={{ fontSize: 12, color: "var(--neg)", marginTop: 6 }}>
            From and To must be different members.
          </p>
        )}
        {fromId !== toId && forwardBalance && forwardBalance > 0 && (
          <p style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 6, lineHeight: 1.4 }}>
            Outstanding: {fromName} owes {toName}{" "}
            <span style={{ color: "var(--accent)", fontWeight: 500 }}>
              ₹{forwardBalance.toLocaleString("en-IN")}
            </span>
          </p>
        )}
        {fromId !== toId && !forwardBalance && reverseBalance && reverseBalance > 0 && (
          <p style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 6, lineHeight: 1.4 }}>
            Outstanding:{" "}
            <span style={{ color: "var(--accent)", fontWeight: 500 }}>
              {toName} owes {fromName} ₹{reverseBalance.toLocaleString("en-IN")}
            </span>
            {" "}— consider swapping From / To.
          </p>
        )}
        {overpay && (
          <p role="status" style={{ fontSize: 12, color: "var(--neg)", marginTop: 6, lineHeight: 1.4 }}>
            {overpay}
          </p>
        )}
        {fromId !== toId && !forwardBalance && !reverseBalance && (
          <p style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 6 }}>
            No outstanding balance between these members.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="date" className="section-label mb-2 block">Date</label>
        <input
          type="date"
          id="date"
          name="date"
          required
          defaultValue={today}
          className="input-warm"
        />
      </div>

      <div>
        <label htmlFor="notes" className="section-label mb-2 block">
          Notes <span style={{ color: "var(--ink-3)", fontWeight: 400 }}>(optional)</span>
        </label>
        <input
          type="text"
          id="notes"
          name="notes"
          placeholder="e.g., UPI transfer for compound wall balance"
          className="input-warm"
        />
      </div>

      {state?.error && (
        <div className="rounded-xl bg-danger-wash border border-danger/10 px-4 py-3 text-[13px] text-danger">
          {state.error}
        </div>
      )}

      <button
        type="submit"
        disabled={pending || fromId === toId}
        className="btn btn-primary btn-press w-full"
      >
        {pending ? "Recording…" : "Record settlement"}
      </button>
    </form>
  );
}
