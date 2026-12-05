// Debt minimization used by the Balances page, the group Balances tab and the
// Settle form. Reduces N pairwise IOUs to the smallest number of transfers
// by netting each person's overall position (creditor = net positive,
// debtor = net negative) and greedily pairing the largest creditor with the
// largest debtor.
//
// All arithmetic is in integer paise, and transfer amounts are exact (not
// rounded to rupees), so settling a suggested transfer clears the balance
// completely. Round only when displaying.
import { fromPaise, toPaise } from "@/lib/money";

export type BalanceRow = {
  creditor_id: string;
  debtor_id: string;
  net_amount: number | string;
};

/** Amounts in rupees (exact to the paisa). */
export type Transfer = { from: string; to: string; amount: number };

/** Positions under ₹1 are treated as settled (noise from old rounding). */
export const SETTLED_BELOW_PAISE = 100;

/** Each person's net position in paise (+ is owed money, − owes money). */
export function netPositionsPaise(rows: readonly BalanceRow[]): Map<string, number> {
  const net = new Map<string, number>();
  for (const b of rows) {
    const p = toPaise(b.net_amount);
    net.set(b.creditor_id, (net.get(b.creditor_id) ?? 0) + p);
    net.set(b.debtor_id, (net.get(b.debtor_id) ?? 0) - p);
  }
  return net;
}

/** Minimal transfers that settle the given net positions (in paise). */
export function simplifyNetPaise(netPaise: ReadonlyMap<string, number>): Transfer[] {
  const creditors = [...netPaise.entries()]
    .filter(([, v]) => v >= SETTLED_BELOW_PAISE)
    .map(([id, v]) => [id, v] as [string, number])
    .sort((a, b) => b[1] - a[1]);
  const debtors = [...netPaise.entries()]
    .filter(([, v]) => v <= -SETTLED_BELOW_PAISE)
    .map(([id, v]) => [id, v] as [string, number])
    .sort((a, b) => a[1] - b[1]);

  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const [dId, dVal] = debtors[i];
    const [cId, cVal] = creditors[j];
    const amt = Math.min(-dVal, cVal);
    if (amt >= SETTLED_BELOW_PAISE) out.push({ from: dId, to: cId, amount: fromPaise(amt) });
    debtors[i][1] = dVal + amt;
    creditors[j][1] = cVal - amt;
    if (-debtors[i][1] < SETTLED_BELOW_PAISE) i++;
    if (creditors[j][1] < SETTLED_BELOW_PAISE) j++;
  }
  return out;
}

export function simplifyTransfers(rows: readonly BalanceRow[]): Transfer[] {
  return simplifyNetPaise(netPositionsPaise(rows));
}
