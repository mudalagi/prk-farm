"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/auth";
import { canManageTenant } from "@/lib/platform";
import { logAction } from "@/lib/audit";
import {
  computeSplits,
  customSplits,
  splitByPercentages,
  type ComputedSplit,
  type SplitMethod,
} from "@/lib/splits";
import { fromPaise, toPaise } from "@/lib/money";
import { payersOf, primaryPayer, validatePayers, type Payer } from "@/lib/payers";
import { duplicateDateWindow, findDuplicate } from "@/lib/duplicates";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export type ExpenseDuplicate = { id: string; description: string; date: string; amount: number };
export type ExpenseActionResult = { error?: string; duplicate?: ExpenseDuplicate } | void;

type MemberRow = { user_id: string; ownership_pct: number | string };

type ParsedExpense = {
  description: string;
  amount: number;
  amountPaise: number;
  date: string;
  payers: Payer[];
  splitMethod: SplitMethod;
  /** Custom shares, when splitMethod is "custom". */
  customShares: { user_id: string; amountPaise: number }[];
  tagIds: string[];
};

function parseJsonList(raw: FormDataEntryValue | null): { userId?: unknown; amount?: unknown }[] | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Read and validate the Add / Edit Expense form. Payers come as JSON
 * [{ userId, amount }] (one or more); older clients send a single paidBy.
 * Every member referenced must belong to the group.
 */
function parseExpenseForm(formData: FormData, members: readonly MemberRow[]): ParsedExpense | { error: string } {
  const description = String(formData.get("description") ?? "").trim();
  const amount = parseFloat(String(formData.get("amount") ?? ""));
  const date = String(formData.get("date") ?? "");
  if (!description) return { error: "Description is required" };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Amount must be positive" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Date is required" };
  const amountPaise = toPaise(amount);
  const memberIds = new Set(members.map((m) => m.user_id));

  const payerList = parseJsonList(formData.get("payers"));
  const paidBy = formData.get("paidBy");
  const payers: Payer[] = payerList
    ? payerList.map((p) => ({ user_id: String(p.userId ?? ""), paidPaise: toPaise(p.amount as string) }))
    : typeof paidBy === "string" && paidBy
      ? [{ user_id: paidBy, paidPaise: amountPaise }]
      : [];
  const payerError = validatePayers(payers, amountPaise, memberIds);
  if (payerError) return { error: payerError };

  const rawMethod = String(formData.get("splitMethod") ?? "ownership");
  const splitMethod: SplitMethod = rawMethod === "equal" || rawMethod === "custom" ? rawMethod : "ownership";
  let customShares: { user_id: string; amountPaise: number }[] = [];
  if (splitMethod === "custom") {
    const list = parseJsonList(formData.get("customSplits"));
    if (!list) return { error: "Enter each member's share" };
    customShares = list.map((c) => ({ user_id: String(c.userId ?? ""), amountPaise: toPaise(c.amount as string) }));
    if (customShares.some((c) => !memberIds.has(c.user_id))) {
      return { error: "Every share must belong to a member of this group" };
    }
    if (new Set(customShares.map((c) => c.user_id)).size !== customShares.length) {
      return { error: "A member has more than one share" };
    }
  }

  const tagIds = [...new Set(formData.getAll("tagIds").map(String).filter(Boolean))];
  return { description, amount, amountPaise, date, payers, splitMethod, customShares, tagIds };
}

/** Splits for the chosen method over the group's current members. */
function freshSplits(parsed: ParsedExpense, members: readonly MemberRow[]): ComputedSplit[] | { error: string } {
  if (parsed.splitMethod === "custom") {
    const r = customSplits(parsed.amountPaise, parsed.customShares);
    return "error" in r ? r : r.splits;
  }
  return computeSplits(parsed.amount, members, parsed.splitMethod);
}

/** Keep only tag ids that belong to the group's tenant (the service role skips RLS). */
async function tenantTagIds(
  client: { from: ReturnType<typeof createAdminClient>["from"] },
  tenantId: string,
  tagIds: string[],
): Promise<string[]> {
  if (tagIds.length === 0) return [];
  const { data } = await client.from("tags").select("id").eq("tenant_id", tenantId).in("id", tagIds);
  const valid = new Set((data ?? []).map((t) => t.id as string));
  return tagIds.filter((id) => valid.has(id));
}

function savePayload(parsed: ParsedExpense) {
  return {
    p_description: parsed.description,
    p_amount: parsed.amount,
    p_date: parsed.date,
    p_paid_by: primaryPayer(parsed.payers),
    p_payers: parsed.payers.map((p) => ({ user_id: p.user_id, amount: fromPaise(p.paidPaise) })),
  };
}

export async function addExpense(
  _prev: ExpenseActionResult,
  formData: FormData
): Promise<ExpenseActionResult> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const groupId = String(formData.get("groupId") ?? "");
  if (!groupId) return { error: "Missing group" };

  const supabase = await createClient();

  const [{ data: group }, { data: members }] = await Promise.all([
    supabase.from("groups").select("id, tenant_id").eq("id", groupId).maybeSingle(),
    supabase.from("group_members").select("user_id, ownership_pct").eq("group_id", groupId),
  ]);
  if (!group) return { error: "Group not found" };
  if (!members || members.length === 0) return { error: "Group has no members" };
  if (!members.some((m) => m.user_id === user.id)) {
    return { error: "You are not a member of this group" };
  }

  const parsed = parseExpenseForm(formData, members);
  if ("error" in parsed) return parsed;
  const splits = freshSplits(parsed, members);
  if ("error" in splits) return splits;

  // Narrow, non-blocking duplicate check (lib/duplicates). The form offers
  // "Save anyway", which resubmits with confirmDuplicate=1.
  if (formData.get("confirmDuplicate") !== "1") {
    const window = duplicateDateWindow(parsed.date);
    const { data: nearby } = await supabase
      .from("expenses")
      .select("id, description, date, amount, paid_by, is_settlement, expense_payers(user_id, amount)")
      .eq("group_id", groupId)
      .eq("amount", parsed.amount)
      .gte("date", window.start)
      .lte("date", window.end);
    type Nearby = {
      id: string;
      description: string;
      date: string;
      amount: number;
      paid_by: string;
      is_settlement: boolean | null;
      expense_payers: { user_id: string; amount: number }[] | null;
    };
    const candidates = ((nearby ?? []) as unknown as Nearby[])
      .filter((e) => !e.is_settlement)
      .map((e) => ({ ...e, amountPaise: toPaise(e.amount), payers: payersOf(e) }));
    const dup = findDuplicate(parsed, candidates);
    if (dup) {
      return {
        duplicate: { id: dup.id, description: dup.description, date: dup.date, amount: Number(dup.amount) },
      };
    }
  }

  const tagIds = await tenantTagIds(supabase, group.tenant_id, parsed.tagIds);

  // Expense, splits, payers and tags in one transaction (migration 013).
  const { data: expenseId, error } = await supabase.rpc("save_expense", {
    p_expense_id: null,
    p_group_id: groupId,
    ...savePayload(parsed),
    p_splits: splits,
    p_tag_ids: tagIds,
  });
  if (error || !expenseId) return { error: error?.message ?? "Could not save the expense" };

  await logAction({
    tenantId: group.tenant_id,
    action: "expense.created",
    resourceType: "expense",
    resourceId: String(expenseId),
    metadata: {
      group_id: groupId,
      amount: parsed.amount,
      split_method: parsed.splitMethod,
      payer_count: parsed.payers.length,
      confirmed_duplicate: formData.get("confirmDuplicate") === "1",
    },
  });

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}

export async function editExpense(
  _prev: ExpenseActionResult,
  formData: FormData
): Promise<ExpenseActionResult> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const expenseId = String(formData.get("expenseId") ?? "");
  const groupId = String(formData.get("groupId") ?? "");

  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("expenses")
    .select("id, group_id, amount, description, created_by, groups(tenant_id)")
    .eq("id", expenseId)
    .single();
  if (!existing) return { error: "Expense not found" };
  // The form's group must be the expense's group (don't trust the client).
  if (groupId !== existing.group_id) return { error: "Expense not found in this group" };

  const tenantId = (existing.groups as unknown as { tenant_id: string })?.tenant_id;

  // Auth: creator, tenant admin, or platform admin.
  const isElevated = await canManageTenant(tenantId);
  if (existing.created_by !== user.id && !isElevated) {
    return { error: "You can only edit your own expenses." };
  }
  // Elevated users go through the service role so the write doesn't depend
  // on the old is_tenant_owner RLS branch; creators use their own session.
  const writer = isElevated ? createAdminClient() : supabase;

  const { data: members } = await writer
    .from("group_members")
    .select("user_id, ownership_pct")
    .eq("group_id", existing.group_id);
  if (!members || members.length === 0) return { error: "Group has no members" };
  if (!isElevated && !members.some((m) => m.user_id === user.id)) {
    return { error: "You are not a member of this group" };
  }

  const parsed = parseExpenseForm(formData, members);
  if ("error" in parsed) return parsed;
  // A settlement's description is shown as "Kiran → Pavan" but stored with
  // member ids (lib/settlement-label); keep the stored text unless edited.
  if (formData.get("keepDescription") === "1") parsed.description = existing.description;

  // Splits: if the user didn't touch the split, keep the stored snapshot
  // (re-split by its percentages when the amount changed, per the snapshot
  // rule). Otherwise compute from the chosen method and current members.
  let splits: ComputedSplit[] | null = null;
  if (formData.get("splitChanged") === "1") {
    const fresh = freshSplits(parsed, members);
    if ("error" in fresh) return fresh;
    splits = fresh;
  } else if (parsed.amountPaise !== toPaise(existing.amount)) {
    const { data: stored } = await writer
      .from("expense_splits")
      .select("user_id, share_pct")
      .eq("expense_id", expenseId)
      .order("id");
    splits = splitByPercentages(parsed.amountPaise, stored ?? []);
  }

  const tagIds = await tenantTagIds(writer, tenantId, parsed.tagIds);

  const { error } = await writer.rpc("save_expense", {
    p_expense_id: expenseId,
    p_group_id: existing.group_id,
    ...savePayload(parsed),
    p_splits: splits,
    p_tag_ids: tagIds,
  });
  if (error) return { error: error.message };

  await logAction({
    tenantId: tenantId ?? null,
    action: "expense.updated",
    resourceType: "expense",
    resourceId: expenseId,
    metadata: {
      amount: parsed.amount,
      previous_amount: existing.amount,
      payer_count: parsed.payers.length,
      split_changed: splits !== null,
    },
  });

  revalidatePath(`/groups/${existing.group_id}`);
  redirect(`/groups/${existing.group_id}`);
}

export async function deleteExpenseAction(formData: FormData) {
  const expenseId = formData.get("expenseId") as string;
  const groupId = formData.get("groupId") as string;
  await deleteExpense(expenseId, groupId);
}

export async function deleteExpense(expenseId: string, groupId: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("expenses")
    .select("created_by, group_id, groups(tenant_id)")
    .eq("id", expenseId)
    .single();
  if (!existing) return { error: "Expense not found" };
  // The posted group must be the expense's group (don't trust the client).
  if (groupId !== existing.group_id) return { error: "Expense not found in this group" };

  const tenantId = (existing.groups as unknown as { tenant_id: string })?.tenant_id;

  const isElevated = await canManageTenant(tenantId);
  if (existing.created_by !== user.id && !isElevated) {
    return { error: "You can only delete your own expenses." };
  }
  if (!isElevated) {
    const { data: membership } = await supabase
      .from("group_members")
      .select("user_id")
      .eq("group_id", groupId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!membership) return { error: "You are not a member of this group" };
  }
  const writer = isElevated ? createAdminClient() : supabase;

  const { error } = await writer.from("expenses").delete().eq("id", expenseId);
  if (error) return { error: error.message };

  await logAction({
    tenantId: tenantId ?? null,
    action: "expense.deleted",
    resourceType: "expense",
    resourceId: expenseId,
    metadata: { group_id: groupId },
  });

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}
