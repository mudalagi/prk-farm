import { fromPaise, toPaise } from "@/lib/money";

// "Spend" is real farm expenditure. Settlements (expenses.is_settlement) are
// transfers between members that pay off balances. They count towards
// balances but never towards "total spent" / "grand total".
//
// Every total-spent figure in the app (Overview, Groups, group page,
// Timeline, Reports, PDF export, monthly email) must go through these
// helpers so the numbers agree.

export type SpendRow = {
  amount: number | string;
  is_settlement?: boolean | null;
};

export function isSpend(row: { is_settlement?: boolean | null }): boolean {
  return row.is_settlement !== true;
}

export function spendRows<T extends { is_settlement?: boolean | null }>(rows: readonly T[]): T[] {
  return rows.filter(isSpend);
}

/** Total spent in rupees, summed exactly in paise, with settlements excluded. */
export function totalSpent(rows: readonly SpendRow[]): number {
  let paise = 0;
  for (const r of rows) if (isSpend(r)) paise += toPaise(r.amount);
  return fromPaise(paise);
}

/** Per-group total spent (settlements excluded) and number of spend entries. */
export function spendByGroup(
  rows: readonly (SpendRow & { group_id: string })[],
): Map<string, { total: number; count: number }> {
  const paise = new Map<string, { total: number; count: number }>();
  for (const r of rows) {
    if (!isSpend(r)) continue;
    const cur = paise.get(r.group_id) ?? { total: 0, count: 0 };
    cur.total += toPaise(r.amount);
    cur.count += 1;
    paise.set(r.group_id, cur);
  }
  const out = new Map<string, { total: number; count: number }>();
  for (const [id, v] of paise) out.set(id, { total: fromPaise(v.total), count: v.count });
  return out;
}
