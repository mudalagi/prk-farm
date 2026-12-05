// Who paid for an expense. An expense either has expense_payers rows (several
// payers, each with their own amount, summing to the total; migration 013)
// or none, in which case expenses.paid_by paid the whole amount. All
// amounts here are integer paise.
import { toPaise, type Paise } from "@/lib/money";

export type PayerRow = { user_id: string; amount: number | string };
export type Payer = { user_id: string; paidPaise: Paise };

type ExpenseLike = {
  amount: number | string;
  paid_by: string;
  expense_payers?: readonly PayerRow[] | null;
};

/** The payers of an expense, falling back to paid_by for the full amount. */
export function payersOf(e: ExpenseLike): Payer[] {
  const rows = e.expense_payers ?? [];
  if (rows.length > 0) return rows.map((r) => ({ user_id: r.user_id, paidPaise: toPaise(r.amount) }));
  return [{ user_id: e.paid_by, paidPaise: toPaise(e.amount) }];
}

/** The payer stored in expenses.paid_by: the largest, ties to the first listed. */
export function primaryPayer(payers: readonly { user_id: string; paidPaise: Paise }[]): string {
  let best = payers[0];
  for (const p of payers) if (p.paidPaise > best.paidPaise) best = p;
  return best.user_id;
}

/**
 * Validate payers from the form. Returns an error message or null. Every
 * payer must be a group member, appear once, pay a positive amount, and the
 * amounts must sum to the expense total.
 */
export function validatePayers(
  payers: readonly Payer[],
  totalPaise: Paise,
  memberIds: ReadonlySet<string>,
): string | null {
  if (payers.length === 0) return "Choose who paid";
  const seen = new Set<string>();
  let sum = 0;
  for (const p of payers) {
    if (!memberIds.has(p.user_id)) return "Every payer must be a member of this group";
    if (seen.has(p.user_id)) return "A member is listed as a payer more than once";
    seen.add(p.user_id);
    if (!Number.isInteger(p.paidPaise) || p.paidPaise <= 0) return "Each payer's amount must be more than zero";
    sum += p.paidPaise;
  }
  if (sum !== totalPaise) {
    const diff = (totalPaise - sum) / 100;
    return diff > 0
      ? `Payers' amounts are ₹${diff.toFixed(2)} short of the total`
      : `Payers' amounts are ₹${(-diff).toFixed(2)} over the total`;
  }
  return null;
}

/**
 * Each member's net position from a set of expenses: what they paid minus
 * their share, in paise. This is the quantity the SQL group_balances view
 * nets pairwise (013 credits each payer with their own amount).
 */
export function memberNetsPaise(
  expenses: readonly (ExpenseLike & { splits: readonly { user_id: string; share_amount: number | string }[] })[],
): Map<string, Paise> {
  const net = new Map<string, Paise>();
  const add = (id: string, p: Paise) => net.set(id, (net.get(id) ?? 0) + p);
  for (const e of expenses) {
    for (const p of payersOf(e)) add(p.user_id, p.paidPaise);
    for (const s of e.splits) add(s.user_id, -toPaise(s.share_amount));
  }
  return net;
}

/** "Kiran" or "Kiran +1" for an expense row. */
export function payerLabel(primaryName: string, payerCount: number): string {
  return payerCount > 1 ? `${primaryName} +${payerCount - 1}` : primaryName;
}
