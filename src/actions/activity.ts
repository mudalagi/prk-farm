"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/auth";
import { getActiveTenantId } from "@/lib/tenant";
import { canManageTenant } from "@/lib/platform";
import { logAction } from "@/lib/audit";
import { parseActivityForm, type ActivityInput } from "@/lib/activities";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export type ActivityResult = { error: string } | undefined;

type Ctx = { userId: string; tenantId: string; groupId: string; isAdmin: boolean; isMember: boolean };

// The group must be in the active tenant, and the user a member of it (or a
// tenant admin, who writes through the service role like expenses do).
async function groupContext(groupId: string): Promise<Ctx | { error: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const tenantId = await getActiveTenantId();
  if (!tenantId) return { error: "No active tenant" };
  if (!groupId) return { error: "Group not found" };

  const supabase = await createClient();
  const [{ data: group }, { data: membership }, isAdmin] = await Promise.all([
    supabase.from("groups").select("id").eq("id", groupId).eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", user.id).maybeSingle(),
    canManageTenant(tenantId),
  ]);
  if (!group) return { error: "Group not found" };
  if (!membership && !isAdmin) return { error: "You are not a member of this group" };
  return { userId: user.id, tenantId, groupId, isAdmin, isMember: !!membership };
}

// The linked expense must be a real (non-settlement) expense in this group.
async function checkExpense(groupId: string, expenseId: string | null): Promise<string | null> {
  if (!expenseId) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("expenses")
    .select("id, is_settlement")
    .eq("id", expenseId)
    .eq("group_id", groupId)
    .maybeSingle();
  if (!data || data.is_settlement) return "Linked expense not found in this group";
  return null;
}

function done(groupId: string): never {
  revalidatePath("/timeline");
  revalidatePath(`/groups/${groupId}`);
  redirect(`/timeline?show=activities&group=${encodeURIComponent(groupId)}`);
}

export async function createActivity(_prev: ActivityResult, formData: FormData): Promise<ActivityResult> {
  const ctx = await groupContext(String(formData.get("groupId") ?? ""));
  if ("error" in ctx) return ctx;

  const parsed = parseActivityForm(formData);
  if ("error" in parsed) return parsed;
  const input: ActivityInput = parsed.value;
  const expenseError = await checkExpense(ctx.groupId, input.expense_id);
  if (expenseError) return { error: expenseError };

  const row = { ...input, group_id: ctx.groupId, created_by: ctx.userId };
  // Members insert with their own JWT (RLS checks membership). An admin who
  // isn't in the group goes through the service role.
  const writer = ctx.isMember ? await createClient() : createAdminClient();
  const { data, error } = await writer.from("farm_activities").insert(row).select("id").single();
  if (error || !data) return { error: error?.message ?? "Couldn't save the activity" };

  await logAction({
    tenantId: ctx.tenantId,
    action: "activity.created",
    resourceType: "farm_activity",
    resourceId: data.id,
    metadata: { groupId: ctx.groupId, category: input.category, date: input.date },
  });
  done(ctx.groupId);
}

async function loadOwned(activityId: string, ctx: Ctx): Promise<{ error: string } | { creator: string | null }> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("farm_activities")
    .select("id, created_by, group_id")
    .eq("id", activityId)
    .maybeSingle();
  // The posted group must be the activity's group (don't trust the client).
  if (!data || data.group_id !== ctx.groupId) return { error: "Activity not found" };
  if (data.created_by !== ctx.userId && !ctx.isAdmin) {
    return { error: "Only the person who logged this activity, or an admin, can change it" };
  }
  return { creator: data.created_by };
}

export async function updateActivity(_prev: ActivityResult, formData: FormData): Promise<ActivityResult> {
  const ctx = await groupContext(String(formData.get("groupId") ?? ""));
  if ("error" in ctx) return ctx;
  const activityId = String(formData.get("activityId") ?? "");

  const owned = await loadOwned(activityId, ctx);
  if ("error" in owned) return owned;

  const parsed = parseActivityForm(formData);
  if ("error" in parsed) return parsed;
  const expenseError = await checkExpense(ctx.groupId, parsed.value.expense_id);
  if (expenseError) return { error: expenseError };

  const writer = owned.creator === ctx.userId && ctx.isMember ? await createClient() : createAdminClient();
  const { error } = await writer
    .from("farm_activities")
    .update(parsed.value)
    .eq("id", activityId)
    .eq("group_id", ctx.groupId);
  if (error) return { error: error.message };

  await logAction({
    tenantId: ctx.tenantId,
    action: "activity.updated",
    resourceType: "farm_activity",
    resourceId: activityId,
    metadata: { groupId: ctx.groupId, category: parsed.value.category },
  });
  done(ctx.groupId);
}

export async function deleteActivity(_prev: ActivityResult, formData: FormData): Promise<ActivityResult> {
  const ctx = await groupContext(String(formData.get("groupId") ?? ""));
  if ("error" in ctx) return ctx;
  const activityId = String(formData.get("activityId") ?? "");

  const owned = await loadOwned(activityId, ctx);
  if ("error" in owned) return owned;

  const writer = owned.creator === ctx.userId && ctx.isMember ? await createClient() : createAdminClient();
  const { error } = await writer.from("farm_activities").delete().eq("id", activityId).eq("group_id", ctx.groupId);
  if (error) return { error: error.message };

  await logAction({
    tenantId: ctx.tenantId,
    action: "activity.deleted",
    resourceType: "farm_activity",
    resourceId: activityId,
    metadata: { groupId: ctx.groupId },
  });
  done(ctx.groupId);
}
