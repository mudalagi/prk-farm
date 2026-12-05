// How an expense amount is divided between group members. All amounts are
// computed in integer paise so the shares always sum exactly to the total
// (lib/money.allocatePaise). Shared by the server actions and the form's
// live preview.
import { allocatePaise, equalPercentages, fromPaise, toPaise, type Paise } from "@/lib/money";

export type SplitMethod = "ownership" | "equal" | "custom";

export const SPLIT_METHODS: { id: SplitMethod; label: string; hint: string }[] = [
  { id: "ownership", label: "By ownership %", hint: "Based on each member's stake" },
  { id: "equal", label: "Split equally", hint: "Divide evenly among all" },
  { id: "custom", label: "Custom amounts", hint: "Enter each member's share" },
];

/**
 * Splits from explicit per-member amounts ("Custom amounts"), which must sum
 * to the total. share_pct is derived (summing to exactly 100.00) so a later
 * edit of the total can re-split proportionally.
 */
export function customSplits(
  amountPaise: Paise,
  entries: readonly { user_id: string; amountPaise: Paise }[],
): { splits: ComputedSplit[] } | { error: string } {
  const used = entries.filter((e) => e.amountPaise !== 0);
  if (used.length === 0) return { error: "Enter at least one member's share" };
  if (used.some((e) => !Number.isInteger(e.amountPaise) || e.amountPaise < 0)) {
    return { error: "Shares can't be negative" };
  }
  const sum = used.reduce((a, e) => a + e.amountPaise, 0);
  if (sum !== amountPaise) {
    const diff = (amountPaise - sum) / 100;
    return {
      error:
        diff > 0
          ? `Shares are ₹${diff.toFixed(2)} short of the total`
          : `Shares are ₹${(-diff).toFixed(2)} over the total`,
    };
  }
  const basisPoints = allocatePaise(10_000, used.map((e) => e.amountPaise));
  return {
    splits: used.map((e, i) => ({
      user_id: e.user_id,
      share_pct: basisPoints[i] / 100,
      share_amount: fromPaise(e.amountPaise),
    })),
  };
}

export type SplitMember = { user_id: string; ownership_pct: number | string };

export type ComputedSplit = {
  user_id: string;
  /** Percentage stored on the split (2 decimals); edits re-split by it. */
  share_pct: number;
  /** Rupees, exact to the paisa. */
  share_amount: number;
};

/** Percentages for each member under `method`, summing to 100. */
export function splitPercentages(
  members: readonly SplitMember[],
  method: Exclude<SplitMethod, "custom">,
): number[] {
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
  method: Exclude<SplitMethod, "custom">,
): ComputedSplit[] {
  const pcts = splitPercentages(members, method);
  return splitByPercentages(
    toPaise(amount),
    members.map((m, i) => ({ user_id: m.user_id, share_pct: pcts[i] })),
  );
}

/**
 * Which method an existing expense's stored splits correspond to, for the
 * Edit form's initial selection: "equal" if they're the equal-split
 * percentages over the current members, "ownership" if they match current
 * ownership, otherwise "custom" (with the stored amounts).
 */
export function inferSplitMethod(
  stored: readonly { user_id: string; share_pct: number | string }[],
  members: readonly SplitMember[],
): SplitMethod {
  const byUser = new Map(stored.map((s) => [s.user_id, toPaise(s.share_pct)]));
  const sameMembers =
    byUser.size === members.length && members.every((m) => byUser.has(m.user_id));
  if (!sameMembers) return "custom";
  const equal = equalPercentages(members.length).map(toPaise).sort((a, b) => a - b);
  const storedSorted = [...byUser.values()].sort((a, b) => a - b);
  if (equal.every((v, i) => v === storedSorted[i])) return "equal";
  if (members.every((m) => byUser.get(m.user_id) === toPaise(m.ownership_pct))) return "ownership";
  return "custom";
}
