import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  BALANCE_BASIS_COOKIE,
  myOwedAndOwe,
  parseBalanceBasis,
  type BalanceBasis,
  type GroupBalanceRow,
} from "@/lib/balance-summary";
import { fromPaise } from "@/lib/money";

/** The viewer's chosen balance basis (cookie), Simplified by default. */
export async function getBalanceBasis(): Promise<BalanceBasis> {
  return parseBalanceBasis((await cookies()).get(BALANCE_BASIS_COOKIE)?.value);
}

/**
 * The viewer's owed / owe totals for a tenant on their chosen basis
 * (Simplified unless they switched to Actual). Cached per request so the
 * sidebar and Overview read the same numbers from a single query.
 */
export const getMyBalanceSummary = cache(
  async (
    tenantId: string,
    userId: string,
  ): Promise<{ basis: BalanceBasis; owedToYou: number; youOwe: number; owedPaise: number; owePaise: number }> => {
    const supabase = await createClient();
    const { data: groups } = await supabase.from("groups").select("id").eq("tenant_id", tenantId);
    const ids = (groups ?? []).map((g) => g.id as string);
    const { data: rows } = ids.length
      ? await supabase.from("group_balances").select("group_id, creditor_id, debtor_id, net_amount").in("group_id", ids)
      : { data: [] };
    const basis = await getBalanceBasis();
    const { owedPaise, owePaise } = myOwedAndOwe((rows ?? []) as GroupBalanceRow[], userId, basis);
    return { basis, owedToYou: fromPaise(owedPaise), youOwe: fromPaise(owePaise), owedPaise, owePaise };
  },
);
