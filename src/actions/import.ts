"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/auth";
import { getActiveTenantId } from "@/lib/tenant";
import { canManageTenant } from "@/lib/platform";
import { logAction } from "@/lib/audit";
import { toPaise } from "@/lib/money";
import { validatePayers } from "@/lib/payers";
import { revalidatePath } from "next/cache";

type ImportSplit = {
  user_id: string;
  share_pct: number;
  share_amount: number;
};

type ImportExpense = {
  id: string;
  description: string;
  amount: number;
  date: string;
  paid_by: string;
  created_by: string;
  created_at: string;
  updated_at: string | null;
  is_settlement?: boolean;
  /** Several payers with their own amounts (exports from migration 013 on). */
  payers?: { user_id: string; amount: number }[];
  splits: ImportSplit[];
  tag_ids: string[];
};

type ImportTag = {
  id: string;
  name: string;
  color: string;
};

export type ImportPayload = {
  version: number;
  group: { id: string; name: string };
  tenant_id: string;
  tags: ImportTag[];
  expenses: ImportExpense[];
};

export type ImportResult =
  | { imported: number; skipped: number; errors: string[] }
  | { error: string };

const MAX_EXPENSES = 5000;
const MAX_TAGS = 200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;

// Returns a reason the row can't be imported, or null if it's valid.
// Every user referenced must be a current member of the target group, and
// the splits must account for the full amount.
function validateExpense(e: ImportExpense, memberIds: Set<string>): string | null {
  if (!e || typeof e !== "object") return "malformed row";
  if (typeof e.id !== "string" || !UUID_RE.test(e.id)) return "invalid id";
  if (typeof e.description !== "string" || !e.description.trim()) return "missing description";
  if (e.description.length > 500) return "description too long";
  const amount = Number(e.amount);
  if (!Number.isFinite(amount) || amount <= 0) return "amount must be positive";
  if (typeof e.date !== "string" || !DATE_RE.test(e.date)) return "invalid date";
  if (!memberIds.has(e.paid_by)) return "payer is not a member of this group";
  if (!Array.isArray(e.splits) || e.splits.length === 0) return "no splits";

  const splitUsers = new Set<string>();
  let amountSum = 0;
  for (const s of e.splits) {
    if (!memberIds.has(s?.user_id)) return "split user is not a member of this group";
    if (splitUsers.has(s.user_id)) return "duplicate split user";
    splitUsers.add(s.user_id);
    const pct = Number(s.share_pct);
    const shareAmount = Number(s.share_amount);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return "invalid split percentage";
    if (!Number.isFinite(shareAmount) || shareAmount < 0) return "invalid split amount";
    amountSum += shareAmount;
  }
  // Allow a few paise of rounding drift per split.
  if (Math.abs(amountSum - amount) > 0.01 * e.splits.length) {
    return "splits don't add up to the amount";
  }
  if (e.tag_ids !== undefined && !Array.isArray(e.tag_ids)) return "invalid tags";
  if (e.payers !== undefined) {
    if (!Array.isArray(e.payers)) return "invalid payers";
    if (e.payers.length > 1) {
      const payers = e.payers.map((p) => ({ user_id: String(p?.user_id ?? ""), paidPaise: toPaise(p?.amount) }));
      const problem = validatePayers(payers, toPaise(amount), memberIds);
      if (problem) return problem.toLowerCase();
    }
  }
  return null;
}

// Admin-only: rows are written with the service role, so every field the
// payload controls is validated here first.
export async function importExpenses(
  groupId: string,
  payload: ImportPayload
): Promise<ImportResult> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const tenantId = await getActiveTenantId();
  if (!tenantId) return { error: "No active tenant" };

  if (!(await canManageTenant(tenantId))) {
    return { error: "Only a tenant admin can import expenses." };
  }

  if (!payload || payload.version !== 1) {
    return { error: `Unsupported file version: ${payload?.version}` };
  }
  if (!Array.isArray(payload.expenses)) return { error: "Invalid file: missing expenses array" };
  if (payload.expenses.length > MAX_EXPENSES) {
    return { error: `Too many expenses in one file (max ${MAX_EXPENSES})` };
  }
  const payloadTags = Array.isArray(payload.tags) ? payload.tags : [];
  if (payloadTags.length > MAX_TAGS) return { error: `Too many tags in one file (max ${MAX_TAGS})` };

  const supabase = await createClient();
  const admin = createAdminClient();

  // Verify group belongs to this tenant. Service role: platform admins pass
  // canManageTenant without being tenant members.
  const { data: group } = await admin
    .from("groups")
    .select("id")
    .eq("id", groupId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!group) return { error: "Group not found or does not belong to this tenant" };

  const { data: memberRows } = await admin
    .from("group_members")
    .select("user_id")
    .eq("group_id", groupId);
  const memberIds = new Set((memberRows ?? []).map((m) => m.user_id as string));

  // Resolve tags: match by name (case-insensitive), create if missing.
  // Build old-ID → new-ID map for expense_tags reconstruction.
  const tagIdMap = new Map<string, string>();
  for (const tag of payloadTags) {
    const name = typeof tag?.name === "string" ? tag.name.trim() : "";
    if (!name || name.length > 32) continue;
    const color = typeof tag.color === "string" && COLOR_RE.test(tag.color) ? tag.color : "#8899aa";

    const { data: existing } = await admin
      .from("tags")
      .select("id")
      .eq("tenant_id", tenantId)
      .ilike("name", name)
      .maybeSingle();

    if (existing) {
      tagIdMap.set(tag.id, existing.id);
    } else {
      const { data: created } = await admin
        .from("tags")
        .insert({ tenant_id: tenantId, name, color, created_by: user.id })
        .select("id")
        .single();
      if (created) tagIdMap.set(tag.id, created.id);
    }
  }

  // Collect IDs already in this group to skip duplicates.
  const { data: existing } = await supabase
    .from("expenses")
    .select("id")
    .eq("group_id", groupId);
  const existingIds = new Set((existing ?? []).map((e) => e.id));

  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const expense of payload.expenses) {
    if (existingIds.has(expense?.id)) {
      skipped++;
      continue;
    }

    const label = typeof expense?.description === "string" ? expense.description : "(untitled)";
    const invalid = validateExpense(expense, memberIds);
    if (invalid) {
      errors.push(`"${label}": ${invalid}`);
      continue;
    }

    // Insert expense preserving original ID so re-imports stay idempotent.
    // created_by is the importer: the file's value is untrusted, and
    // trusting it would let an import forge expenses in someone else's name.
    const { data: inserted, error: expenseError } = await admin
      .from("expenses")
      .insert({
        id: expense.id,
        group_id: groupId,
        description: expense.description.trim(),
        amount: Number(expense.amount),
        date: expense.date,
        paid_by: expense.paid_by,
        created_by: user.id,
        // Keep the original timestamp (timelines sort by it) when it parses.
        ...(typeof expense.created_at === "string" && !Number.isNaN(Date.parse(expense.created_at))
          ? { created_at: expense.created_at }
          : {}),
        is_settlement: expense.is_settlement === true,
      })
      .select("id")
      .single();

    if (expenseError || !inserted) {
      errors.push(`"${label}": ${expenseError?.message ?? "unknown error"}`);
      continue;
    }

    const { error: splitsError } = await admin.from("expense_splits").insert(
      expense.splits.map((s) => ({
        expense_id: inserted.id,
        user_id: s.user_id,
        share_pct: Number(s.share_pct),
        share_amount: Number(s.share_amount),
      }))
    );
    if (splitsError) {
      // Roll back the expense so it doesn't drop silently out of balances.
      await admin.from("expenses").delete().eq("id", inserted.id);
      errors.push(`Splits for "${label}": ${splitsError.message}`);
      continue;
    }

    // Several payers (validated above to sum to the amount).
    if (expense.payers && expense.payers.length > 1) {
      const { error: payersError } = await admin.from("expense_payers").insert(
        expense.payers.map((p) => ({ expense_id: inserted.id, user_id: p.user_id, amount: Number(p.amount) })),
      );
      if (payersError) {
        await admin.from("expenses").delete().eq("id", inserted.id);
        errors.push(`Payers for "${label}": ${payersError.message}`);
        continue;
      }
    }

    // Tags — map old IDs to resolved IDs, skip any that couldn't be resolved.
    const resolvedTagIds = (expense.tag_ids ?? [])
      .map((tid) => tagIdMap.get(tid))
      .filter((id): id is string => Boolean(id));
    if (resolvedTagIds.length > 0) {
      await admin.from("expense_tags").insert(
        [...new Set(resolvedTagIds)].map((tid) => ({ expense_id: inserted.id, tag_id: tid }))
      );
    }

    imported++;
  }

  await logAction({
    tenantId,
    action: "expenses.imported",
    resourceType: "group",
    resourceId: groupId,
    metadata: { imported, skipped, failed: errors.length },
  });

  revalidatePath(`/groups/${groupId}`);
  return { imported, skipped, errors };
}
