// Prefill for the Settle form. `balances` maps "from:to" → what `from` owes
// `to` (rupees), on the same Simplified basis as Balances. Picks the largest
// outstanding balance involving the current user (either direction); if
// they have none, the largest in the group (e.g. an admin recording a
// payment between others); else the user paying the first other member.
import { toPaise } from "@/lib/money";

export type SettleDefault = { fromId: string; toId: string; amount: number | null };

export function defaultSettlement(
  balances: Readonly<Record<string, number>>,
  currentUserId: string,
  memberIds: readonly string[],
): SettleDefault {
  const entries = Object.entries(balances)
    .map(([key, amount]) => {
      const [fromId, toId] = key.split(":");
      return { fromId, toId, amount };
    })
    .filter((e) => e.fromId && e.toId && e.fromId !== e.toId && toPaise(e.amount) > 0)
    .sort((a, b) => toPaise(b.amount) - toPaise(a.amount));

  const mine = entries.find((e) => e.fromId === currentUserId || e.toId === currentUserId);
  const pick = mine ?? entries[0];
  if (pick) return { fromId: pick.fromId, toId: pick.toId, amount: pick.amount };

  const other = memberIds.find((id) => id !== currentUserId) ?? "";
  return { fromId: currentUserId, toId: other, amount: null };
}

/** Non-blocking warning when a settlement is larger than what's outstanding. */
export function overpaymentWarning(
  amountPaise: number,
  outstanding: number | undefined,
  fromName: string,
  toName: string,
): string | null {
  const owed = toPaise(outstanding ?? 0);
  if (amountPaise <= 0 || owed <= 0 || amountPaise <= owed) return null;
  const extra = (amountPaise - owed) / 100;
  return `This is ₹${extra.toLocaleString("en-IN", { maximumFractionDigits: 2 })} more than ${fromName} owes ${toName}. You can still record it.`;
}
