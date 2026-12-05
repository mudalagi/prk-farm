import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUserAndTenant } from "@/lib/auth";
import { isCurrentUserPlatformAdmin } from "@/lib/platform";
import { ACTIVE_GROUP_COOKIE, switchGroupUrl } from "@/lib/workflow";

/**
 * Entry check for a group workflow page (lib/workflow.ts).
 *   - The group must be in the active tenant, and the viewer a member of it
 *     (or a platform admin); otherwise 404.
 *   - If another group is active (set when the user opened that group's
 *     page), a deep link here goes to the group picker with this group
 *     preselected, so the user confirms the switch there.
 */
export async function requireWorkflowGroup(groupId: string, path: string) {
  const { user, tenantId } = await requireUserAndTenant();
  const supabase = await createClient();

  const [{ data: group }, { data: membership }, isPlatform] = await Promise.all([
    supabase.from("groups").select("id, name, tenant_id").eq("id", groupId).eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", user.id).maybeSingle(),
    isCurrentUserPlatformAdmin(),
  ]);
  // A stale active group (e.g. from another tenant) or an unknown id: back to
  // the group picker rather than a dead end.
  if (!group) redirect("/groups");
  if (!membership && !isPlatform) notFound();

  const active = (await cookies()).get(ACTIVE_GROUP_COOKIE)?.value;
  if (active && active !== groupId) redirect(switchGroupUrl(groupId, path));

  return { user, tenantId, group: group as { id: string; name: string; tenant_id: string } };
}
