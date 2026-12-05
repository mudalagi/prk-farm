// "Owed to you" / "You owe" across a tenant's groups, on a stated basis:
//   simplified — after debt minimisation within each group (what the
//                Balances "Settle up" list and the default SIMPLIFIED toggle
//                show). This is the default everywhere.
//   actual     — the raw pairwise balances (the ACTUAL toggle).
// A person's net is the same on both bases; only how it splits into owed
// and owe differs. Amounts are integer paise.
import { toPaise } from "@/lib/money";
import { simplifyTransfers, SETTLED_BELOW_PAISE, type BalanceRow } from "@/lib/simplify-transfers";

export type BalanceBasis = "simplified" | "actual";
export const DEFAULT_BALANCE_BASIS: BalanceBasis = "simplified";

export const BASIS_LABEL: Record<BalanceBasis, string> = {
  simplified: "Simplified",
  actual: "Actual",
};

/** The viewer's chosen basis, shared by the sidebar, Overview and Balances. */
export const BALANCE_BASIS_COOKIE = "balance_basis";

export function parseBalanceBasis(v: string | null | undefined): BalanceBasis {
  return v === "actual" ? "actual" : DEFAULT_BALANCE_BASIS;
}

export type GroupBalanceRow = BalanceRow & { group_id: string };

export function myOwedAndOwe(
  rows: readonly GroupBalanceRow[],
  userId: string,
  basis: BalanceBasis = DEFAULT_BALANCE_BASIS,
): { owedPaise: number; owePaise: number } {
  let owedPaise = 0;
  let owePaise = 0;

  if (basis === "actual") {
    for (const r of rows) {
      const p = toPaise(r.net_amount);
      if (p < SETTLED_BELOW_PAISE) continue;
      if (r.creditor_id === userId) owedPaise += p;
      if (r.debtor_id === userId) owePaise += p;
    }
    return { owedPaise, owePaise };
  }

  const byGroup = new Map<string, GroupBalanceRow[]>();
  for (const r of rows) {
    const list = byGroup.get(r.group_id) ?? [];
    list.push(r);
    byGroup.set(r.group_id, list);
  }
  for (const groupRows of byGroup.values()) {
    for (const t of simplifyTransfers(groupRows)) {
      if (t.to === userId) owedPaise += toPaise(t.amount);
      if (t.from === userId) owePaise += toPaise(t.amount);
    }
  }
  return { owedPaise, owePaise };
}
