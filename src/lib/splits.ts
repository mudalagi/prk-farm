// How an expense amount is divided between group members. All amounts are
// computed in integer paise so the shares always sum exactly to the total
// (lib/money.allocatePaise). Shared by the server actions and the form's
// live preview.
import { allocatePaise, equalPercentages, fromPaise, toPaise, type Paise } from "@/lib/money";

export type SplitMethod = "ownership" | "equal";

export type SplitMember = { user_id: string; ownership_pct: number | string };

export type ComputedSplit = {
  user_id: string;
  /** Percentage stored on the split (2 decimals); edits re-split by it. */
  share_pct: number;
  /** Rupees, exact to the paisa. */
  share_amount: number;
};

/** Percentages for each member under `method`, summing to 100. */
export function splitPercentages(members: readonly SplitMember[], method: SplitMethod): number[] {
  if (method === "equal") return equalPercentages(members.length);
  return members.map((m) => Number(m.ownership_pct));
}

/** Divide `amountPaise` between members by percentage; shares sum exactly. */
export function splitByPercentages(
  amountPaise: Paise,
  rows: readonly { user_id: string; share_pct: number | string }[],
): ComputedSplit[] {
  const pcts = rows.map((r) => Number(r.share_pct));
  const parts = allocatePaise(amountPaise, pcts);
  return rows.map((r, i) => ({ user_id: r.user_id, share_pct: pcts[i], share_amount: fromPaise(parts[i]) }));
}

/** Splits for a new expense of `amount` rupees. */
export function computeSplits(
  amount: number | string,
  members: readonly SplitMember[],
  method: SplitMethod,
): ComputedSplit[] {
  const pcts = splitPercentages(members, method);
  return splitByPercentages(
    toPaise(amount),
    members.map((m, i) => ({ user_id: m.user_id, share_pct: pcts[i] })),
  );
}
