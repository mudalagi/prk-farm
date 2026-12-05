import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_BALANCE_BASIS,
  myOwedAndOwe,
  type BalanceBasis,
  type GroupBalanceRow,
} from "@/lib/balance-summary";
import { fromPaise } from "@/lib/money";

/**
 * The viewer's owed / owe totals for a tenant on the default (Simplified)
 * basis. Cached per request so the sidebar and Overview read the same
 * numbers from a single query.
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
    const basis = DEFAULT_BALANCE_BASIS;
    const { owedPaise, owePaise } = myOwedAndOwe((rows ?? []) as GroupBalanceRow[], userId, basis);
    return { basis, owedToYou: fromPaise(owedPaise), youOwe: fromPaise(owePaise), owedPaise, owePaise };
  },
);
