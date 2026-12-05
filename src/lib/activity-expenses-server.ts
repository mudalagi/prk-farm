import { createClient } from "@/lib/supabase/server";
import type { ActivityExpenseOption } from "@/components/activity-form";

/** The group's expenses (not settlements) a farm activity can link to, newest first. */
export async function activityExpenseOptions(groupId: string): Promise<ActivityExpenseOption[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("expenses")
    .select("id, description, amount, date, is_settlement")
    .eq("group_id", groupId)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  return (data ?? [])
    .filter((e) => !e.is_settlement)
    .map((e) => ({ id: e.id as string, description: e.description as string, amount: Number(e.amount), date: e.date as string }));
}
